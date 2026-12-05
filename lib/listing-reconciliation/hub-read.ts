import { scanInventory, type Filter, type HubPage } from "./inventory.ts";

const displayStatus: Record<Filter, string> = {
  live: "Live", pending: "Pending", sold: "Sold", offline: "Offline",
  basicdelivery: "Basic Delivery", preparing: "Preparing", archived: "Archived",
};
type V3Row = {
  siteId: string | number;
  brandId: string | number;
  status: string;
  bannerId?: string | number | null;
  mls?: string | null;
  bought?: string | null;
  location?: { address?: string; address2?: string; city?: string; region?: string; postalCode?: string } | null;
};

export function captureHdPhotoHubInventory(token: string, brandId: number, fetcher: typeof fetch = fetch, deadline?: AbortSignal) {
  if (!token.trim() || !Number.isSafeInteger(brandId) || brandId < 1) throw new Error("HDPhotoHub token and brand are required.");
  return scanInventory(async (filter, offset): Promise<HubPage> => {
    const url = new URL("https://api.hd.pics/sites/search");
    url.search = new URLSearchParams({
      status: filter === "live" ? "active" : filter,
      quantity: "100", offset: String(offset), sort: "created",
    }).toString();
    const timeout = AbortSignal.timeout(15_000);
    const response = await fetcher(url, {
      headers: { Accept: "application/json", "hd-version": "3.0", "hd-token": token },
      cache: "no-store", redirect: "error", signal: deadline ? AbortSignal.any([deadline, timeout]) : timeout,
    });
    if (!response.ok) throw new Error(`HDPhotoHub inventory read failed (${response.status})`);
    const page = await response.json() as { data?: V3Row[]; nextPage?: number | string | null };
    if (!Array.isArray(page.data)) throw new Error("HDPhotoHub returned an invalid inventory page.");
    const sites = page.data.map(row => {
      if (Number(row.brandId) !== brandId) throw new Error("HDPhotoHub inventory crossed the configured brand.");
      if (typeof row.status !== "string") throw new Error("HDPhotoHub did not report the underlying site state.");
      const location = row.location;
      const street = location?.address ?? "";
      const line2 = location?.address2?.trim();
      const unit = line2 ? (/^(?:UNIT|APT|SUITE)\s+|^#/i.test(line2) ? line2 : `Unit ${line2}`) : "";
      return {
        siteId: Number(row.siteId), address: [street, unit].filter(Boolean).join(" "), postalCode: location?.postalCode ?? null,
        city: location?.city, region: location?.region, bought: row.bought, mlsNumber: row.mls,
        bannerId: row.bannerId == null ? null : Number(row.bannerId), providerStatus: row.status,
        displayStatus: displayStatus[filter],
      };
    });
    const nextOffset = page.nextPage == null ? null : Number(page.nextPage);
    return { sites, nextOffset, truncated: nextOffset !== null };
  });
}
