// Run after prisma generate. This process never imports the production DB client.
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {PrismaPGlite} from "pglite-prisma-adapter";
import {PrismaClient} from "../../app/generated/prisma/client.ts";
import test from "node:test";
import assert from "node:assert/strict";

test("empty migration, scoped grant, constraints, revoked access and unchanged sibling portals",async()=>{
 const pg=new PGlite();
 const db=new PrismaClient({adapter:new PrismaPGlite(pg)});
 try{
  await pg.exec(`CREATE TABLE "AdminUser"(id text primary key,"workspaceId" text);
    INSERT INTO "AdminUser" VALUES ('staff','studio'),('owner','studio');
    CREATE TABLE "StudioPortalGrant" ("userId" text,permission text);
    INSERT INTO "StudioPortalGrant" SELECT 'staff',unnest(ARRAY['OPERATIONS','TEAM_PORTAL','MY_PAY','UPLOADER']);`);
  const portals=async()=> (await pg.query('SELECT * FROM "StudioPortalGrant" ORDER BY permission')).rows;
  const before=await portals();
  await pg.exec(readFileSync(new URL("../../prisma/migrations/20261219193000_operations_console_read/migration.sql",import.meta.url),"utf8"));
  const key={userId:"staff",workspaceId:"studio"};
  const data={...key,market:"CO",grantedBy:"owner"};
  const grants=db.operationsConsoleGrant;
  assert.equal(await grants.count(),0);
  await assert.rejects(grants.create({data:{...data,market:"CA"}}));
  await assert.rejects(grants.create({data:{...data,userId:"unknown"}}));
  await grants.create({data});
  assert.equal((await grants.createMany({data:[data],skipDuplicates:true})).count,0);
  assert.equal(await grants.count({where:key}),1);
  assert.equal((await grants.deleteMany({where:{...key,workspaceId:"other"}})).count,0);
  assert.equal((await grants.deleteMany({where:key})).count,1);
  assert.equal(await grants.count(),0);
  assert.deepEqual(await portals(),before);
 }finally{await db.$disconnect();await pg.close();}
});
