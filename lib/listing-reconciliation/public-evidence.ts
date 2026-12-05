export const publicStatuses = ["Active", "Pending", "Sold", "Withdrawn", "Expired", "Active Under Contract", "Removed"] as const;
export type PublicObservation = {
  url: string;
  source: string;
  status: typeof publicStatuses[number];
  eventDate: string | null;
  listingId: string;
  origin: string;
};

export function parsePublicObservation(input: Record<string, unknown>): PublicObservation | null {
  if (input.exactProperty !== true || typeof input.url !== "string" || input.url.length > 2048 ||
      typeof input.origin !== "string" || input.origin.length > 120 ||
      typeof input.listingId !== "string" || input.listingId.length > 80) return null;
  let url: URL;
  try { url = new URL(input.url); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || !url.hostname.includes(".") || url.pathname === "/") return null;
  const status = publicStatuses.find(value => value === input.status);
  if (!status) return null;
  const eventDate = input.eventDate === "" ? null : input.eventDate;
  if (eventDate !== null) {
    if (typeof eventDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) return null;
    const date = new Date(eventDate);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== eventDate) return null;
  }
  url.hash = "";
  for (const key of Array.from(url.searchParams.keys())) if (key.startsWith("utm_")) url.searchParams.delete(key);
  return { url: url.href, source: url.hostname.replace(/^www\./, ""), status, eventDate,
    listingId: input.listingId.trim(), origin: input.origin.trim() };
}

export function publicEvidenceSummary(observations: PublicObservation[]) {
  const listings = new Set(observations.map(row => row.listingId.toLowerCase()).filter(Boolean));
  const statuses = new Set(observations.map(row => row.status));
  const dates = new Set(observations.flatMap(row => row.eventDate ? [row.eventDate] : []));
  if (listings.size > 1 || statuses.size > 1 || dates.size > 1) return "Conflicting public signals. Check the current listing.";
  const reference = observations[0];
  if (!reference) return "No public observations saved.";
  if (!["Pending", "Sold", "Withdrawn", "Expired"].includes(reference.status)) {
    return `${reference.status} signal. Review the listing history.`;
  }
  const originBySource = new Map<string, Set<string>>();
  for (const row of observations) {
    const origin = row.origin.toLowerCase();
    if (!origin || !row.eventDate || !row.listingId || listings.size !== 1) continue;
    const origins = originBySource.get(row.source) ?? new Set<string>();
    origins.add(origin);
    originBySource.set(row.source, origins);
  }
  const origins = new Set([...originBySource.values()].flatMap(values => values.size === 1 ? [...values] : []));
  return origins.size < 2 ? "Public signal saved. Independent corroboration is unconfirmed." :
    `${origins.size} recorded source origins agree on ${reference.status}. Owner review required.`;
}

const manualTargets = { Pending: "Pending", Sold: "Sold", Withdrawn: "Offline", Expired: "Offline" } as const;
type CandidateStatus = keyof typeof manualTargets;
export type ManualFinding = {
  target: typeof manualTargets[CandidateStatus];
  event: PublicObservation;
  sources: PublicObservation[];
  ready: boolean;
  reason: string;
};

export function assessManualFinding(observations: PublicObservation[]): ManualFinding | null {
  const events = observations.filter((row): row is PublicObservation & { status: CandidateStatus; eventDate: string } =>
    Object.hasOwn(manualTargets, row.status) && Boolean(row.eventDate));
  const event = events.sort((a, b) => b.eventDate.localeCompare(a.eventDate))[0];
  if (!event) return null;
  const sameEvent = events.filter(row => row.status === event.status && row.eventDate === event.eventDate);
  const sources = [...new Map(sameEvent.map(row => [row.source, row])).values()];
  const listingIds = new Set(sameEvent.map(row => row.listingId.toLowerCase()).filter(Boolean));
  const target = manualTargets[event.status];
  const hold = (reason: string) => ({ target, event, sources, reason, ready: false });
  if (listingIds.size > 1 || observations.some(row =>
    row.status !== event.status && (row.eventDate === null || row.eventDate >= event.eventDate))) {
    return hold("Conflicting or newer listing signal. Check the latest listing.");
  }
  if (sources.length < 2) return hold("Only one public site reported the dated event.");
  const origins = new Set(sources.map(row => row.origin.toLowerCase()).filter(Boolean));
  if (origins.size === 1 && sources.every(row => row.origin)) return hold("The public pages credit the same upstream source.");
  return { target, event, sources, ready: true,
    reason: origins.size >= 2 ? "Multiple reported source origins. Review the current listing before updating HDPhotoHub." :
      "Public sites agree. Independent source origins are unconfirmed." };
}
