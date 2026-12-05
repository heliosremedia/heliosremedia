import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { captureHdPhotoHubInventory } from "./hub-read";
import type { Inventory } from "./inventory";
import { inventoryCadence, inventoryPeriod, runInventoryAudit, type Cadence } from "./schedule";
import { listingReconciliationWorkspaceId } from "./workspace";

export function inventoryConnection(workspaceId: string) {
  const token = process.env.HDPH_V3_TOKEN?.trim();
  const brandId = Number(process.env.HDPH_SUMMARY_BRAND_ID);
  if (!token || workspaceId !== process.env.HDPH_SUMMARY_WORKSPACE_ID || !Number.isSafeInteger(brandId) || brandId < 1) return null;
  return { token, brandId };
}

export async function runScheduledInventory(now = new Date()) {
  const cadence = inventoryCadence();
  const workspaceId = listingReconciliationWorkspaceId();
  if (!cadence || !workspaceId) return { status: "paused" } as const;
  const connection = inventoryConnection(workspaceId);
  if (!connection) return { status: "source-unavailable" } as const;
  return captureInventoryPeriod(workspaceId, cadence, now,
    () => captureHdPhotoHubInventory(connection.token, connection.brandId, fetch, AbortSignal.timeout(240_000)));
}

export function captureInventoryPeriod(workspaceId: string, cadence: Cadence, now: Date, capture: () => Promise<Inventory>) {
  const period = inventoryPeriod(now, cadence);
  const identity = { workspaceId, period };
  return runInventoryAudit({
    period,
    async claim() {
      const lease = randomUUID();
      const startedAt = new Date();
      const expiresAt = new Date(startedAt.getTime() + 6 * 60_000);
      const data = { cadence, lease, startedAt, expiresAt, status: "RUNNING" };
      const created = await prisma.listingInventoryRun.createMany({
        data: { ...identity, ...data }, skipDuplicates: true,
      });
      if (created.count) return lease;
      const retried = await prisma.listingInventoryRun.updateMany({
        where: { ...identity, OR: [{ status: "FAILED" }, { status: "RUNNING", expiresAt: { lt: startedAt } }] },
        data: { ...data, finishedAt: null },
      });
      return retried.count ? lease : null;
    },
    capture,
    async finish(lease, inventory) {
      const saved = await prisma.listingInventoryRun.updateMany({
        where: { ...identity, lease, status: "RUNNING", expiresAt: { gt: new Date() } },
        data: { status: "COMPLETED", finishedAt: new Date(), snapshot: JSON.parse(JSON.stringify(inventory)) as Prisma.InputJsonValue },
      });
      return saved.count === 1;
    },
    async fail(lease) {
      await prisma.listingInventoryRun.updateMany({
        where: { ...identity, lease, status: "RUNNING" },
        data: { status: "FAILED", finishedAt: new Date() },
      });
    },
  });
}
