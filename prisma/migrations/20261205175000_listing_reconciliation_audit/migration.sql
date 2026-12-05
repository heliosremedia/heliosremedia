CREATE TABLE "ListingReconciliationAudit" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorEmail" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "metadata" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ListingReconciliationAudit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ListingReconciliationAudit_workspaceId_createdAt_idx" ON "ListingReconciliationAudit"("workspaceId", "createdAt");

ALTER TABLE "ListingReconciliationAudit" ADD CONSTRAINT "ListingReconciliationAudit_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
