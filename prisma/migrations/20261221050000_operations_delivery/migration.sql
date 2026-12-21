CREATE TABLE "OperationsDelivery" (
  "workspaceId" TEXT NOT NULL,
  "market" TEXT NOT NULL CHECK ("market"='CO'),
  "brandId" INTEGER NOT NULL,
  "orderId" INTEGER NOT NULL,
  "siteId" INTEGER NOT NULL,
  "clientId" INTEGER NOT NULL,
  "shootDay" TEXT NOT NULL,
  "promised" TEXT[] NOT NULL,
  "released" TEXT[] NOT NULL,
  "issues" TEXT[] NOT NULL CHECK ("issues" <@ "promised"),
  "releasedAt" TIMESTAMP(3),
  "confirmedAt" TIMESTAMP(3),
  "confirmedBy" TEXT,
  "dueAt" TIMESTAMP(3),
  "outcome" TEXT,
  "completedAt" TIMESTAMP(3),
  "updatedBy" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY ("workspaceId","market","brandId","orderId"),
  CHECK (cardinality("promised") > 0 AND "released" <@ "promised"),
  CHECK (("releasedAt" IS NULL AND "confirmedAt" IS NULL AND "confirmedBy" IS NULL AND "dueAt" IS NULL AND "completedAt" IS NULL AND "outcome" IS NULL)
    OR ("releasedAt" IS NOT NULL AND "confirmedAt" IS NOT NULL AND "confirmedBy" IS NOT NULL AND "dueAt" IS NOT NULL
        AND "releasedAt" <= "confirmedAt" AND "promised" <@ "released"))
);
CREATE INDEX "OperationsDelivery_queue_idx"
ON "OperationsDelivery"("workspaceId","market","brandId","completedAt","dueAt");
