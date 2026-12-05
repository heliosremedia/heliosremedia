import "server-only";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { getAdminSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { fixtureMonitoring, fixtureReviews } from "./fixture";
import { inventoryChanges, reconcileInventory, type HubRow, type Inventory } from "./inventory";
import { reviewSite } from "./review";
import { inventoryConnection } from "./scheduled-inventory";
import { inventoryCadence, inventoryPeriod } from "./schedule";
import { canOpenListingReconciliation } from "./workspace";
import { assessManualFinding, type ManualFinding, type PublicObservation } from "./public-evidence";
import { listingPropertyKey, publicAuditVersion, publicObservationAction, publicSearchAction } from "./public-search";
import type { Site } from "./inventory";

export const reconciliationPath = "/admin/listing-reconciliation";

export async function getReconciliationOwner() {
  const session = await getAdminSession();
  return session && canOpenListingReconciliation(session) ? session : null;
}

export function isReconciliationOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  const allowed = process.env.LISTING_RECONCILIATION_ALLOWED_ORIGINS?.split(",").map(value => value.trim()) ??
    [new URL(request.url).origin];
  return Boolean(origin && fetchSite !== "cross-site" && fetchSite !== "same-site" && allowed.includes(origin));
}

async function loadSnapshot(path: string) {
  const [body, captured] = await Promise.all([readFile(path, "utf8"), readFile(`${path}.timestamp`, "utf8")]);
  const rows = body.trim().split("\n").map(line => JSON.parse(line) as HubRow);
  if (!rows.length) throw new Error("Empty HDPhotoHub snapshot");
  return reconcileInventory(rows, captured.trim());
}

export async function getReconciliationQueue(workspaceId: string, mode: "inventory" | "fixtures") {
  if (mode === "fixtures") return { rows: fixtureReviews, capturedAt: null, changes: fixtureMonitoring };
  const path = process.env.LISTING_RECONCILIATION_INVENTORY_PATH;
  const directory = process.env.LISTING_RECONCILIATION_SNAPSHOT_DIR;
  try {
    const completed = await prisma.listingInventoryRun.findMany({
      where: { workspaceId, status: "COMPLETED" }, orderBy: { period: "desc" }, take: 2,
      select: { snapshot: true },
    });
    const saved = completed.flatMap(run => {
      if (!run.snapshot) return [];
      const value = run.snapshot as unknown as Inventory;
      return [reconcileInventory(value.sites.flatMap(site => site.observations), value.capturedAt)];
    });
    if (saved[0]) {
      const latest = saved[0];
      const prior = saved[1] ?? (path ? await loadSnapshot(path).catch(() => null) : null);
      const changes = prior && Date.parse(prior.capturedAt) < Date.parse(latest.capturedAt) ?
        { ...inventoryChanges(prior, latest), relisted: [] } : null;
      return { rows: latest.sites.map(site => reviewSite(site)), capturedAt: latest.capturedAt, changes };
    }
    if (!path && !directory) return { rows: [], capturedAt: null, changes: null };
    let snapshot: Inventory;
    let previous: Inventory | null = null;
    if (directory) {
      const files = (await readdir(directory)).filter(name => /^\d{4}-.*\.json$/.test(name)).sort().reverse();
      const readCapture = async (name: string) => {
        const captured = JSON.parse(await readFile(join(directory, name), "utf8")) as Inventory;
        return reconcileInventory(captured.sites.flatMap(site => site.observations), captured.capturedAt);
      };
      if (!files[0]) return { rows: [], capturedAt: null, changes: null };
      [snapshot, previous] = await Promise.all([readCapture(files[0]),
        files[1] ? readCapture(files[1]) : path ? loadSnapshot(path) : null]);
    } else {
      snapshot = await loadSnapshot(path!);
    }
    const changes = previous ? { ...inventoryChanges(previous, snapshot), relisted: [] } : null;
    return { rows: snapshot.sites.map(site => reviewSite(site)), capturedAt: snapshot.capturedAt, changes };
  } catch (cause) {
    console.error("Unable to read listing reconciliation inventory", cause);
    return { rows: [], capturedAt: null, changes: null };
  }
}

export async function recentRehearsals(workspaceId: string) {
  const events = await prisma.listingReconciliationAudit.findMany({
    where: { workspaceId, action: { in: ["LISTING_BATCH_APPROVED", "LISTING_BATCH_RESULT"] } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 15,
    select: { id: true, summary: true, actorEmail: true, createdAt: true },
  });
  return events.map(event => ({ ...event, createdAt: event.createdAt.toISOString() }));
}

export async function getManualReview(workspaceId: string, sites: Site[], capturedAt: string | null) {
  const live = sites.filter(site => site.status === "Live");
  const findings: Record<number, ManualFinding> = {};
  if (!capturedAt || !live.length) return { findings, checked: 0, total: live.length };
  const results = await prisma.listingReconciliationAudit.findMany({
    where: { workspaceId, action: { in: [publicSearchAction, publicObservationAction] }, createdAt: { gte: new Date(capturedAt) } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { action: true, metadata: true },
  });
  const checked = new Map<string, PublicObservation[]>();
  const reviewed = new Map<string, PublicObservation[]>();
  for (const { action, metadata } of results) {
    const result = metadata as { property?: string; status?: string; version?: number; observations?: PublicObservation[]; observation?: PublicObservation } | null;
    if (!result?.property) continue;
    if (action === publicObservationAction && result.observation) {
      const observations = reviewed.get(result.property) ?? [];
      observations.push(result.observation);
      reviewed.set(result.property, observations);
    } else if (action === publicSearchAction && result.status === "completed" && result.version === publicAuditVersion &&
        Array.isArray(result.observations) && !checked.has(result.property)) {
      checked.set(result.property, result.observations);
    }
  }
  let audited = 0;
  for (const site of live) {
    const key = listingPropertyKey(site);
    if (checked.has(key)) audited++;
    const finding = assessManualFinding([...(checked.get(key) ?? []), ...(reviewed.get(key) ?? [])]);
    if (finding) findings[site.siteId] = finding;
  }
  return { findings, checked: audited, total: live.length };
}


export async function inventoryScheduleStatus(workspaceId: string) {
  const cadence = inventoryCadence();
  if (!cadence) return "Scheduled Hub inventory checks are paused.";
  if (!inventoryConnection(workspaceId)) return "Scheduled Hub inventory checks are waiting for the account connection.";
  const period = inventoryPeriod(new Date(), cadence);
  const run = await prisma.listingInventoryRun.findUnique({
    where: { workspaceId_period: { workspaceId, period } },
    select: { status: true, expiresAt: true },
  });
  const cadenceLabel = { weekly: "Weekly", biweekly: "Every other week", monthly: "Monthly" }[cadence];
  if (run?.status === "COMPLETED") return `${cadenceLabel} Hub inventory check completed for the period starting ${period}.`;
  if (run?.status === "FAILED" || (run?.expiresAt && run.expiresAt <= new Date())) {
    return "The scheduled Hub check did not finish. The queue shows the last completed inventory.";
  }
  return run?.status === "RUNNING" ? "Scheduled Hub inventory check in progress." :
    `${cadenceLabel} Hub inventory checks are enabled. The current period is awaiting a capture.`;
}
