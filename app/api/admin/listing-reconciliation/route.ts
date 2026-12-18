import { randomUUID } from "node:crypto";
import { approvePlan, automationRequested, changeFor, executeBatch, makePlan } from "@/lib/listing-reconciliation/batch";
import { fixtureReviews } from "@/lib/listing-reconciliation/fixture";
import { isListingState } from "@/lib/listing-reconciliation/review";
import { getReconciliationOwner, isReconciliationOrigin } from "@/lib/listing-reconciliation/server";
import { prisma } from "@/lib/prisma";

const json = (value: unknown, status = 200) => Response.json(value, {
  status, headers: { "Cache-Control": "private, no-store" },
});

export async function POST(request: Request) {
  const owner = await getReconciliationOwner();
  if (!owner?.workspaceId) return json({ error: "Owner access required." }, 403);
  if (!isReconciliationOrigin(request)) {
    return json({ error: "Use the reconciliation queue from this workspace." }, 403);
  }
  if (process.env.LISTING_RECONCILIATION_REHEARSAL !== "true") {
    return json({ error: "Rehearsals are paused." }, 503);
  }
  const input = await request.json().catch(() => null) as { action?: string; ids?: unknown; batchId?: unknown } | null;
  const actor = { actorId: owner.userId, actorEmail: owner.email, workspaceId: owner.workspaceId };
  if (input?.action === "dry-run") {
    const ids: unknown = input.ids;
    if (!Array.isArray(ids) || !ids.length || ids.length > 10 || new Set(ids).size !== ids.length) {
      return json({ error: "Select one to ten unique proposals." }, 400);
    }
    const changes = ids.map(id => {
      const row = fixtureReviews.find(item => item.site.siteId === id);
      return row ? changeFor(row, row.proposed === "Offline" || row.proposed === "Live") : null;
    });
    if (changes.some(change => !change)) return json({ error: "The batch contains an unavailable proposal." }, 409);
    const plan = makePlan(changes.flatMap(change => change ? [change] : []));
    const batchId = randomUUID();
    await prisma.listingReconciliationAudit.create({ data: {
      ...actor, id: batchId, action: "LISTING_BATCH_DRY_RUN", summary: "Prepared fixture dry run.",
      metadata: { ids, digest: plan.digest },
    } });
    return json({ batchId, changes: plan.changes });
  }
  if (input?.action !== "approve" || typeof input.batchId !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(input.batchId)) return json({ error: "Invalid rehearsal request." }, 400);
  const batchId = input.batchId;
  const dryRun = await prisma.listingReconciliationAudit.findFirst({ where: {
    id: batchId, ...actor, action: "LISTING_BATCH_DRY_RUN",
  } });
  if (!dryRun || Date.now() - dryRun.createdAt.getTime() > 15 * 60_000) {
    return json({ error: "The dry run is unavailable or expired." }, 409);
  }
  const saved = dryRun.metadata as { ids: number[]; digest: string };
  const plan = makePlan(fixtureReviews.flatMap(row => {
    if (!saved.ids.includes(row.site.siteId)) return [];
    const change = changeFor(row, row.proposed === "Offline" || row.proposed === "Live");
    return change ? [change] : [];
  }));
  if (plan.digest !== saved.digest) return json({ error: "The proposals changed. Run a new dry run." }, 409);
  const approval = approvePlan(plan, owner.userId, Date.now());
  // The unique approval record claims the batch even if execution stops after the first attempt.
  try {
    await prisma.listingReconciliationAudit.create({ data: {
      ...actor, id: `listing-approved-${batchId}`, action: "LISTING_BATCH_APPROVED",
      summary: `Approved fixture rehearsal for ${plan.changes.length} site(s).`, metadata: { batchId, ...approval },
    } });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") return json({ error: "This dry run has already been approved." }, 409);
    throw error;
  }
  const changes = new Map(plan.changes.map(change => [change.siteId, change.before]));
  const started = Date.now();
  const outcomes = await executeBatch({
    plan, approval, actorId: owner.userId,
    policy: () => ({
      stopped: process.env.LISTING_RECONCILIATION_REHEARSAL !== "true",
      feedAuthorized: true, sideEffectsTested: true, automation: automationRequested(), approvedRules: false,
    }),
    adapter: {
      mode: "fixture",
      supports: () => true,
      reserveWrite: () => new Promise(resolve => setTimeout(resolve, 250)),
      async read(siteId) {
        const status = changes.get(siteId);
        if (!isListingState(status ?? null) || !status) throw new Error("Fixture unavailable");
        return { status, version: status, checkedAt: Date.now() };
      },
      async review(siteId) {
        const row = fixtureReviews.find(item => item.site.siteId === siteId);
        if (!row) throw new Error("Fixture unavailable");
        return { ...row, checkedAt: new Date(started).toISOString() };
      },
      async write(change, expectedVersion) {
        if (changes.get(change.siteId) !== expectedVersion) throw new Error("Fixture changed");
        changes.set(change.siteId, change.after);
      },
    },
    appendAudit: async entry => {
      await prisma.listingReconciliationAudit.create({ data: {
        ...actor, action: entry.phase === "attempt" ? "LISTING_BATCH_ATTEMPT" : "LISTING_BATCH_RESULT",
        summary: `Fixture site ${entry.siteId} · ${entry.before ?? "Unknown"} → ${entry.observedAfter ?? entry.expectedAfter} · ${entry.phase}`,
        metadata: { batchId, ...entry },
      } });
    },
  });
  return json({ outcomes });
}
