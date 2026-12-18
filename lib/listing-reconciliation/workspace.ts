const heliosWorkspaceId = "helios-default-workspace";

type WorkspaceEnvironment = {
  VERCEL_ENV?: string;
  LISTING_RECONCILIATION_WORKSPACE_ID?: string;
};

export function listingReconciliationWorkspaceId(env: WorkspaceEnvironment = {
  VERCEL_ENV: process.env.VERCEL_ENV,
  LISTING_RECONCILIATION_WORKSPACE_ID: process.env.LISTING_RECONCILIATION_WORKSPACE_ID,
}) {
  if (env.VERCEL_ENV === "production") return heliosWorkspaceId;
  return env.LISTING_RECONCILIATION_WORKSPACE_ID?.trim() || null;
}

export function canOpenListingReconciliation(
  session: { role: string; workspaceId: string | null },
  env?: WorkspaceEnvironment,
) {
  const workspaceId = listingReconciliationWorkspaceId(env);
  return workspaceId !== null && session.role === "OWNER" && session.workspaceId === workspaceId;
}
