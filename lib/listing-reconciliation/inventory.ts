export const filters = ["live", "pending", "sold", "offline", "basicdelivery", "preparing", "archived"] as const;
export type Filter = typeof filters[number];
export type HubStatus = "Live" | "Pending" | "Sold" | "Offline" | "Basic Delivery" | "Preparing" | "Archived";
export const baseline = { date: "2026-12-05", total: 622, counts: { Live: 302, Pending: 7, Sold: 114, Offline: 199 } } as const;
export type HubRow = {
  siteId: number;
  address: string;
  postalCode: string | null;
  displayStatus: string;
  filter: Filter;
  city?: string;
  region?: string;
  bought?: string | null;
  deliveryLevel?: string;
  providerStatus?: string;
  bannerId?: number | null;
  mlsNumber?: string | null;
};
export type Site = {
  siteId: number;
  address: string;
  zip: string | null;
  status: HubStatus | null;
  observations: HubRow[];
};
export type HubPage = { sites: Omit<HubRow, "filter">[]; nextOffset?: number | null; truncated: boolean };
export type Inventory = { capturedAt: string; sites: Site[] };

const displayByFilter: Record<Filter, HubStatus> = {
  live: "Live", pending: "Pending", sold: "Sold", offline: "Offline",
  basicdelivery: "Basic Delivery", preparing: "Preparing", archived: "Archived",
};

export function reconcileInventory(rows: HubRow[], capturedAt: string): Inventory {
  if (!Number.isFinite(Date.parse(capturedAt))) throw new Error("Invalid inventory timestamp");
  const sites = new Map<number, Site>();
  for (const row of rows) {
    if (!Number.isSafeInteger(row.siteId) || row.siteId < 1 || !filters.includes(row.filter) ||
        typeof row.address !== "string" || (row.postalCode !== null && typeof row.postalCode !== "string")) {
      throw new Error("Invalid HDPhotoHub inventory row");
    }
    const expected = displayByFilter[row.filter];
    const label = row.displayStatus === "Basic Delivery (also called Delivery Only)" ? "Basic Delivery" : row.displayStatus;
    const status = label === expected ? expected : null;
    const previous = sites.get(row.siteId);
    if (!previous) {
      sites.set(row.siteId, { siteId: row.siteId, address: row.address, zip: row.postalCode, status, observations: [row] });
      continue;
    }
    if (previous.status !== status || previous.address !== row.address || previous.zip !== row.postalCode) previous.status = null;
    previous.observations.push(row);
  }
  return { capturedAt, sites: [...sites.values()].sort((a, b) => a.siteId - b.siteId) };
}

export async function scanInventory(
  search: (filter: Filter, offset: number) => Promise<HubPage>,
  now: () => string = () => new Date().toISOString(),
): Promise<Inventory> {
  const capturedAt = now();
  const rows: HubRow[] = [];
  for (const filter of filters) {
    let offset = 0;
    for (;;) {
      const page = await search(filter, offset);
      rows.push(...page.sites.map(site => ({ ...site, filter })));
      if (page.nextOffset == null && page.truncated === false) break;
      if (!Number.isSafeInteger(page.nextOffset) || page.nextOffset! <= offset || page.sites.length === 0) {
        throw new Error(`Incomplete HDPhotoHub pagination for ${filter}`);
      }
      offset = page.nextOffset!;
    }
  }
  return reconcileInventory(rows, capturedAt);
}

export function inventoryChanges(previous: Inventory, current: Inventory) {
  if (Date.parse(current.capturedAt) <= Date.parse(previous.capturedAt)) throw new Error("Inventory is out of order");
  const before = new Map(previous.sites.map(site => [site.siteId, site]));
  const after = new Set(current.sites.map(site => site.siteId));
  const mlsNumbers = (site: Site) => [...new Set(site.observations.flatMap(row => row.mlsNumber ? [row.mlsNumber] : []))].sort().join(",");
  return {
    newSites: current.sites.filter(site => !before.has(site.siteId)).map(site => site.siteId),
    missingSites: previous.sites.filter(site => !after.has(site.siteId)).map(site => site.siteId),
    changedSites: current.sites.filter(site => {
      const prior = before.get(site.siteId);
      return prior && (prior.status !== site.status || prior.address !== site.address || prior.zip !== site.zip || mlsNumbers(prior) !== mlsNumbers(site));
    }).map(site => site.siteId),
  };
}
