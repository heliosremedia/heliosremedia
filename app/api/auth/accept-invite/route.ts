import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashInvitationToken } from "@/lib/auth/invitations";
import { hashPassword } from "@/lib/auth/password";
import { lockAccountPrincipals } from "@/lib/workspace-account-removal";
import { recordAuditEvent } from "@/lib/audit";

export async function POST(request: Request) {
  const body = await request.json() as Record<string, unknown>;
  const token = typeof body.token === "string" ? body.token : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (password.length < 12 || !/[a-z]/i.test(password) || !/\d/.test(password)) return NextResponse.json({ success: false, error: "Use at least 12 characters with a letter and number." }, { status: 400 });
  const invitation = await prisma.adminInvitation.findUnique({ where: { tokenHash: hashInvitationToken(token) } });
  if (!invitation || invitation.acceptedAt || invitation.revokedAt || invitation.expiresAt <= new Date()) return NextResponse.json({ success: false, error: "This invitation is invalid or expired." }, { status: 400 });
  const passwordHash = await hashPassword(password);
  let user;
  try {
    user = await prisma.$transaction(async (tx) => {
      await lockAccountPrincipals(tx, invitation.workspaceId, [invitation.createdById]);
      const issuer = await tx.adminUser.findFirst({ where: { id: invitation.createdById, workspaceId: invitation.workspaceId, state: { not: "REMOVED" } }, select: { id: true } });
      if (!issuer) return null;
      const acceptedAt = new Date();
      const consumed = await tx.adminInvitation.updateMany({ where: { id: invitation.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: acceptedAt } }, data: { acceptedAt } });
      if (!consumed.count) return null;
      return tx.adminUser.create({ data: { email: invitation.email, displayName: invitation.displayName, title: invitation.title, firstName: invitation.firstName, lastName: invitation.lastName, phone: invitation.phone, disciplines: invitation.disciplines, role: invitation.role, passwordHash, workspaceId: invitation.workspaceId } });
    });
  } catch (error) {
    if (!(error instanceof Error) || !("code" in error) || error.code !== "P2002") throw error;
  }
  if (!user) return NextResponse.json({ success: false, error: "This invitation is invalid or expired." }, { status: 400 });
  await recordAuditEvent({ actorId: user.id, actorEmail: user.email, action: "USER_INVITATION_ACCEPTED", entityType: "AdminUser", entityId: user.id, summary: `${user.email} activated an admin account.` });
  return NextResponse.json({ success: true });
}
