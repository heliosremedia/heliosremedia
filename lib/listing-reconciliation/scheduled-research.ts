import "server-only";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { inventoryChanges, type Inventory } from "./inventory";
import { choosePublicResearchSites, completedPublicResearchChecks, failedPublicChecks, isSearchableLiveSite, listingPropertyKey, publicAuditVersion, publicSearchAction, publicSearchAttempts, searchPublicListingPages } from "./public-search";
import { listingReconciliationWorkspaceId } from "./workspace";

const actor = { actorId: "system:listing-public-search", actorEmail: "system@helios.invalid" };

export async function runScheduledResearch(now = new Date()) {
  const workspaceId = listingReconciliationWorkspaceId();
  if (!workspaceId) return { status: "paused" } as const;
  // An inventory created by an owner click is the only input to the worker.
  const runs = await prisma.listingInventoryRun.findMany({
    where: { workspaceId, status: "COMPLETED" }, orderBy: { period: "desc" }, take: 2,
    select: { snapshot: true, period: true, cadence: true },
  });
  const run = runs[0];
  if (!run || run.cadence !== "manual") return { status: "waiting-for-inventory" } as const;
  const latest = run.snapshot as unknown as Inventory;
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const limit = Number(process.env.LISTING_RECONCILIATION_PUBLIC_SEARCH_LIMIT);
  if (!apiKey) return { status: "source-unavailable" } as const;
  const previous = runs[1]?.snapshot as unknown as Inventory | undefined;
  const changes = previous && previous.capturedAt < latest.capturedAt ? inventoryChanges(previous, latest) : null;
  const changed = new Set([...(changes?.newSites ?? []), ...(changes?.changedSites ?? [])]);
  const recent = await prisma.listingReconciliationAudit.findMany({
    where: { workspaceId, action: publicSearchAction, metadata: { path: ["period"], equals: run.period } },
    orderBy: { createdAt: "asc" }, select: { metadata: true, createdAt: true },
  });
  const checked = completedPublicResearchChecks(recent, publicAuditVersion);
  const attempts = failedPublicChecks(recent);
  const eligible = latest.sites.filter(site => isSearchableLiveSite(site) && (attempts.get(listingPropertyKey(site)) ?? 0) < publicSearchAttempts);
  const sites = choosePublicResearchSites(eligible, checked, changed, latest.capturedAt,
    Number.isSafeInteger(limit) && limit > 0 && limit <= 12 ? limit : 12);
  if (!sites.length) return { status: "caught-up" } as const;

  const slot = Math.floor(now.getTime() / (5 * 60_000));
  const id = createHash("sha256").update(JSON.stringify([workspaceId, publicSearchAction, run.period, slot])).digest("hex");
  const batch = await prisma.$transaction(async transaction => {
    await transaction.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${"listing-research:" + workspaceId}))::text`;
    const active = await transaction.listingReconciliationAudit.findFirst({
      where: { workspaceId, action: "LISTING_PUBLIC_SEARCH_BATCH", createdAt: { gt: new Date(now.getTime() - 90_000) } },
      select: { id: true },
    });
    if (active) return { count: 0 };
    return transaction.listingReconciliationAudit.createMany({
      data: { ...actor, id, workspaceId, action: "LISTING_PUBLIC_SEARCH_BATCH",
        summary: "Claimed a public research batch for an owner-started run.", metadata: { slot, period: run.period, count: sites.length } },
      skipDuplicates: true,
    });
  });
  if (!batch.count) return { status: "already-ran" } as const;

  const model = process.env.LISTING_RECONCILIATION_PUBLIC_SEARCH_MODEL?.trim() || "gpt-5-mini";
  const outcomes = await Promise.all(sites.map(async site => {
    const result = await searchPublicListingPages(site, apiKey, model).catch(() => null);
    await prisma.listingReconciliationAudit.create({
      data: { ...actor, workspaceId, action: publicSearchAction, summary: "Checked public listing status.",
        metadata: { property: listingPropertyKey(site), period: run.period, version: publicAuditVersion, status: result ? "completed" : "failed",
          leads: result?.leads ?? [], observations: result?.observations ?? [] } },
    });
    return Boolean(result);
  }));
  const failed = outcomes.filter(success => !success).length;
  return { status: failed ? "incomplete" : "completed", searched: sites.length, failed } as const;
}
