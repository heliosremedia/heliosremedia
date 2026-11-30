import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";

assert.ok(process.argv[2], "Pass the reviewed Uploader checkout path.");
const uploader = pathToFileURL(resolve(process.argv[2]) + "/");
const studioCheckout = process.argv[3] ? pathToFileURL(resolve(process.argv[3]) + "/") : new URL("../../", import.meta.url);
const { createStudioPayBridge } = await import(new URL("lib/studio-team-pay-bridge.ts", studioCheckout));
const { studioTeamPaySchedule } = await import(new URL("lib/team-pay-schedule-service.ts", studioCheckout));
const { makeTeamPayRouter } = await import(new URL("lib/team-pay/server/team-pay-router.mjs", uploader));
const { readTeamHubVisitsFromStudio } = await import(new URL("lib/team-pay/hub/team-hub-studio-client.mjs", uploader));
const remote = "https://helios-upload-portal-fixture-helios-real-estate-media.vercel.app";
const studio = "https://heliosremedia-fixture-helios-real-estate-media.vercel.app";
const secret = "fixture-key-".repeat(5);
const weekStart = "2026-11-30";
const now = new Date("2026-11-30T18:00:00Z");
const memberId = "12345678-0000-0000-0000-000000000001";
const staffId = 7;
const owner = { userId: "fixture-owner", role: "OWNER", email: "owner@example.test" };
const person = { id: memberId, role: "photographer", source: "portal", displayName: "Fixture photographer", canPhotograph: true };
const shared = {
  VERCEL_ENV: "preview",
  TEAM_PAY_BRIDGE_SECRET: secret,
  PORTAL_TEAM_HDPH_STAFF_MAP: JSON.stringify({ [memberId]: staffId }),
};
const studioEnv = {
  ...shared,
  TEAM_PAY_UPLOADER_PREVIEW_ORIGIN: remote,
  TEAM_PAY_STUDIO_SCHED_ENABLED: "true",
  TEAM_PAY_WORKSPACE_ID: "fixture",
  HDPH_SUMMARY_WORKSPACE_ID: "fixture",
  HDPH_SUMMARY_BRAND_ID: "11",
  HDPH_V3_TOKEN: "synthetic-hub",
  PORTAL_TEAM_HDPH_TIME_ZONE: "America/Denver",
};
const uploaderEnv = {
  ...shared,
  TEAM_PAY_STUDIO_PREVIEW_ORIGIN: studio,
  TEAM_PAY_SCHEDULE_SOURCE: "studio",
  TEAM_PAY_LIVE_ENABLED: "true",
  TEAM_PAY_WRITES_ENABLED: "false",
  TEAM_PAY_EMAILS_ENABLED: "false",
  TEAM_PAY_ACTIVATION_WEEK: weekStart,
  TEAM_PAY_OWNER_USER_ID: owner.userId,
};
const visit = {
  orderId: 4, staffId, date: weekStart, minute: 540, taskIds: [5], anchors: ["4:5"],
  address: "Fixture Lane", city: "Fixture City", timeLabel: "9:00 AM", timeRange: "9:00 AM",
};
const services = { assigned: ["showcase"], booked: ["showcase"], unmappedAssigned: 0 };
const noNetwork = () => assert.fail("Unexpected provider operation");
let providerReads = 0;
const toStudio = async (url, init) => {
  assert.equal(url, studio + "/api/internal/team-pay-schedule");
  assert.equal(init.credentials, "omit");
  assert.equal(new Headers(init.headers).has("cookie"), false);
  return studioTeamPaySchedule(new Request(url, init), {
    env: studioEnv, clock: () => now,
    readWeek: async request => {
      providerReads++;
      assert.equal(request.hubStaffId, staffId);
      assert.equal(request.weekStart, weekStart);
      return { state: "ready", visits: [request.forProduction ? { ...visit, productionServices: services } : visit] };
    },
  });
};
const route = makeTeamPayRouter({
  env: uploaderEnv, clock: () => now, identity: async request => request.actor,
  adminLookup: async () => [{ id: owner.userId, role: owner.role, email: owner.email }],
  fetcher: toStudio,
  openStore: async () => ({
    enrolledMembers: async () => [{ memberId, name: person.displayName }],
    getWeek: async () => ({ memberId, weekStart, revision: 1, status: "draft", ready: true, lines: [] }),
    saveDraft: noNetwork, submitWeek: noNetwork, claimNotices: noNetwork,
  }),
});
async function requestUploader(url, init = {}, actor) {
  assert.equal(new URL(url).origin, remote);
  const headers = new Headers();
  const response = {
    setHeader: (key, value) => headers.set(key, value),
    status(code) { this.code = code; return this; },
    end(body) { this.body = body; },
  };
  const result = await route({
    method: init.method ?? "GET", headers: Object.fromEntries(new Headers(init.headers)),
    body: init.body, actor,
  }, response, new URL(url));
  assert.ok(result);
  return new Response(response.body, { status: response.code, headers });
}
const bridge = createStudioPayBridge({ env: studioEnv, secret, clock: () => +now, fetcher: requestUploader });

test("Studio signs enrolled-member reads which Uploader accepts and Studio decodes", async () => {
  assert.deepEqual(await bridge(owner, { action: "photographer-preview-members" }), {
    photographers: [{ id: memberId, name: person.displayName }],
  });
  const result = await bridge(owner, { action: "list", weekStart });
  assert.equal(result.weeks[0].memberId, memberId);
  assert.equal(result.weeks[0].revision, 1);
});

test("Studio owner preview renders the real Uploader view via the Studio schedule round trip", async () => {
  const { preview } = await bridge(owner, { action: "photographer-preview", memberId, section: "week" });
  assert.equal(preview.memberId, memberId);
  assert.match(preview.html, /Fixture Lane/);
  assert.doesNotMatch(preview.html, /<form\b/);
  const native = await requestUploader(remote + "/team-portal/my-pay.html", {}, person);
  assert.equal(native.status, 200);
  assert.match(await native.text(), /My Pay/);
  assert.equal((await requestUploader(remote + "/team-portal/my-pay.html")).status, 303);
  assert.equal((await requestUploader(remote + "/team-portal/my-pay.html", { method: "POST" }, person)).status, 403);
});

test("Production Standards receives the separate signed service projection", async () => {
  const result = await readTeamHubVisitsFromStudio(person, {
    env: uploaderEnv, fetcher: toStudio, now, from: weekStart, forProduction: true,
  });
  assert.equal(result.state, "ready");
  assert.deepEqual(result.visits, [{ ...visit, productionServices: services }]);
});

test("Denied roles, unverified staff and expired bridge requests leave providers untouched", async () => {
  const before = providerReads;
  await assert.rejects(bridge({ ...owner, role: "EDITOR" }, { action: "list", weekStart }), { status: 403 });
  const expired = createStudioPayBridge({ secret, env: studioEnv, clock: () => +now - 60_000, fetcher: requestUploader });
  await assert.rejects(expired(owner, { action: "list", weekStart }), { status: 403 });
  const unknown = await readTeamHubVisitsFromStudio({ ...person, id: "12345678-0000-0000-0000-000000000099" }, {
    env: uploaderEnv, fetcher: noNetwork, now,
  });
  assert.equal(unknown.state, "not_linked");
  assert.equal(providerReads, before);
});
