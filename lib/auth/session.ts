import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
export { createSessionToken, SESSION_COOKIE, type AdminSession } from "./token";
import { SESSION_COOKIE, SESSION_LIFETIME_SECONDS, verifySessionToken } from "./token";
import { prisma } from "@/lib/prisma";

export async function getAdminSession() {
  return sessionFromCookie((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function sessionFromCookie(value: string | undefined) {
  const session = verifySessionToken(value);
  if (!session) return null;
  const user = await prisma.adminUser.findUnique({ where: { id: session.userId }, select: { active: true, state: true, sessionVersion: true, role: true, email: true, displayName: true, navigationFavorites: true, workspaceId: true } });
  if (!user?.active || user.state === "REMOVED" || user.sessionVersion !== session.sessionVersion) return null;
  const navigationFavorites = Array.isArray(user.navigationFavorites)
    ? user.navigationFavorites.filter(
        (value): value is string => typeof value === "string",
      )
    : [];
  return { ...session, role: user.role, email: user.email, displayName: user.displayName, navigationFavorites, workspaceId: user.workspaceId };
}
export async function requireAdminSession() { const session = await getAdminSession(); if (!session) redirect("/login"); return session; }
export const sessionCookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: SESSION_LIFETIME_SECONDS };
