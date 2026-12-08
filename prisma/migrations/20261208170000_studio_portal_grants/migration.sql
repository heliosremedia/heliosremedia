CREATE TYPE "PortalPermission" AS ENUM ('OPERATIONS');

CREATE TABLE "StudioPortalGrant" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "permission" "PortalPermission" NOT NULL,
    CONSTRAINT "StudioPortalGrant_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StudioPortalGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "AdminUser"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "StudioPortalGrant_userId_permission_key" ON "StudioPortalGrant"("userId", "permission");
