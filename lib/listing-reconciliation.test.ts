import assert from "node:assert/strict";
import test from "node:test";
import { approvePlan, changeFor, executeBatch, makePlan, permitsAutomation, type LogEntry, type WritePolicy } from "./listing-reconciliation/batch.ts";
import { caseEvidence, fixtureMonitoring, fixtureReviews } from "./listing-reconciliation/fixture.ts";
import { captureHdPhotoHubInventory } from "./listing-reconciliation/hub-read.ts";
import { baseline, filters, inventoryChanges, reconcileInventory, scanInventory } from "./listing-reconciliation/inventory.ts";
import { relistedSites, reviewSite, type Event, type Review } from "./listing-reconciliation/review.ts";

const closedCase = fixtureReviews.find(row => row.site.siteId === 9100061)!;
const exact = caseEvidence.get(closedCase.site.siteId)!;
const event = exact.events[0];
const at = "2026-12-05T17:00:00Z";

test("December 5 is a Hub baseline, and both regression cases have the expected outcomes", () => {
  assert.equal(Object.values(baseline.counts).reduce((a, b) => a + b, 0), 622);
  assert.equal(closedCase.site.status, "Pending");
  assert.equal(closedCase.observed?.listingId, "FIXTURE-CLOSED");
  assert.equal(closedCase.observed?.eventDate, "2026-10-27");
  assert.equal(closedCase.proposed, "Sold");
  assert.equal(closedCase.fixture, true);
  const conflictingCase = fixtureReviews.find(row => row.site.siteId === 9100062)!;
  assert.equal(conflictingCase.disposition, "Conflict");
  assert.equal(conflictingCase.proposed, null);
  assert.equal(conflictingCase.evidence.length, 2);
  assert.deepEqual(fixtureMonitoring.newSites, [4]);
  assert.deepEqual(fixtureMonitoring.relisted, [5]);
});

test("matches exact board, MLS, address, unit, ZIP, property ID and authoritative dated event", () => {
  const variations: Partial<Event>[] = [
    { address: "599 Reconciliation Test St" }, { listingId: "FIXTURE-OTHER" }, { board: "Other Board" },
    { unit: "A" }, { zip: "80003" }, { propertyId: "different-parcel" },
    { eventDate: null }, { eventDate: "2026-10-32" }, { authority: "public" }, { authority: "syndicated" },
    { status: "Removed" }, { status: "Active Under Contract" },
  ];
  for (const variation of variations) {
    const match = reviewSite(closedCase.site, { ...exact, events: [{ ...event, ...variation }] });
    assert.equal(match.proposed, null, JSON.stringify(variation));
  }
  const syndicated = { ...event, source: "Syndicated copy", authority: "syndicated" } as const;
  assert.equal(reviewSite(closedCase.site, { ...exact, events: [event, syndicated] }).proposed, "Sold");
  assert.equal(reviewSite(closedCase.site, { ...exact, permission: "unavailable" }).disposition, "Source unavailable");
  assert.equal(reviewSite(closedCase.site, { ...exact, latestCheckedAt: null }).disposition, "Source unavailable");
});

test("newer active or pending listing holds the old closure and resurfaces the property", () => {
  const listing: Event = { ...event, status: "Active", listingId: "relist", eventDate: "2026-11-12" };
  const row = reviewSite(closedCase.site, { ...exact, events: [event, listing] });
  assert.equal(row.disposition, "Conflict");
  assert.equal(row.proposed, null);
  assert.deepEqual(relistedSites([closedCase], [row]), [closedCase.site.siteId]);
  const withdrawn: Event = { ...listing, status: "Withdrawn", eventDate: "2026-11-17" };
  assert.equal(reviewSite(closedCase.site, { ...exact, events: [event, listing, withdrawn] }).proposed, "Sold");
});

