import type { Inventory } from "./inventory.ts";

export const cadences = ["weekly", "biweekly", "monthly"] as const;
export type Cadence = typeof cadences[number];
const dayMs = 86_400_000;
const denver = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit",
});

export function inventoryCadence(value = process.env.LISTING_RECONCILIATION_CADENCE) {
  return cadences.find(cadence => cadence === value) ?? null;
}

export function inventoryPeriod(now: Date, cadence: Cadence) {
  const parts = denver.formatToParts(now);
  const part = (name: string) => Number(parts.find(item => item.type === name)?.value);
  const localDay = Date.UTC(part("year"), part("month") - 1, part("day"));
  if (cadence === "monthly") return new Date(Date.UTC(part("year"), part("month") - 1, 1)).toISOString().slice(0, 10);
  const monday = Date.UTC(2026, 11, 7);
  const interval = dayMs * (cadence === "weekly" ? 7 : 14);
  return new Date(monday + Math.floor((localDay - monday) / interval) * interval).toISOString().slice(0, 10);
}

export async function runInventoryAudit({
  period, claim, capture, finish, fail,
}: {
  period: string;
  claim: () => Promise<string | null>;
  capture: () => Promise<Inventory>;
  finish: (lease: string, inventory: Inventory) => Promise<boolean>;
  fail: (lease: string) => Promise<void>;
}) {
  const lease = await claim();
  if (!lease) return { period, status: "skipped" } as const;
  try {
    const inventory = await capture();
    if (!inventory.sites.length) throw new Error("The provider returned an empty inventory.");
    if (!await finish(lease, inventory)) return { period, status: "skipped" } as const;
    return { period, status: "completed", siteCount: inventory.sites.length } as const;
  } catch {
    await fail(lease);
    return { period, status: "failed" } as const;
  }
}
