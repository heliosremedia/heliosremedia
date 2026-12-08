import OperationsAccess, { StudioOperationsAccess, WorkspacePortalAccess } from "./OperationsAccess";
import { managedOperationsAccounts, managedOperationsConfig, studioOnlyOperationsEnabled, studioPortalMembers } from "@/lib/managed-operations";
import { centralizedPortalAccessEnabled } from "@/lib/portal-permissions";
import Link from "next/link";
import { canManagePhotoVaContacts } from "@/lib/studio-photo-va-settings";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/auth/session";
import UserManager from "./UserManager";
import ProfileManager from "./ProfileManager";

export const dynamic = "force-dynamic";

export default async function UsersPage({searchParams}:{searchParams:Promise<{operations?:string;studioOperations?:string}>}) {
  const session = await requireAdminSession();
  const canManageWorkspace = session.role === "OWNER" || session.role === "ADMIN";
  const operationsEnabled=session.role==="OWNER"&&managedOperationsConfig()?.workspace===session.workspaceId;
  const studioOnly=operationsEnabled&&studioOnlyOperationsEnabled();
  const central=studioOnly&&centralizedPortalAccessEnabled();
  const [users, invitations, profile, removedAccounts, operations, grants, members, query] = await Promise.all([
    prisma.adminUser.findMany({
      where: { workspaceId: session.workspaceId, state: { not: "REMOVED" } },
      orderBy: [{ active: "desc" }, { displayName: "asc" }],
      select: { id: true, email: true, displayName: true, title: true, firstName: true, lastName: true, phone: true, disciplines: true, role: true, active: true, state: true, lastLoginAt: true, createdAt: true },
    }),
    prisma.adminInvitation.findMany({
      where: { workspaceId: session.workspaceId, acceptedAt: null, revokedAt: null },
      orderBy: { createdAt: "desc" },
      select: { id: true, email: true, displayName: true, title: true, role: true, expiresAt: true, createdAt: true },
    }),
    prisma.adminUser.findUniqueOrThrow({
      where: { id: session.userId },
      select: { firstName: true, lastName: true, displayName: true, title: true, email: true, phone: true, notificationPreferences: true },
    }),
    session.role === "OWNER" ? prisma.adminUser.findMany({
      where: { workspaceId: session.workspaceId, state: "REMOVED" },
      orderBy: [{ accessRemovedAt: "desc" }, { id: "asc" }],
      select: { id: true, email: true, displayName: true, accessRemovedAt: true },
    }) : Promise.resolve([]),
    operationsEnabled?managedOperationsAccounts(session):null,
    studioOnly?prisma.studioPortalGrant.findMany({
      where:{...(central?{}:{permission:"OPERATIONS"}),user:{workspaceId:session.workspaceId}},
      orderBy:[{permission:"asc"},{userId:"asc"}],
      select:{userId:true,permission:true,memberId:true,user:{select:{displayName:true,email:true}}},
    }):[],
    central?studioPortalMembers(session):null,
    searchParams,
  ]);
  const studioNames=Object.fromEntries(users.filter(user=>user.active).map(user=>[user.id,user.displayName]));
  return <div className="space-y-7">
    <section className="border-b border-white/[0.08] pb-7">
      <p className="eyebrow text-[var(--helios-orange)]">Access control</p>
      <h1 className="mt-3 text-3xl font-light tracking-[-0.03em] text-white sm:text-4xl">Accounts & users</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-white/65">Manage your profile, invite teammates, assign the minimum access they need, and deactivate or remove account access while preserving the audit trail.</p>
      {canManagePhotoVaContacts(session, process.env.PHOTO_VA_WORKSPACE_ID) &&
        <Link href="/admin/photo-va-contacts" className="admin-btn-secondary mt-5 inline-flex">Photo VA contacts</Link>}
    </section>
    {studioOnly&&<StudioOperationsAccess
      users={users.filter(user=>user.active&&user.state==="ACTIVE")}
      grants={grants.filter(grant=>grant.permission==="OPERATIONS")} result={query.studioOperations}/>}
    {central&&<WorkspacePortalAccess users={users.filter(user=>user.active&&user.state==="ACTIVE")}
      grants={grants} members={members}/>}
    {operationsEnabled&&<OperationsAccess accounts={operations} studioNames={studioNames} result={query.operations}/>}
    <ProfileManager initialProfile={profile}/>
    {canManageWorkspace&&<UserManager initialUsers={users.map(item => ({ ...item, lastLoginAt: item.lastLoginAt?.toISOString() || null, createdAt: item.createdAt.toISOString() }))} invitations={invitations.map(item => ({ ...item, expiresAt: item.expiresAt.toISOString(), createdAt: item.createdAt.toISOString() }))} initialRemovedAccounts={removedAccounts.map(item => ({ ...item, accessRemovedAt: item.accessRemovedAt?.toISOString() ?? null }))} currentUserId={session.userId} currentRole={session.role}/>}
  </div>;
}
