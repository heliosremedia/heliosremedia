CREATE TABLE "OperationsConsoleGrant" (
  "workspaceId" TEXT NOT NULL,
  "userId" TEXT NOT NULL REFERENCES "AdminUser"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "market" TEXT NOT NULL CHECK ("market" = 'CO'),
  "grantedBy" TEXT NOT NULL,
  "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("workspaceId", "userId")
);
CREATE INDEX "OperationsConsoleGrant_userId_idx" ON "OperationsConsoleGrant"("userId");
