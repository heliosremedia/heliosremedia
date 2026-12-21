CREATE TABLE "OperationsContact" (
 "id" TEXT PRIMARY KEY, "workspaceId" TEXT NOT NULL, "market" TEXT NOT NULL,
 "brandId" INTEGER NOT NULL, "orderId" INTEGER NOT NULL, "siteId" INTEGER NOT NULL,
 "clientId" INTEGER NOT NULL, "search" TEXT NOT NULL, "bookedAt" TIMESTAMP(3),
 "shoots" JSONB NOT NULL, "verifiedAt" TIMESTAMP(3) NOT NULL,
 "outcome" TEXT, "recordedAt" TIMESTAMP(3), "nextAt" TIMESTAMP(3), "recordedBy" TEXT,
 "revision" INTEGER NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX "OperationsContact_workspaceId_market_brandId_orderId_key" ON "OperationsContact" ("workspaceId","market","brandId","orderId");
CREATE INDEX "OperationsContact_workspaceId_market_brandId_clientId_idx" ON "OperationsContact" ("workspaceId","market","brandId","clientId");
