// Run after prisma generate. This database and provider exist only in this process.
import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { PrismaPGlite } from "pglite-prisma-adapter";
import { PrismaClient } from "../../app/generated/prisma/client.ts";
import { runPdfChunk, submitPdf } from "../../lib/client-communications/pdf-dispatch.ts";

test("immediate and scheduled PDF recovery across lost receipts and expired keys", async t => {
  const pg = new PGlite();
  const db = new PrismaClient({ adapter: new PrismaPGlite(pg) });
  try {
    await pg.exec(`CREATE TABLE "AdminUser" ("id" text PRIMARY KEY, "workspaceId" text);
      INSERT INTO "AdminUser" VALUES ('owner','studio');
      CREATE TABLE "CommunicationClient" ("id" text PRIMARY KEY);
      INSERT INTO "CommunicationClient" SELECT i::text FROM generate_series(1,160) AS i;`);
    for (const migration of ["20260725030000_add_bulk_email_studio", "20260726190000_email_campaign_scheduling_personalization",
      "20260822190000_email_studio_smart_format_templates", "20260822220000_email_campaign_images",
      "20261210120000_campaign_pdf", "20261210140000_pdf_campaign_dispatch"]) {
      await pg.exec(await readFile(`prisma/migrations/${migration}/migration.sql`, "utf8"));
    }
    await pg.exec(`CREATE FUNCTION lose_receipt() RETURNS trigger AS $$ BEGIN
      IF NEW."providerMessageId" = 'mock-80' THEN RAISE EXCEPTION 'simulated receipt loss'; END IF; RETURN NEW;
      END; $$ LANGUAGE plpgsql;`);
    for (const scheduled of [false, true]) for (const expired of [false, true]) {
      await t.test(`${scheduled ? "scheduled" : "immediate"} / ${expired ? "expired key" : "recoverable receipt"}`, async () => {
        let clock = new Date();
        const draft = await db.emailCampaign.create({ data: { subject: "Synthetic", body: "Fixture",
          createdById: "owner", recipientMode: "ALL", selection: {}, pdf: { create: {
            filename: "fixture.pdf", size: 3, content: new Uint8Array([1,2,3]), workspaceId: "studio" } } } });
        const due = new Date(+clock + (scheduled ? 3600_000 : 0));
        const clients = Array.from({length:160}, (_,i) => ({
          id: String(i+1), email: `synthetic-${i+1}@example.invalid`, normalizedEmail: `synthetic-${i+1}@example.invalid`,
          displayName: "Fixture", firstName: "Synthetic", lastName: "Recipient", phone: null,
        }));
        // Run the actual POST entry with a signed-in fixture, a deterministic audience,
        // the real campaign datastore and a provider that cannot send.
        const imports: Record<string,unknown> = {
          "next/server": {NextResponse: Response}, "@/lib/auth/session": {getAdminSession:async()=>({userId:"owner",role:"OWNER",workspaceId:"studio"})},
          "@/lib/client-communications/pdf-dispatch": {submitPdf}, "@/lib/feedback":{isFeedbackSelection:()=>false},
          "@/lib/prisma":{prisma:{emailCampaign:db.emailCampaign, $transaction: db.$transaction.bind(db),
            communicationClient:{findMany:async()=>clients}, communicationClientWorkspace:{count:async()=>clients.length}}},
          "@/lib/client-communications/personalization":{findUnsupportedVariables:()=>[]},
          "@/lib/client-communications/email-format":{normalizeEmailTemplateKey:()=>"SIGNATURE"},
          "@/lib/client-communications/bounce-core":{bouncedBackSystemKey:()=>"fixture"},
          "@/lib/client-communications/scheduling":{zonedLocalToUtc:()=>due},
          "@/lib/client-communications/email":{EmailDeliveryError:class extends Error{}},
          "@/lib/client-communications/campaign-pdf":{}, "@/lib/client-communications/campaign-delivery":{},
          "@/lib/audit":{recordAuditEvent:async()=>{}},
        };
        const compiled=ts.transpileModule(await readFile("app/api/admin/email-campaigns/route.ts","utf8"),
          {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
        const route = {} as { POST(request:Request): Promise<Response> };
        new Function("exports","require",compiled)(route,(name:string)=>{
          assert(name in imports,`Unexpected dependency: ${name}`);return imports[name];
        });
        const submit = async () => {
          const response=await route.POST(new Request("https://fixture.invalid/api/admin/email-campaigns", {method:"POST",
            body:JSON.stringify({ action:scheduled?"schedule":"send",draftId:draft.id,rowVersion:draft.rowVersion,pdf:"saved",
              subject:"Synthetic",body:"Fixture",mode:"ALL",scheduledLocal:"2099-01-01T10:00" })}));
          assert.equal(response.status,200); const data=await response.json();assert.equal(data.queuedPdf,true);return {id:data.campaignId};
        };
        const submits = await Promise.all([submit(), submit()]);
        assert.deepEqual(submits.map(x=>x?.id), [draft.id,draft.id]);
        assert.equal(await db.campaignRecipient.count({where:{campaignId:draft.id}}),160);
        const accepted = new Map<string,{ payload:string; receipt:string }>();
        let calls = 0;
        const hooks: Parameters<typeof runPdfChunk>[1] = {
          now:()=>clock, eligible:async()=>true,
          prepare:async(_,row)=>({to:row.email,subject:"Fixture",html:"Synthetic",unsubscribeUrl:"https://example.invalid/"+row.id}),
          send:async(message, file, key)=>{
            calls++; const payload=JSON.stringify([message,file]);
            const prior=accepted.get(key);
            if(prior){ assert.deepEqual(JSON.parse(payload),JSON.parse(prior.payload)); return prior.receipt; }
            const receipt="mock-"+(accepted.size+1);
            accepted.set(key,{payload,receipt}); return receipt;
          },
        };
        if(!scheduled) clock=new Date(+new Date()+500);
        if(scheduled) { await runPdfChunk(db,hooks); assert.equal(calls,0); clock=due; }
        await pg.exec('CREATE TRIGGER interrupt BEFORE UPDATE ON "CampaignRecipient" FOR EACH ROW EXECUTE FUNCTION lose_receipt()');
        for(let i=0;i<6;i++) await runPdfChunk(db,hooks);
        assert.equal(accepted.size,72);
        await assert.rejects(runPdfChunk(db,hooks));
        assert.equal(accepted.size,80);
        assert.equal(await db.campaignRecipient.count({where:{campaignId:draft.id,status:"SENT"}}),79);
        await pg.exec('DROP TRIGGER interrupt ON "CampaignRecipient"');
        assert.equal((await submit())?.id,draft.id); // reopened draft URL/replayed submission
        await runPdfChunk(db,hooks); assert.equal(calls,80); // lease still held
        clock=new Date(+clock+(expired?25*3600_000:121_000));
        for(let i=0;i<7;i++) await runPdfChunk(db,hooks);
        const result=await db.emailCampaign.findUniqueOrThrow({where:{id:draft.id}});
        assert.equal(accepted.size,160);
        assert.equal(calls,expired?160:161);
        assert.equal(result.sentCount,expired?159:160);
        assert.equal(result.failedCount,expired?1:0);
        assert.equal(result.status,expired?"PARTIAL":"SENT");
        if(expired) assert.match((await db.campaignRecipient.findFirstOrThrow({where:{campaignId:draft.id,status:"FAILED"}})).error!,/uncertain/);
        assert.equal((await submit())?.id,draft.id);
        await runPdfChunk(db,hooks); assert.equal(calls,expired?160:161);
      });
    }
  } finally { await db.$disconnect(); await pg.close(); }
});
