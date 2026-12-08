ALTER TYPE "PortalPermission" ADD VALUE 'UPLOADER';
ALTER TYPE "PortalPermission" ADD VALUE 'TEAM_PORTAL';
ALTER TYPE "PortalPermission" ADD VALUE 'MY_PAY';
ALTER TABLE "StudioPortalGrant" ADD COLUMN "memberId" TEXT;
CREATE UNIQUE INDEX "StudioPortalGrant_permission_memberId_key" ON "StudioPortalGrant"("permission", "memberId");
