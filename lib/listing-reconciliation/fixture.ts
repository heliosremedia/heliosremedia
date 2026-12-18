import { inventoryChanges, reconcileInventory } from "./inventory.ts";
import { relistedSites, reviewSite, type Event, type Evidence } from "./review.ts";

const snapshotDate = "2026-12-05T17:00:00.000Z";
const close = {
  address: "601 Reconciliation Test Street", unit: "", zip: "80000", propertyId: "fixture-property-closed",
  board: "TESTBOARD", listingId: "FIXTURE-CLOSED", status: "Closed", eventDate: "2026-10-27",
  feedId: "testboard-fixture", source: "TESTBOARD regression fixture", reference: "TESTBOARD FIXTURE-CLOSED",
  authority: "authoritative",
} satisfies Event;
const conflictingCase = {
  address: "602 Reconciliation Test Ln", unit: "", zip: "80001", propertyId: "fixture-property-conflict",
  board: "", listingId: "", status: "Closed", eventDate: null,
  feedId: "audit-notes", source: "Earlier sale signal (day unverified)", reference: "Provided regression brief",
  authority: "public",
} satisfies Event;
const pending = {
  ...close, address: "101 Test Loop", zip: "80001", propertyId: "fixture-property-pending",
  board: "TEST", listingId: "PENDING-1", status: "Pending", eventDate: "2026-12-04",
  source: "Synthetic MLS event", reference: "PENDING-1",
} satisfies Event;
const offline = {
  ...pending, address: "102 Test Loop", propertyId: "fixture-property-offline", listingId: "OFFLINE-1",
  status: "Withdrawn", reference: "OFFLINE-1",
} satisfies Event;
const current = { ...pending, address: "103 Test Loop", propertyId: "fixture-property-current", listingId: "LIVE-1", status: "Active", reference: "LIVE-1" } satisfies Event;
const priorSale = { ...pending, address: "105 Test Loop", propertyId: "fixture-property-relist", listingId: "HISTORY-1",
  reference: "HISTORY-1", status: "Closed", eventDate: "2026-10-30" } satisfies Event;
const relist = { ...priorSale, listingId: "RELIST-1", reference: "RELIST-1", status: "Active", eventDate: "2026-12-04" } satisfies Event;
const fixtureEvidence = (event: Event): Evidence => ({
  listing: event, events: [event], feedId: event.feedId, permission: "fixture", latestCheckedAt: snapshotDate,
});

export const fixtureInventory = reconcileInventory([
  { siteId: 9100061, filter: "pending", displayStatus: "Pending", address: "601 Reconciliation Test St", postalCode: "80000" },
  { siteId: 9100062, filter: "live", displayStatus: "Live", address: "602 Reconciliation Test Ln", postalCode: "80001" },
  { siteId: 1, filter: "live", displayStatus: "Live", address: "101 Test Loop", postalCode: "80001" },
  { siteId: 2, filter: "live", displayStatus: "Live", address: "102 Test Loop", postalCode: "80001" },
  { siteId: 3, filter: "live", displayStatus: "Live", address: "103 Test Loop", postalCode: "80001" },
  { siteId: 4, filter: "live", displayStatus: "Live", address: "104 Test Loop", postalCode: "80001" },
  { siteId: 5, filter: "sold", displayStatus: "Sold", address: "105 Test Loop", postalCode: "80001" },
], snapshotDate);

export const caseEvidence = new Map<number, Evidence>([
  [9100061, fixtureEvidence(close)],
  [9100062, {
    listing: null, permission: "fixture", feedId: null, latestCheckedAt: null,
    events: [conflictingCase, { ...conflictingCase, status: "Removed", source: "Later removal signal (date unverified)" }],
    hold: "A Earlier sale and later removal signal conflict. Confirm exact listing history and any relist.",
  }],
  [1, fixtureEvidence(pending)], [2, fixtureEvidence(offline)], [3, fixtureEvidence(current)], [5, { ...fixtureEvidence(priorSale), events: [priorSale, relist] }],
]);
export const fixtureReviews = fixtureInventory.sites.map(site => reviewSite(site, caseEvidence.get(site.siteId)));

const priorInventory = reconcileInventory(fixtureInventory.sites.filter(site => site.siteId !== 4)
  .flatMap(site => site.observations), "2026-12-03T17:00:00.000Z");
const priorReviews = priorInventory.sites.map(site => reviewSite(site, site.siteId === 5 ?
  { ...fixtureEvidence(priorSale), latestCheckedAt: priorInventory.capturedAt } : undefined));
export const fixtureMonitoring = {
  ...inventoryChanges(priorInventory, fixtureInventory),
  relisted: relistedSites(priorReviews, fixtureReviews),
};
