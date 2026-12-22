import { prisma } from "@/lib/prisma";
import type { requireAdminSession } from "@/lib/auth/session";

export async function staffConsoleAccess(session: Awaited<ReturnType<typeof requireAdminSession>>) {
  return session.role !== "OWNER" && process.env.OPS_STAFF_READ === "1" &&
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
}
