import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { captureHdPhotoHubInventory } from "./hub-read";
import type { Inventory } from "./inventory";
import { runInventoryAudit } from "./schedule";

export function inventoryConnection(workspaceId: string) {
  const token = process.env.HDPH_V3_TOKEN?.trim();
  const brandId = Number(process.env.HDPH_SUMMARY_BRAND_ID);
  if (!token || workspaceId !== process.env.HDPH_SUMMARY_WORKSPACE_ID || !Number.isSafeInteger(brandId) || brandId < 1) return null;
  return { token, brandId };
}

export function runManualInventory(workspaceId: string, now = new Date(), fetcher: typeof fetch = fetch) {
  const connection = inventoryConnection(workspaceId);
  if (!connection) return Promise.resolve({ status: "source-unavailable" } as const);
  return captureManualInventory(workspaceId, now.toISOString(),
    () => captureHdPhotoHubInventory(connection.token, connection.brandId, fetcher, AbortSignal.timeout(240_000)));
}

function captureManualInventory(workspaceId: string, period: string, capture: () => Promise<Inventory>) {
  const identity = { workspaceId, period };
  return runInventoryAudit({
    period,
    async claim() {
      const lease = randomUUID();
      const startedAt = new Date();
      const expiresAt = new Date(startedAt.getTime() + 6 * 60_000);
      const created = await prisma.$transaction(async transaction => {
        // Serialize only the claim. The Hub requests run after the lock is released.
        await transaction.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${"listing-manual:" + workspaceId}))::text`;
        const running = await transaction.listingInventoryRun.findFirst({
          where: { workspaceId, cadence: "manual", status: "RUNNING", expiresAt: { gt: startedAt } },
          select: { period: true },
        });
        if (running) return { count: 0 };
        return transaction.listingInventoryRun.createMany({
          data: { ...identity, cadence: "manual", lease, startedAt, expiresAt, status: "RUNNING" }, skipDuplicates: true,
        });
      });
      return created.count ? lease : null;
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