test("scan pages all filters, preserves duplicate observations and reports inventory changes", async () => {
  const calls: string[] = [];
  const site = { siteId: 55, displayStatus: "Live", address: "1 Test Rd", postalCode: "80001" };
  const current = await scanInventory(async (filter, offset) => {
    calls.push(`${filter}:${offset}`);
    if (filter === "live" && !offset) return { sites: [site], truncated: true, nextOffset: 1 };
    if (filter === "live") return { sites: [site], truncated: false };
    if (filter === "pending") return { sites: [{ ...site, displayStatus: "Pending" }], truncated: false };
    return { sites: [], truncated: false };
  }, () => at);
  assert.deepEqual(calls, ["live:0", "live:1", ...filters.slice(1).map(filter => `${filter}:0`)]);
  assert.equal(current.sites.length, 1);
  assert.equal(current.sites[0].observations.length, 3);
  assert.equal(current.sites[0].status, null);
  const previous = reconcileInventory([{ ...site, filter: "live" }, { ...site, filter: "live", siteId: 56 }], "2026-12-04");
  assert.deepEqual(inventoryChanges(previous, current), { newSites: [], missingSites: [56], changedSites: [55] });
  await assert.rejects(scanInventory(async () => ({ sites: [], truncated: true })), /Incomplete/);
});

test("v3 read adapter uses the documented status filters and offset, and fails on wrong brand or outage", async () => {
  const requests: string[] = [];
  const snapshot = await captureHdPhotoHubInventory("test-token", 77, async (input, options) => {
    const url = new URL(String(input));
    const status = url.searchParams.get("status");
    const offset = url.searchParams.get("offset");
    assert.equal(url.origin, "https://api.hd.pics");
    assert.equal(url.pathname, "/sites/search");
    assert.equal(new Headers(options?.headers).get("hd-version"), "3.0");
    requests.push(`${status}:${offset}`);
    return status === "active" && offset === "0"
      ? Response.json({ nextPage: "1", data: [{ siteId: "15", brandId: "77", status: "active", mls: "123",
        location: { address: "100 Test St", address2: "4C", postalCode: "80001" } }] })
      : Response.json({ data: [] });
  });
  assert.deepEqual(requests, ["active:0", "active:1", ...filters.slice(1).map(filter => `${filter}:0`)]);
  assert.equal(snapshot.sites[0].observations[0].mlsNumber, "123");
  assert.equal(snapshot.sites[0].address, "100 Test St Unit 4C");
  await assert.rejects(captureHdPhotoHubInventory("test-token", 77, async () =>
    Response.json({ data: [{ brandId: 78 }] })), /crossed/);
  await assert.rejects(captureHdPhotoHubInventory("test-token", 77, async () =>
    new Response(null, { status: 503 })), /503/);
});

const fullPolicy: WritePolicy = {
  stopped: false, feedAuthorized: true, sideEffectsTested: true, automation: true, approvedRules: true,
};
const clock = Date.parse(at);
const sold = changeFor(closedCase, false)!;
const pendingRow = fixtureReviews.find(row => row.site.siteId === 1)!;
const pending = changeFor(pendingRow, false)!;
const rows = new Map([[sold.siteId, closedCase], [pending.siteId, pendingRow]]);
function batchFixture(options: { review?: Review; read?: "offline" | "stale" | "mismatch"; failWrite?: boolean; stopped?: boolean } = {}) {
  const plan = makePlan([sold, pending]);
  const approval = approvePlan(plan, "owner", clock);
  const log: LogEntry[] = [];
  const writes: number[] = [];
  const states = new Map(plan.changes.map(change => [change.siteId, change.before]));
  const run = () => executeBatch({
    plan, approval, actorId: "owner", now: () => clock,
    policy: () => ({ ...fullPolicy, stopped: options.stopped ?? false }),
    adapter: {
      mode: "fixture", supports: () => true, async reserveWrite() {},
      async review(id) { return options.review ?? rows.get(id)!; },
      async read(id) {
        if (options.read === "offline") throw new Error("Provider unavailable");
        const status = options.read === "mismatch" ? "Offline" : states.get(id)!;
        return { status, version: status, checkedAt: options.read === "stale" ? clock - 60_000 : clock };
      },
      async write(change, version) {
        assert.equal(version, states.get(change.siteId));
        writes.push(change.siteId);
        if (options.failWrite) throw new Error("Unknown outcome");
        states.set(change.siteId, change.after);
      },
    },
    appendAudit: async entry => { log.push(entry); },
  });
  return { run, log, writes };
}

