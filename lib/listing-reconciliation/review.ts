import type { HubStatus, Site } from "./inventory.ts";

export const dispositions = ["Verified mismatch", "No change", "Conflict", "Source unavailable"] as const;
export type Disposition = typeof dispositions[number];
export type Identity = { address: string; unit: string; zip: string; propertyId: string };
type Listing = Identity & { board: string; listingId: string };
export type ListingStatus = "Active" | "Pending" | "Closed" | "Expired" | "Withdrawn" | "Active Under Contract" | "Removed";
export type Event = Listing & {
  status: ListingStatus;
  eventDate: string | null;
  feedId: string;
  source: string;
  reference: string;
  authority: "authoritative" | "syndicated" | "public";
};
export type Evidence = {
  listing: Listing | null;
  events: Event[];
  feedId: string | null;
  permission: "fixture" | "authorized" | "unavailable";
  latestCheckedAt: string | null;
  hold?: string;
};
export type Review = {
  site: Site;
  disposition: Disposition;
  observed: Event | null;
  evidence: Event[];
  proposed: "Live" | "Pending" | "Sold" | "Offline" | null;
  latestListingCheck: string;
  checkedAt: string | null;
  reason: string;
  fixture: boolean;
};

const suffixes: Record<string, string> = {
  STREET: "ST", ROAD: "RD", AVENUE: "AVE", DRIVE: "DR", LANE: "LN", COURT: "CT",
  BOULEVARD: "BLVD", PLACE: "PL", CIRCLE: "CIR", TRAIL: "TRL", PARKWAY: "PKWY",
};
const directions: Record<string, string> = {
  NORTH: "N", SOUTH: "S", EAST: "E", WEST: "W", NORTHEAST: "NE", NORTHWEST: "NW", SOUTHEAST: "SE", SOUTHWEST: "SW",
};
const textKey = (value: string) => value.trim().toUpperCase();
function addressKey(value: string) {
  const tokens = textKey(value).replace(/[.,]/g, "").split(/\s+/);
  return tokens.map((token, index) => {
    if (index === tokens.length - 1 || index === tokens.length - 2 && directions[tokens.at(-1)!]) {
      return suffixes[token] ?? directions[token] ?? token;
    }
    return index === 1 ? directions[token] ?? token : token;
  }).join(" ");
}
const unitKey = (unit: string) => textKey(unit).replace(/^(?:UNIT\s+|APT\s+|SUITE\s+|#\s*)/, "");
const zipKey = (zip: string) => /^(\d{5})(?:-\d{4})?$/.exec(zip.trim())?.[1];
function propertyMatches(a: Identity, b: Identity) {
  return Boolean(a.propertyId && a.address && zipKey(a.zip) && a.propertyId === b.propertyId &&
    zipKey(a.zip) === zipKey(b.zip) && addressKey(a.address) === addressKey(b.address) && unitKey(a.unit) === unitKey(b.unit));
}
function listingMatches(a: Listing, b: Listing) {
  return Boolean(a.board.trim() && a.listingId.trim() && textKey(a.board) === textKey(b.board) && textKey(a.listingId) === textKey(b.listingId));
}
function siteMatches(site: Site, identity: Identity) {
  const parts = /^(.*?)(?:\s+(?:UNIT|APT|SUITE)\s+|\s*#\s*)(\S+)$/i.exec(site.address);
  const street = parts?.[1] ?? site.address;
  const unit = parts?.[2] ?? "";
  return Boolean(site.zip && zipKey(site.zip) && zipKey(site.zip) === zipKey(identity.zip) &&
    addressKey(street) === addressKey(identity.address) && unitKey(unit) === unitKey(identity.unit));
}
function validDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
const statusMap: Partial<Record<ListingStatus, NonNullable<Review["proposed"]>>> = {
  Active: "Live", Pending: "Pending", Closed: "Sold", Expired: "Offline", Withdrawn: "Offline",
};
const currentListing = (event: Event) => ["Active", "Pending", "Active Under Contract"].includes(event.status);
const listingKey = (event: Event) => JSON.stringify([textKey(event.board), textKey(event.listingId)]);
function newestCurrentListing(events: Event[], prior: Event) {
  const newestDates = new Map<string, string>();
  for (const event of events) {
    if (!validDate(event.eventDate)) continue;
    const key = listingKey(event);
    const date = newestDates.get(key);
    if (!date || event.eventDate > date) newestDates.set(key, event.eventDate);
  }
  return events.find(event => Boolean(event.board.trim() && event.listingId.trim()) &&
    !listingMatches(event, prior) && currentListing(event) && event.eventDate === newestDates.get(listingKey(event)) &&
    validDate(event.eventDate) && validDate(prior.eventDate) && event.eventDate >= prior.eventDate);
}

export function reviewSite(site: Site, input?: Evidence): Review {
  const evidence = input?.events ?? [];
  const fixture = input?.permission === "fixture";
  const checkedAt = input?.latestCheckedAt ?? null;
  const finish = (disposition: Disposition, reason: string, observed: Event | null = null,
    latestListingCheck = "Unavailable", proposed: Review["proposed"] = null): Review =>
    ({ site, evidence, fixture, checkedAt, disposition, reason, observed, latestListingCheck, proposed });
  if (!site.status) return finish("Conflict", "HDPhotoHub reported inconsistent site observations.");
  if (input?.hold) return finish("Conflict", input.hold, evidence[0] ?? null, "Unresolved");
  if (!input || input.permission === "unavailable" || !input.feedId) {
    return finish("Source unavailable", "Review public listing evidence for this property.", evidence[0] ?? null);
  }
  const listing = input.listing;
  if (!listing || !siteMatches(site, listing) || !listing.propertyId) {
    return finish("Conflict", "Board, listing ID, address, unit, ZIP and property identity must match.");
  }
  const events = [...new Map(evidence.filter(event => event.authority === "authoritative" && event.feedId === input.feedId &&
    propertyMatches(event, listing) && validDate(event.eventDate))
    .map(event => [JSON.stringify([textKey(event.board), textKey(event.listingId), event.status, event.eventDate]), event])).values()]
    .sort((a, b) => b.eventDate!.localeCompare(a.eventDate!));
  const exact = events.filter(event => listingMatches(event, listing));
  const observed = exact[0] ?? null;
  if (!observed) return finish("Conflict", "No dated authoritative event matched this exact listing.", evidence[0] ?? null);
  if (!checkedAt || !Number.isFinite(Date.parse(checkedAt)) || checkedAt.slice(0, 10) < observed.eventDate!) {
    return finish("Source unavailable", "A complete newer-listing check is required.", observed);
  }
  const throughDate = checkedAt.slice(0, 10);
  if (events.some(event => event.eventDate! > throughDate)) {
    return finish("Conflict", "Listing events extend past the completed lookup.", observed, "Unresolved");
  }
  const newer = newestCurrentListing(events, observed);
  const ambiguous = exact.some(event => event.eventDate === observed.eventDate && event.status !== observed.status);
  const removal = evidence.some(event => event.status === "Removed" && propertyMatches(event, listing) &&
    (!validDate(event.eventDate) || event.eventDate >= observed.eventDate!));
  if (newer) {
    return finish("Conflict", "A different active, pending or under-contract listing may supersede the matched listing.",
      observed, `${newer.board} ${newer.listingId} · ${newer.status} · ${newer.eventDate}`);
  }
  if (ambiguous || removal) return finish("Conflict", "Competing events require owner review.", observed, "Unresolved");
  const proposed = statusMap[observed.status];
  const checked = fixture ? "Fixture lookup clear" : "No newer active or pending listing found";
  if (!proposed) return finish("Conflict", `${observed.status} alone does not support a status change.`, observed, checked);
  if (["Basic Delivery", "Preparing", "Archived"].includes(site.status)) {
    return finish("No change", "This Hub delivery state is outside the listing-status workflow.", observed, checked);
  }
  if (site.status === proposed) return finish("No change", "The dated event agrees with the Hub status.", observed, checked);
  return finish("Verified mismatch", "The exact listing has a dated status event and a completed newer-listing check.", observed, checked, proposed);
}

export function relistedSites(previous: Review[], current: Review[]) {
  const priorBySite = new Map(previous.map(row => [row.site.siteId, row.observed]));
  return current.filter(({ site, evidence, checkedAt }) => {
    const prior = priorBySite.get(site.siteId);
    return prior && checkedAt && newestCurrentListing(evidence.filter(event => event.authority === "authoritative" &&
      event.feedId === prior.feedId && propertyMatches(event, prior) &&
      validDate(event.eventDate) && event.eventDate <= checkedAt.slice(0, 10)), prior);
  }).map(row => row.site.siteId);
}

export function isListingState(status: HubStatus | null): status is NonNullable<Review["proposed"]> {
  return status === "Live" || status === "Pending" || status === "Sold" || status === "Offline";
}
