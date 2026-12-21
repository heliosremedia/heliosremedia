import type { Metadata } from "next";

import { editorialLabConfig, ownerLabConfig } from "@/lib/editorial-lab";

import AdminShell from "./components/AdminShell";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/auth/session";
import { getSiteSettings } from "@/lib/site-settings";
import { canOpenListingReconciliation } from "@/lib/listing-reconciliation/workspace";
import { designatedPayrollRole } from "@/lib/studio-team-pay-recipients";

export const metadata: Metadata = {
  title: "Helios Admin",
  description: "Portfolio management for Helios Real Estate Media.",
};

export default async function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await requireAdminSession();
  const settings = await getSiteSettings();
  const workspaceId = process.env.TEAM_PAY_WORKSPACE_ID;
  const canOpenProductionStandards = Boolean(workspaceId && session.workspaceId === workspaceId &&
    designatedPayrollRole(session.userId, session.role, process.env.TEAM_PAY_OWNER_USER_ID, process.env.TEAM_PAY_ADMIN_USER_IDS));
  const staffConsole = session.role !== "OWNER" && process.env.OPS_STAFF_READ === "1" &&
    process.env.OPS_SAMPLE_ENABLED === "1" && !!process.env.OPS_STAFF_VERIFIED_CO_BRAND &&
    process.env.OPS_STAFF_VERIFIED_CO_BRAND === process.env.HDPH_SUMMARY_BRAND_ID &&
    !!session.workspaceId && session.workspaceId === process.env.OPS_SAMPLE_WORKSPACE_ID &&
    session.workspaceId === process.env.HDPH_SUMMARY_WORKSPACE_ID &&
    await prisma.adminUser.findFirst({
      where:{id:session.userId,workspaceId:session.workspaceId,active:true,state:"ACTIVE",
        sessionVersion:session.sessionVersion,role:{not:"OWNER"},
        consoleGrants:{some:{workspaceId:session.workspaceId,userId:session.userId,market:"CO"}}},
      select:{id:true}
    });
  const canOpenOperationConsole = Boolean(staffConsole) || Boolean(
    session.role === "OWNER" && process.env.OPS_SAMPLE_ENABLED === "1" &&
    session.userId && session.userId === process.env.OPS_SAMPLE_OWNER_ID &&
    session.workspaceId && session.workspaceId === process.env.OPS_SAMPLE_WORKSPACE_ID &&
    await prisma.adminUser.findFirst({
      where: { id: session.userId, workspaceId: session.workspaceId, active: true,
        state: "ACTIVE", role: "OWNER", sessionVersion: session.sessionVersion },
      select: { id: true },
    })
  );
  const editorialLab = editorialLabConfig(process.env);
  return (
    <AdminShell
      session={session}
      businessName={settings.businessName || "Your business"}
      initialNavigationFavorites={session.navigationFavorites}
      canOpenProductionStandards={canOpenProductionStandards}
      canOpenEditorialLab={(process.env.HELIOS_EDITORIAL_OWNER_LISTED === "1" && !!ownerLabConfig(session, process.env)) || (session.role === "OWNER" && session.workspaceId === editorialLab?.workspace)}
      canOpenOperationConsole={canOpenOperationConsole}
      canOpenListingReconciliation={canOpenListingReconciliation(session)}
    >
      {children}
    </AdminShell>
  );
}