test("default-off automation excludes Offline, Live, visibility changes and unapproved policies", () => {
  assert.equal(permitsAutomation({ ...fullPolicy, automation: false }, sold), false);
  assert.equal(permitsAutomation({ ...fullPolicy, approvedRules: false }, sold), false);
  assert.equal(permitsAutomation({ ...fullPolicy, feedAuthorized: false }, sold), false);
  assert.equal(permitsAutomation({ ...fullPolicy, stopped: true }, sold), false);
  assert.equal(permitsAutomation(fullPolicy, { ...sold, after: "Offline" }), false);
  assert.equal(permitsAutomation(fullPolicy, { ...sold, after: "Live" }), false);
  assert.equal(permitsAutomation(fullPolicy, { ...sold, changesPublicLinks: true }), false);
  assert.equal(permitsAutomation(fullPolicy, sold), true);
});

test("batch verifies readbacks and stops on kill switch, stale evidence, mismatched state, or outage", async () => {
  const good = batchFixture();
  assert.deepEqual((await good.run()).map(entry => entry.phase), ["verified", "verified"]);
  assert.deepEqual(good.log.map(entry => entry.phase), ["attempt", "verified", "attempt", "verified"]);
  for (const options of [{ read: "offline" }, { read: "stale" }, { read: "mismatch" }, { stopped: true },
    { review: { ...pendingRow, checkedAt: "2026-12-01" } }] as const) {
    const blocked = batchFixture(options);
    assert.deepEqual((await blocked.run()).map(entry => entry.phase), ["blocked"]);
    assert.equal(blocked.writes.length, 0);
  }
  const uncertain = batchFixture({ failWrite: true });
  assert.deepEqual((await uncertain.run()).map(entry => entry.phase), ["needs-review"]);
  assert.deepEqual(uncertain.writes, [pending.siteId]);
});

test("scheduled audit periods follow Denver dates across midnight and calendar boundaries", async () => {
  const { inventoryCadence, inventoryPeriod } = await import("./listing-reconciliation/schedule.ts");
  assert.equal(inventoryCadence(""), null);
  assert.equal(inventoryCadence("biweekly"), "biweekly");
  assert.equal(inventoryPeriod(new Date("2026-12-07T06:59Z"), "weekly"), "2026-11-30");
  assert.equal(inventoryPeriod(new Date("2026-12-07T07:00Z"), "weekly"), "2026-12-07");
  assert.equal(inventoryPeriod(new Date("2026-12-20T23:00Z"), "biweekly"), "2026-12-07");
  assert.equal(inventoryPeriod(new Date("2026-12-21T08:00Z"), "biweekly"), "2026-12-21");
  assert.equal(inventoryPeriod(new Date("2027-01-01T02:00Z"), "monthly"), "2026-12-01");
  assert.equal(inventoryPeriod(new Date("2027-01-01T08:00Z"), "monthly"), "2027-01-01");
});

test("scheduled inventory failure preserves previous capture, then retry publishes once", async () => {
  const { runInventoryAudit } = await import("./listing-reconciliation/schedule.ts");
  const lastGood = reconcileInventory(closedCase.site.observations, at);
  let saved = lastGood;
  let status: "idle" | "running" | "done" = "idle";
  let fail = true;
  const audit = () => runInventoryAudit({
    period: "2026-12-07",
    async claim() {
      if (status !== "idle") return null;
      status = "running";
      return "fixture-lease";
    },
    async capture() {
      if (fail) throw new Error("Partial scan interrupted by provider outage");
      return reconcileInventory(closedCase.site.observations, "2026-12-07T17:00:00Z");
    },
    async finish(lease, inventory) {
      assert.equal(lease, "fixture-lease");
      saved = inventory;
      status = "done";
      return true;
    },
    async fail() { status = "idle"; },
  });
  assert.equal((await audit()).status, "failed");
  assert.equal(saved, lastGood);
  fail = false;
  assert.deepEqual((await Promise.all([audit(), audit()])).map(result => result.status), ["completed", "skipped"]);
  assert.equal(saved.capturedAt, "2026-12-07T17:00:00Z");
  assert.equal((await audit()).status, "skipped");
});

