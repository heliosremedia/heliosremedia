import assert from "node:assert/strict";
import test from "node:test";
import { approvedEditorialLab, editorialLabConfig, launchOwnerLab, ownerLabConfig } from "./editorial-lab.ts";

const owner = { role: "OWNER", workspaceId: "approved-workspace" };
const recipe = "a".repeat(64);
const env = {
  HELIOS_EDITORIAL_LAB_ENABLED: "1",
  HELIOS_EDITORIAL_LAB_WORKSPACE_ID: owner.workspaceId,
  HELIOS_EDITORIAL_LAB_ORIGIN: "https://editorial.example/",
  HELIOS_EDITORIAL_LAB_APPROVED_RECIPE: recipe,
  HELIOS_EDITORIAL_LAB_TOKEN: "a".repeat(40),
};

test("Studio makes no request without explicit enablement and owner access", async () => {
  const request: typeof fetch = async () => { assert.fail("Unexpected request"); };
  assert.equal(await approvedEditorialLab(owner, {}, request), null);
  assert.equal(await approvedEditorialLab({...owner,role:"ADMIN"}, env, request), null);
  assert.equal(await approvedEditorialLab({ ...owner, workspaceId: "elsewhere" }, env, request), null);
  assert.equal(editorialLabConfig({ ...env, HELIOS_EDITORIAL_LAB_ORIGIN: "http://editorial.example" }), null);
  assert.equal(editorialLabConfig({ ...env, HELIOS_EDITORIAL_LAB_ORIGIN: "https://editorial.example/other" }), null);
});

test("Studio redirects only when the current private release matches its pinned approval", async () => {
  const proof = {
    ready: true, recipe_sha256: recipe, evaluation_sha256: "b".repeat(64), reference_sha256: "c".repeat(64),
  };
  const request: typeof fetch = async (url, options) => {
    assert.equal(String(url), "https://editorial.example/api/integration/studio/readiness");
    assert.equal(options?.redirect, "error");
    assert.equal(options?.cache, "no-store");
    assert.equal(new Headers(options?.headers).get("Authorization"), `Bearer ${env.HELIOS_EDITORIAL_LAB_TOKEN}`);
    return Response.json(proof);
  };
  assert.equal(String(await approvedEditorialLab(owner, env, request)), "https://editorial.example/");
  assert.equal(await approvedEditorialLab(owner, env, async () => Response.json({ ready: false }, { status: 409 })), null);
  assert.equal(await approvedEditorialLab(owner, env, async () => Response.json({ ...proof, recipe_sha256: "d".repeat(64) })), null);
  assert.equal(await approvedEditorialLab(owner, env, async () => { throw new Error("Unavailable"); }), null);
});

test("private editing is scoped to one active owner and cannot activate release mode", async () => {
  const session = { ...owner, userId: "one", expiresAt: Date.now() + 60000 };
  const settings = { ...env, HELIOS_EDITORIAL_LAB_ENABLED: "0", HELIOS_EDITORIAL_OWNER_ENABLED: "1",
    HELIOS_EDITORIAL_OWNER_ID: "one", HELIOS_EDITORIAL_OWNER_KEY: "s".repeat(43) };
  for (const change of [{ role: "ADMIN" }, { userId: "two" }, { workspaceId: "two" }, { expiresAt: 1 }]) {
    assert.equal(ownerLabConfig({ ...session, ...change }, settings), null);
  }
  for (const url of ["http://lab.example", "https://preview.chatgpt.site", "https://me@lab.example", "https://lab.example/foo"]) {
    assert.equal(ownerLabConfig(session, { ...settings, HELIOS_EDITORIAL_LAB_ORIGIN: url }), null);
  }
  const both = { ...settings, HELIOS_EDITORIAL_LAB_ENABLED: "1" };
  assert.equal(editorialLabConfig(both), null);
  assert.equal(ownerLabConfig(session, both), null);
  const ticket = "x".repeat(43);
  const launch = await launchOwnerLab(session, settings, async (url, options) => {
    assert.equal(String(url), "https://editorial.example/api/studio/launch");
    assert.equal(options?.redirect, "error");
    assert.deepEqual(JSON.parse(String(options?.body)), { workspace: owner.workspaceId, userId: "one", role: "OWNER", expiresAt: session.expiresAt });
    return Response.json({ ticket, origin: "https://worker.example" });
  });
  assert.equal(launch?.href, "https://worker.example/#studio-ticket=" + ticket);
  assert.equal(await launchOwnerLab(session, settings, async () => Response.json({ ticket: "invalid" })), null);
});
