-- Keep accounts and foreign-key history. This additive migration does not remove any data.
ALTER TYPE "WorkspaceUserState" ADD VALUE IF NOT EXISTS 'REMOVED';
ALTER TABLE "AdminUser" ADD COLUMN "accessRemovedAt" TIMESTAMP(3);
CREATE INDEX "AdminUser_workspaceId_state_idx" ON "AdminUser"("workspaceId", "state");
-- Cast to text so the new enum can be added and the constraint installed in one transaction.
ALTER TABLE "AdminUser" ADD CONSTRAINT "AdminUser_removed_access_guard"
  CHECK ("state"::text <> 'REMOVED' OR (
    "active" = false AND "role"::text <> 'OWNER'
    AND "passwordHash" IS NULL AND "accessRemovedAt" IS NOT NULL
  ));
ALTER TABLE "AdminUser" ADD CONSTRAINT "AdminUser_restored_requires_password"
  CHECK ("accessRemovedAt" IS NULL OR "active" = false OR "passwordHash" IS NOT NULL);

-- Prevent a previous Studio build or an unrelated account mutation from treating a
-- removed row as an ordinary deactivation/reactivation. The reviewed restore
-- transaction alone sets this account-specific, transaction-local marker.
CREATE FUNCTION enforce_workspace_account_removal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."accessRemovedAt" IS NOT NULL AND NEW."accessRemovedAt" IS NULL THEN
    RAISE EXCEPTION 'Workspace account removal history must be retained'
      USING ERRCODE = '23514';
  END IF;
  IF OLD."state"::text = 'REMOVED' AND NEW."state"::text <> 'REMOVED' AND (
    current_setting('helios.workspace_account_restore', true) IS DISTINCT FROM OLD."id"
    OR NEW."state"::text <> 'DEACTIVATED' OR NEW."active" OR NEW."passwordHash" IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Removed workspace accounts must be restored as inactive'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER enforce_workspace_account_removal
  BEFORE UPDATE ON "AdminUser" FOR EACH ROW EXECUTE FUNCTION enforce_workspace_account_removal();
