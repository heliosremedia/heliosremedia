CREATE TABLE "ListingInventoryRun" (
    "workspaceId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "cadence" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "lease" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),
    "snapshot" JSONB,

    CONSTRAINT "ListingInventoryRun_pkey" PRIMARY KEY ("workspaceId", "period"),
    CONSTRAINT "ListingInventoryRun_status_check" CHECK ("status" IN ('RUNNING', 'FAILED', 'COMPLETED')),
    CONSTRAINT "ListingInventoryRun_snapshot_check" CHECK (("snapshot" IS NOT NULL) = ("status" = 'COMPLETED'))
);

CREATE INDEX "ListingInventoryRun_workspaceId_status_period_idx" ON "ListingInventoryRun"("workspaceId", "status", "period");

ALTER TABLE "ListingInventoryRun" ADD CONSTRAINT "ListingInventoryRun_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