test("public evidence holds conflicts and counts shared feeds once without proposing updates", async () => {
  const { parsePublicObservation, publicEvidenceSummary } = await import("./listing-reconciliation/public-evidence.ts");
  const fields = { url: "https://www.redfin.com/fixture", status: "Sold", origin: "Example Board",
    eventDate: "2026-11-25", listingId: "FIXTURE-1", exactProperty: true };
  const redfin = parsePublicObservation(fields)!;
  const realtor = parsePublicObservation({ ...fields, url: "https://www.realtor.com/fixture" })!;
  const broker = parsePublicObservation({ ...fields, url: "https://www.coldwellbanker.com/fixture", origin: "Direct broker confirmation" })!;
  assert.equal(parsePublicObservation({ ...fields, exactProperty: false }), null);
  assert.equal(parsePublicObservation({ ...fields, url: "javascript:alert(1)" }), null);
  assert.equal(parsePublicObservation({ ...fields, eventDate: "2026-02-30" }), null);
  assert.match(publicEvidenceSummary([redfin, realtor]), /unconfirmed/);
  assert.match(publicEvidenceSummary([redfin, realtor, broker]), /2 recorded source origins.*Owner review/);
  assert.match(publicEvidenceSummary([redfin, { ...realtor, status: "Active" }]), /Conflicting/);
  assert.match(publicEvidenceSummary([redfin, { ...realtor, listingId: "RELIST-2" }]), /Conflicting/);
  assert.match(publicEvidenceSummary([{ ...redfin, status: "Removed" }]), /Review the listing history/);
  assert.equal(reviewSite(closedCase.site).proposed, null);
});

test("automatic research reports dated evidence grounded in allowlisted search URLs", async () => {
  const { parseSearchLeads, searchPublicListingPages } = await import("./listing-reconciliation/public-search.ts");
  const output = [
    { type: "web_search_call", status: "completed", action: { sources: [{ url: "https://www.coldwellbanker.com/fixture" }] } },
    { type: "message", content: [{ type: "output_text", text: JSON.stringify({ observations: [
      ...["https://www.redfin.com/fixture", "https://www.coldwellbanker.com/fixture", "https://www.redfin.com/ungrounded"].map(url =>
        ({ url, status: "Sold", eventDate: "2026-10-23", listingId: "FIXTURE", origin: "", exactProperty: true })),
    ] }), annotations: [
      { type: "url_citation", url: "https://www.redfin.com/fixture?tracking=1", title: "Fixture A" },
      { type: "url_citation", url: "https://www.redfin.com/fixture#facts", title: "Fixture A" },
      { type: "url_citation", url: "https://www.realtor.com/fixture" },
      { type: "url_citation", url: "https://redfin.com.example.invalid/fixture" },
      { type: "url_citation", url: "http://www.redfin.com/fixture" },
    ] }] },
  ];
  const links = parseSearchLeads(output);
  assert.deepEqual(links, [
    { url: "https://www.redfin.com/fixture", source: "redfin.com", title: "Fixture A" },
    { url: "https://www.realtor.com/fixture", source: "realtor.com", title: "realtor.com" },
  ]);
  assert.throws(() => parseSearchLeads(output.slice(1)), /did not complete/);
  const searched = await searchPublicListingPages(closedCase.site, "fixture-key", "fixture-model", async (url, request) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    const body = JSON.parse(String(request?.body));
    assert.equal(body.store, false);
    assert.equal(body.max_tool_calls, 3);
    assert.deepEqual(JSON.parse(body.input), { address: closedCase.site.address, zip: closedCase.site.zip });
    return Response.json({ status: "completed", output });
  });
  assert.deepEqual(searched.observations.map(observation => observation.source), ["redfin.com", "coldwellbanker.com"]);
  assert.ok(searched.leads.some(lead => lead.source === "realtor.com"));
});

