import "server-only";

import type { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/prisma";

type Actor = { userId: string; workspaceId: string; email: string; sessionVersion: number };
type Input = { userId: string; confirmation: string; action: "remove" | "restore" };

export class WorkspaceAccountError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

/** Lock principals in ID order so access, credential and invitation changes see a current state. */
export async function lockAccountPrincipals(tx: Prisma.TransactionClient, workspaceId: string, ids: [string] | [string, string]) {
  const unique = [...new Set(ids)];
  if (unique.length === 1) {
    await tx.$queryRaw`SELECT "id" FROM "AdminUser" WHERE "workspaceId" = ${workspaceId} AND "id" = ${unique[0]} FOR UPDATE`;
  } else {
    await tx.$queryRaw`SELECT "id" FROM "AdminUser" WHERE "workspaceId" = ${workspaceId} AND "id" IN (${unique[0]}, ${unique[1]}) ORDER BY "id" FOR UPDATE`;
  }
}

export async function requireCurrentWorkspaceActor(tx: Prisma.TransactionClient, actor: Actor, ownerOnly = false) {
  const current = await tx.adminUser.findFirst({ where: { id: actor.userId, workspaceId: actor.workspaceId,
    active: true, state: { not: "REMOVED" }, sessionVersion: actor.sessionVersion }, select: { role: true } });
  if (!current || (ownerOnly ? current.role !== "OWNER" : !["OWNER", "ADMIN"].includes(current.role))) {
    throw new WorkspaceAccountError(403, ownerOnly ? "Only a workspace owner can do this." : "Owner or administrator access is required.");
  }
  return current;
}

export async function mutateWorkspaceAccount(actor: Actor, input: Input) {
  return prisma.$transaction(async tx => {
    await lockAccountPrincipals(tx, actor.workspaceId, [actor.userId, input.userId]);
    await requireCurrentWorkspaceActor(tx, actor, true);
    const target = await tx.adminUser.findFirst({ where: { id: input.userId, workspaceId: actor.workspaceId },
      select: { id: true, email: true, displayName: true, role: true, active: true, state: true, accessRemovedAt: true } });
    if (!target) throw new WorkspaceAccountError(404, "Workspace account not found.");
    if (target.id === actor.userId || target.role === "OWNER") throw new WorkspaceAccountError(409, "Your account and workspace owners cannot be removed.");
    if (input.confirmation !== target.email) throw new WorkspaceAccountError(400, "Confirm the exact account email before continuing.");

    if (input.action === "remove" && target.state === "REMOVED") return { user: target, removed: true };
    if (input.action === "restore" && target.state !== "REMOVED") throw new WorkspaceAccountError(409, "This account is not removed.");

    const at = new Date();
    const removed = input.action === "remove";
    if (!removed) await tx.$queryRaw`SELECT set_config('helios.workspace_account_restore', ${target.id}, true)`;
    const changed = await tx.adminUser.update({ where: { id: target.id }, data: { active: false,
      state: removed ? "REMOVED" : "DEACTIVATED", ...(removed ? { accessRemovedAt: at } : {}),
      passwordHash: null, lockedUntil: null, failedLoginCount: 0, sessionVersion: { increment: 1 } },
      select: { id: true, email: true, displayName: true, title: true, role: true, active: true, state: true,
        accessRemovedAt: true, lastLoginAt: true, createdAt: true } });

    // Never leave an outstanding link for this identity or a link issued by removed authority.
    const invitations = removed ? await tx.adminInvitation.updateMany({ where: {
      workspaceId: actor.workspaceId, acceptedAt: null, revokedAt: null, OR: [{ email: target.email }, { createdById: target.id }],
    }, data: { revokedAt: at } }) : { count: 0 };

    // Mandatory audit in the same transaction: failure rolls back the access change.
    await tx.auditEvent.create({ data: { actorId: actor.userId, actorEmail: actor.email,
      action: removed ? "WORKSPACE_ACCOUNT_REMOVED" : "WORKSPACE_ACCOUNT_RESTORED_INACTIVE",
      entityType: "AdminUser", entityId: target.id,
      summary: removed ? `Removed access for ${target.email}; retained workspace history.` :
        `Restored ${target.email} to the workspace list without granting access.`,
      metadata: { workspaceId: actor.workspaceId, previousRole: target.role, previousState: target.state,
        revokedInvitations: invitations.count } } });
    return { user: changed, removed };
  });
}
