import assert from "node:assert/strict";
import test from "node:test";
import { approvedEditorialLab, editorialLabConfig } from "./editorial-lab.ts";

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