test("manual status differences use dated agreement and hold shared feeds, removals and relists", async () => {
  const { assessManualFinding } = await import("./listing-reconciliation/public-evidence.ts");
  const redfin = { url: "https://www.redfin.com/fixture", source: "redfin.com", status: "Sold" as const,
    eventDate: "2026-10-23", listingId: "FIXTURE", origin: "Board A" };
  const realtor = { ...redfin, url: "https://www.realtor.com/fixture", source: "realtor.com", origin: "" };
  assert.equal(assessManualFinding([redfin, realtor])?.target, "Sold");
  assert.equal(assessManualFinding([redfin, realtor])?.ready, true);
  assert.equal(assessManualFinding([redfin])?.ready, false);
  assert.equal(assessManualFinding([redfin, { ...realtor, origin: "Board A" }])?.ready, false);
  for (const status of ["Active", "Pending", "Removed"] as const) {
    assert.equal(assessManualFinding([redfin, realtor, { ...redfin, status, eventDate: "2026-11-01" }])?.ready, false);
  }
  assert.equal(assessManualFinding([{ ...redfin, status: "Removed" }]), null);
  assert.equal(assessManualFinding([redfin, realtor].map(row => ({ ...row, status: "Withdrawn" })))?.target, "Offline");
});

test("scheduled research prioritizes changed sites, then rotates earlier checks within the budget", async () => {
  const { choosePublicResearchSites, listingPropertyKey } = await import("./listing-reconciliation/public-search.ts");
  const candidates = fixtureReviews.map(row => row.site);
  const changed = new Set([2]);
  const alreadyChecked = new Map([[listingPropertyKey(candidates.find(site => site.siteId === 2)!), at]]);
  assert.equal(choosePublicResearchSites(candidates, new Map(), changed, at, 2)[0].siteId, 2);
  const due = choosePublicResearchSites(candidates, alreadyChecked, changed, at, 2);
  assert.equal(due.length, 2);
  assert.ok(due.every(site => site.siteId !== 2));
});

test("a failed public search stays eligible for retry during the same inventory period", async () => {
  const { choosePublicResearchSites, completedPublicResearchChecks, listingPropertyKey } =
    await import("./listing-reconciliation/public-search.ts");
  const failedSite = fixtureReviews.find(row => row.site.siteId === 1)!.site;
  const completedSite = fixtureReviews.find(row => row.site.siteId === 2)!.site;
  const capturedAt = "2026-12-05T15:00:00Z";
  const checked = completedPublicResearchChecks([
    { metadata: { property: listingPropertyKey(failedSite), status: "failed" }, createdAt: new Date("2026-12-05T16:00:00Z") },
    { metadata: { property: listingPropertyKey(completedSite), status: "completed" }, createdAt: new Date("2026-12-05T16:00:00Z") },
  ]);
  const retried = choosePublicResearchSites([failedSite, completedSite], checked, new Set(), capturedAt, 2);
  assert.deepEqual(retried.map(site => site.siteId), [failedSite.siteId]);
});

test("production access follows the existing Helios owner workspace even without a separate environment setting", async () => {
  const { canOpenListingReconciliation, listingReconciliationWorkspaceId } = await import("./listing-reconciliation/workspace.ts");
  const owner = { role: "OWNER", workspaceId: "helios-default-workspace" };
  const production = { VERCEL_ENV: "production" };
  assert.equal(listingReconciliationWorkspaceId(production), owner.workspaceId);
  assert.equal(canOpenListingReconciliation(owner, production), true);
  const misconfigured = { ...production, LISTING_RECONCILIATION_WORKSPACE_ID: "other-workspace" };
  assert.equal(canOpenListingReconciliation(owner, misconfigured), true);
  assert.equal(canOpenListingReconciliation({ ...owner, role: "ADMIN" }, production), false);
  assert.equal(canOpenListingReconciliation({ ...owner, workspaceId: "other-workspace" }, misconfigured), false);
  assert.equal(canOpenListingReconciliation({ ...owner, workspaceId: null }, {}), false);
  assert.equal(canOpenListingReconciliation(owner, { VERCEL_ENV: "preview" }), false);
  assert.equal(canOpenListingReconciliation({ ...owner, workspaceId: "fixture" }, {
    VERCEL_ENV: "preview", LISTING_RECONCILIATION_WORKSPACE_ID: " fixture ",
  }), true);
});
