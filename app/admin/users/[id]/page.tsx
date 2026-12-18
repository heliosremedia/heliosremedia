import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdminSession } from "@/lib/auth/session";
import { identityId, managedOperationsConfig, studioOnlyOperationsEnabled, studioPhotographer, studioPortalMembers } from "@/lib/managed-operations";
import { centralizedPortalAccessEnabled, portalPermissions, type PortalPermission } from "@/lib/portal-permissions";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const portalDescriptions = {
  OPERATIONS: "Access to Operations in Production Standards.",
  UPLOADER: "Access to the Upload Portal under the verified team record.",
  TEAM_PORTAL: "Access to the Team Portal under the verified team record.",
  MY_PAY: "Access to the teammate’s own pay records.",
} satisfies Record<PortalPermission, string>;

export default async function AccountPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ studioOperations?: string; photographer?: string }>;
}) {
  const session = await requireAdminSession();
  if (session.role !== "OWNER" || managedOperationsConfig()?.workspace !== session.workspaceId || !studioOnlyOperationsEnabled()) notFound();

  const { id } = await params;
  if (!identityId.test(id)) notFound();

  const account = await prisma.adminUser.findFirst({
    where: { id, workspaceId: session.workspaceId },
    select: { id: true, displayName: true, email: true, role: true, active: true, state: true },
  });
  if (!account) notFound();

  const central = centralizedPortalAccessEnabled();
  const active = account.active && account.state === "ACTIVE";
  const [grants, members, photographer, query] = await Promise.all([
    prisma.studioPortalGrant.findMany({
      where: { user: { workspaceId: session.workspaceId }, ...(central ? {} : { permission: "OPERATIONS" }) },
      select: { userId: true, permission: true, memberId: true },
    }),
    central ? studioPortalMembers(session, account.id) : null,
    central ? studioPhotographer(session, account.id) : null,
    searchParams,
  ]);
  const assignedRecord = grants.some(grant => grant.userId === account.id && grant.memberId);
  const existingEmail = members?.some(member => member.email.toLowerCase() === account.email.toLowerCase());
  const record = photographer?.record;
  const assignedMemberIds = new Set(grants.filter(grant => grant.userId === account.id && grant.memberId).map(grant => grant.memberId));
  const enrolled = members?.some(member => member.canUseTeamPortal &&
    (member.id === record?.id || assignedMemberIds.has(member.id)));
  const permissions: PortalPermission[] = central ? ["OPERATIONS", "UPLOADER", "TEAM_PORTAL", "MY_PAY"] : ["OPERATIONS"];

  return <div className="space-y-7">
    <section className="border-b border-white/10 pb-7">
      <Link href="/admin/users" className="admin-btn-secondary">Back to Accounts &amp; Users</Link>
      <h1 className="mt-5 break-words text-3xl font-light sm:text-4xl">{account.displayName}</h1>
      <p className="mt-2 break-words text-sm text-white/65">{account.email}</p>
      <p className="mt-2 text-sm text-white/65">Studio role · {account.role}{!active && ` · ${account.state === "REMOVED" ? "Removed" : "Inactive"}`}</p>
    </section>

    <section className="space-y-4" aria-labelledby="account-portals">
      <div>
        <h2 id="account-portals" className="text-2xl font-light">Portal access</h2>
        <p className="mt-1 text-sm text-white/65">This teammate signs in with their Studio credentials. Portal access and the Studio role are managed separately.</p>
      </div>
      {!active && <p className="text-sm text-white/65">Activate this account to grant new permissions. You can still revoke existing grants.</p>}
      {query.studioOperations === "updated" && <p role="status">Portal access updated.</p>}
      {query.studioOperations === "error" && <p role="alert">The portal access change could not be confirmed. Review the current account and team record, then try again.</p>}
      {central && (active || record) && <section className="admin-form-scope space-y-3 rounded-xl border border-white/10 p-5" aria-labelledby="account-photographer">
        <h3 id="account-photographer" className="text-xl font-semibold">Uploader team record</h3>
        {query.photographer === "created" && <p role="status">Photographer record created. Choose which portals to grant below.</p>}
        {query.photographer === "existing" && <p role="status">A photographer record already exists for this Studio account.</p>}
        {query.photographer === "conflict" && <p role="alert">This email already has a team record or could not be used. Review the existing records before granting access.</p>}
        {query.photographer === "assigned" && <p role="status">This account already has a verified team record assigned to a portal.</p>}
        {query.photographer === "error" && <p role="alert">Studio could not confirm creation. Reload to check for the record before trying again.</p>}
        {record ? <p className="break-words text-sm text-white/65">
          {record.name} · {record.email} · {record.eligible ? "Photographer" : "Unavailable for new grants"}
        </p> : assignedRecord || existingEmail ? <p className="text-sm text-white/65">Use the existing team record in the portal controls below after verifying it belongs to this teammate.</p>
          : photographer && members ? <form method="post" action="/api/portal-access/operations" className="space-y-3">
            <input type="hidden" name="studioId" value={account.id}/>
            <p className="text-sm text-white/65">Create a photographer record using this account’s name and email. Portal grants are managed below.</p>
            <label className="flex items-start gap-2 text-sm">
              <input name="verified" type="checkbox" value="yes" required className="mt-1"/>
              <span>I checked the directory for an existing record for {account.displayName}.</span>
            </label>
            <button name="action" value="create-photographer" className="admin-btn-primary">Create photographer record</button>
          </form> : <p className="text-sm text-white/65">Team record creation is currently unavailable.</p>}
      </section>}
      {central && active && !enrolled && <aside aria-label="HDPhotoHub staff setup" className="space-y-1 rounded-xl border border-white/10 p-5">
        <h3 className="font-medium">HDPhotoHub staff record required for Team Portal and My Pay</h3>
        <p className="text-sm text-white/65">First confirm the photographer has an HDPhotoHub staff record. That exact staff record must be linked to their Uploader team record before you can grant Team Portal or My Pay.</p>
      </aside>}
      <div className="grid gap-4 lg:grid-cols-2">
        {permissions.map(permission => {
          const label = portalPermissions[permission];
          const grant = grants.find(item => item.userId === account.id && item.permission === permission);
          const needsMember = permission !== "OPERATIONS";
          const member = grant?.memberId ? members?.find(item => item.id === grant.memberId) : undefined;
          const eligible = needsMember && !grant && active ? members?.filter(item =>
            (permission === "UPLOADER" || item.canUseTeamPortal) &&
            !grants.some(other => other.permission === permission && other.memberId === item.id)
          ) : undefined;
          const configuredRecord = eligible?.find(item => item.id === record?.id);
          const canGrant = active && (!needsMember || !!eligible?.length);

          return <section key={permission} aria-labelledby={`portal-${permission}`} className="admin-form-scope min-w-0 space-y-3 rounded-xl border border-white/10 p-5">
            <div>
              <h3 id={`portal-${permission}`} className="text-xl font-semibold">{label}</h3>
              <p className="mt-1 text-sm text-white/65">{portalDescriptions[permission]}</p>
            </div>
            <p className="text-sm font-medium">{grant ? "Granted" : "Not granted"}</p>
            {grant?.memberId && <p className="break-words text-sm text-white/65">
              {member ? `Team record · ${member.name} · ${member.email}` : "Assigned team record unavailable in the directory."}
            </p>}
            {!grant && needsMember && active && !canGrant && <p className="text-sm text-white/65">
              {members === null ? "The Uploader directory could not be verified." : "No eligible team records are available for this portal."}
            </p>}
            {(grant || canGrant) && <form method="post" action="/api/portal-access/operations" className="space-y-3">
              <input type="hidden" name="studioId" value={account.id}/>
              <input type="hidden" name="permission" value={permission}/>
              <input type="hidden" name="returnToAccount" value="yes"/>
              {eligible && eligible.length > 0 && <>
                <label className="grid min-w-0 gap-2 text-sm">Verified team record
                  <select className="input w-full" name="member" required defaultValue={configuredRecord?.id ?? ""}>
                    <option value="" disabled>Choose the exact team record</option>
                    {eligible.map(item => <option key={item.id} value={item.id}>{item.name} · {item.email}</option>)}
                  </select>
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input name="verified" type="checkbox" value="yes" required className="mt-1"/>
                  <span>I verified this team record belongs to {account.displayName}.</span>
                </label>
              </>}
              {grant
                ? <button name="action" value="revoke-studio" className="admin-btn-secondary">Revoke {label}</button>
                : <button name="action" value="grant-studio" className="admin-btn-primary">Grant {label}</button>}
            </form>}
          </section>;
        })}
      </div>
    </section>
  </div>;
}
