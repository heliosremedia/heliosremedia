import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import {
  library,
  hash,
  type Query,
  type Content,
} from "./standards/library.ts";
import {
  credentials,
  authorization,
  resource,
  redirect,
  client,
  scope,
} from "./standards/oauth.ts";
import { rpc, tools } from "./standards/mcp.ts";
import { randomUUID } from "node:crypto";

test("Studio + MCP: grant, OAuth, revision locks, approval, isolation and revocation", async () => {
  const pg = new PGlite();
  try {
    await pg.exec(`CREATE TABLE "AdminUser"(id text primary key,"workspaceId" text,"displayName" text,role text,active boolean,state text,"sessionVersion" int);
 INSERT INTO "AdminUser" SELECT id,'tenant',id,CASE WHEN id='owner' THEN 'OWNER' ELSE 'VIEWER' END,true,'ACTIVE',1 FROM unnest(ARRAY['editor','owner','peer','viewer']) id;
 INSERT INTO "AdminUser" VALUES ('foreign','other','foreign','VIEWER',true,'ACTIVE',1);
 CREATE TABLE "StudioPortalGrant" (account text,permission text); INSERT INTO "StudioPortalGrant" VALUES ('editor','TEAM_PORTAL')`);
    const migration = readFileSync(
      new URL(
        "../prisma/migrations/20261223010000_sop_library/migration.sql",
        import.meta.url,
      ),
      "utf8",
    );
    await pg.exec(migration);
    await pg.exec(migration);
    const db: Query = async <T>(sql: string, params: unknown[]) =>
      (await pg.query<T>(sql, params)).rows;
    const content: Content = {
      title: "Composition",
      category: "Photography",
      sections: [{ heading: "Room", kind: "shots", text: "Wide\nDetail" }],
    };
    const store = library(db, "tenant", "owner", async () => [
      { code: "SOP-001", edition: 1, content },
    ]);
    const login = (userId: string, workspaceId = "tenant") =>
      store.identify({ userId, sessionVersion: 1, workspaceId });
    const owner = (await login("owner"))!;
    assert.equal(await login("editor"), null);
    await assert.rejects(store.grant(owner, "foreign", true));
    await store.grant(owner, "editor", true);
    await store.grant(owner, "peer", true);
    const a = (await login("editor"))!,
      peer = (await login("peer"))!;
    assert.equal(a.owner, false);
    assert.equal(await login("editor", "other"), null);
    assert.equal(await login("viewer"), null);
    await assert.rejects(store.grant(a, "viewer", true));
    const oauth = credentials(db, store, "tenant"),
      verifier = "z".repeat(64);
    const params = new URLSearchParams({
      state: "example",
      client_id: client,
      redirect_uri: redirect,
      resource,
      scope,
      response_type: "code",
      code_challenge: hash(verifier),
      code_challenge_method: "S256",
    });
    for (const field of [
      "redirect_uri",
      "resource",
      "client_id",
      "scope",
      "code_challenge_method",
    ]) {
      const bad = new URLSearchParams(params);
      bad.set(field, "bad");
      assert.throws(() => authorization(bad));
    }
    const code = new URL(await oauth.code(a, params)).searchParams.get("code")!;
    const exchange = new URLSearchParams({
      code,
      resource,
      redirect_uri: redirect,
      grant_type: "authorization_code",
      code_verifier: verifier,
    });
    const wrong = new URLSearchParams(exchange);
    wrong.set("code_verifier", "a".repeat(50));
    await assert.rejects(oauth.exchange(wrong));
    const tokens = await oauth.exchange(exchange);
    await assert.rejects(oauth.exchange(exchange));
    const header = "Bearer " + tokens.access_token;
    assert(!tools.some((t) => /publish|grant|admin|payroll/.test(t.name)));
    const call = async (name: string, args: object, token = header) => {
      const res = await rpc(
        {
          jsonrpc: "2.0",
          method: "tools/call",
          id: 1,
          params: { name, arguments: args },
        },
        store,
        () => oauth.bearer(token),
        async () => ({ image: randomUUID() }),
      );
      const body = await res.json();
      return {
        status: res.status,
        failed: body.error || body.result.isError,
        data: body.result && JSON.parse(body.result.content[0].text),
      };
    };
    assert.equal((await call("list_standards", {}, "")).status, 401);
    assert.equal(
      (await call("read_standard", { code: "SOP-001" })).data.edition,
      1,
    );
    const draft = randomUUID(),
      create = {
        draft,
        code: "SOP-003",
        base: 0,
        content,
        summary: "new guide",
      };
    assert.equal((await call("create_draft", create)).data.revision, 1);
    assert((await call("create_draft", create)).failed);
    assert.equal((await store.drafts(peer, draft)).length, 0);
    await assert.rejects(
      store.change(peer, { action: "submit", draft, revision: 1 }),
    );
    assert((await call("publish", { draft, revision: 1 })).failed);
    assert(
      (await call("submit_draft", { draft, revision: 1, action: "publish" }))
        .failed,
    );
    assert.equal(
      (await call("submit_draft", { draft, revision: 1 })).data.status,
      "submitted",
    );
    await assert.rejects(
      store.change(a, { action: "publish", draft, revision: 2 }),
    );
    await assert.rejects(
      store.change(owner, { action: "publish", draft, revision: 2 }, true),
    );
    await assert.rejects(
      store.change(owner, { action: "publish", draft, revision: 1 }),
    );
    assert(
      (
        await call("revise_draft", {
          draft,
          revision: 2,
          content,
          summary: "later",
        })
      ).failed,
    );
    await store.change(owner, {
      action: "return",
      draft,
      revision: 2,
      feedback: "Explain angles",
    });
    const update = {
      draft,
      revision: 3,
      content: { ...content, title: "Angles" },
      summary: "Angles",
    };
    assert.equal((await call("revise_draft", update)).data.revision, 4);
    assert((await call("revise_draft", update)).failed);
    assert.equal(
      (await call("submit_draft", { draft, revision: 4 })).data.revision,
      5,
    );
    assert.equal((await store.published()).length, 0);
    await store.change(owner, {
      action: "publish",
      draft,
      revision: 5,
      content,
    });
    assert.equal(
      (await call("read_standard", { code: "SOP-003" })).data.content.title,
      "Angles",
    );
    assert.equal(
      (await call("draft_status", { draft })).data.status,
      "published",
    );
    assert.equal((await store.drafts(a, draft)).length, 6);
    const ids = [randomUUID(), randomUUID()];
    for (const id of ids) {
      assert.equal(
        (
          await call("create_draft", {
            ...create,
            draft: id,
            base: 1,
            code: "SOP-001",
          })
        ).data.revision,
        1,
      );
      assert.equal(
        (await call("revise_draft", { ...update, draft: id, revision: 1 })).data
          .revision,
        2,
      );
      await store.change(a, { action: "submit", draft: id, revision: 2 });
    }
    const results = await Promise.allSettled(
      ids.map((draft) =>
        store.change(owner, { action: "publish", draft, revision: 3 }),
      ),
    );
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(
      (await call("read_standard", { code: "SOP-001" })).data.edition,
      2,
    );
    await pg.exec("UPDATE sop_token SET expires=now() WHERE kind='access'");
    assert.equal((await call("list_drafts", {})).status, 401);
    const refresh = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
    });
    const fresh = await oauth.exchange(refresh);
    await assert.rejects(oauth.exchange(refresh));
    assert(await oauth.bearer("Bearer " + fresh.access_token));
    await store.grant(owner, "editor", false);
    assert.equal(await login("editor"), null);
    await store.grant(owner, "editor", true);
    assert.equal(await oauth.bearer("Bearer " + fresh.access_token), null);
    assert.deepEqual(await db('SELECT * FROM "StudioPortalGrant"', []), [
      { account: "editor", permission: "TEAM_PORTAL" },
    ]);
    await pg.exec(
      'UPDATE "AdminUser" SET "sessionVersion"=2 WHERE id=\'editor\'',
    );
    assert.equal(await login("editor"), null);
  } finally {
    await pg.close();
  }
});
