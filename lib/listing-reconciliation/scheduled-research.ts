import "server-only";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { inventoryChanges, type Inventory } from "./inventory";
import { inventoryCadence, inventoryPeriod } from "./schedule";
import { choosePublicResearchSites, completedPublicResearchChecks, listingPropertyKey, publicAuditVersion, publicSearchAction, searchPublicListingPages } from "./public-search";
import { listingReconciliationWorkspaceId } from "./workspace";

const actor = { actorId: "system:listing-public-search", actorEmail: "system@helios.invalid" };

export async function runScheduledResearch(now = new Date()) {
  const cadence = inventoryCadence();
  const workspaceId = listingReconciliationWorkspaceId();
  if (process.env.LISTING_RECONCILIATION_PUBLIC_SEARCH_ENABLED !== "true" || !workspaceId || !cadence) return { status: "paused" } as const;
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const limit = Number(process.env.LISTING_RECONCILIATION_PUBLIC_SEARCH_LIMIT);
  if (!apiKey || !Number.isSafeInteger(limit) || limit < 1 || limit > 12) return { status: "source-unavailable" } as const;
  const runs = await prisma.listingInventoryRun.findMany({
    where: { workspaceId, status: "COMPLETED" }, orderBy: { period: "desc" }, take: 2, select: { snapshot: true, period: true },
  });
  const latest = runs[0]?.snapshot as unknown as Inventory | undefined;
  if (!latest || runs[0].period !== inventoryPeriod(now, cadence)) return { status: "waiting-for-inventory" } as const;
  const previous = runs[1]?.snapshot as unknown as Inventory | undefined;
  const changes = previous ? inventoryChanges(previous, latest) : null;
  const changed = new Set([...(changes?.newSites ?? []), ...(changes?.changedSites ?? [])]);
  const recent = await prisma.listingReconciliationAudit.findMany({
    where: { workspaceId, action: publicSearchAction, createdAt: { gte: new Date(now.getTime() - 90 * 86_400_000) } },
    orderBy: { createdAt: "asc" }, select: { metadata: true, createdAt: true },
  });
  const checked = completedPublicResearchChecks(recent, publicAuditVersion);
  const sites = choosePublicResearchSites(latest.sites, checked, changed, latest.capturedAt, limit);
  if (!sites.length) return { status: "caught-up" } as const;

  const slot = Math.floor(now.getTime() / (2 * 60 * 60_000));
  const id = createHash("sha256").update(JSON.stringify([workspaceId, publicSearchAction, slot])).digest("hex");
  const batch = await prisma.listingReconciliationAudit.createMany({
    data: { ...actor, id, workspaceId, action: "LISTING_PUBLIC_SEARCH_BATCH",
      summary: "Claimed a scheduled public research batch.", metadata: { slot, count: sites.length } },
    skipDuplicates: true,
  });
  if (!batch.count) return { status: "already-ran" } as const;

  const model = process.env.LISTING_RECONCILIATION_PUBLIC_SEARCH_MODEL?.trim() || "gpt-5-mini";
  const outcomes = await Promise.all(sites.map(async site => {
    const result = await searchPublicListingPages(site, apiKey, model).catch(() => null);
    await prisma.listingReconciliationAudit.create({
      data: { ...actor, workspaceId, action: publicSearchAction, summary: "Checked public listing status.",
        metadata: { property: listingPropertyKey(site), version: publicAuditVersion, status: result ? "completed" : "failed",
          leads: result?.leads ?? [], observations: result?.observations ?? [] } },
    });
    return Boolean(result);
  }));
  const failed = outcomes.filter(success => !success).length;
  return { status: failed ? "incomplete" : "completed", searched: sites.length, failed } as const;
}
