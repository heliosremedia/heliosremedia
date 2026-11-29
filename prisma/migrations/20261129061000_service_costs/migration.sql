CREATE TABLE "StudioServiceCosts" (
  "workspaceId" TEXT NOT NULL PRIMARY KEY,
  "document" JSONB NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version" > 0),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "updatedById" TEXT NOT NULL,
  CONSTRAINT "StudioServiceCosts_workspaceId_fkey" FOREIGN KEY ("workspaceId")
    REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
