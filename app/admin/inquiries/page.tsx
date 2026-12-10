import { notFound } from "next/navigation";
import { requireAdminSession } from "@/lib/auth/session";
import { verifiedInquiryScope } from "@/lib/owner-dashboard";
import { getInquiryEmailConfig } from "@/lib/inquiry-notifications";
import { prisma } from "@/lib/prisma";
import InquiryManager, { type AdminInquiry, type AdminUserOption } from "./InquiryManager";

export const dynamic = "force-dynamic";
export default async function InquiriesPage({searchParams}:{searchParams:Promise<{inquiry?:string}>}) {
  const {inquiry}=await searchParams;
  if(inquiry) {
    const session=await requireAdminSession();
    if(session.role!=="OWNER")notFound();
    if(typeof inquiry!=="string"||!/^[a-zA-Z0-9_-]{1,100}$/.test(inquiry))notFound();
    const match=await prisma.inquiry.findFirst({
      where:{id:inquiry,...verifiedInquiryScope(session.workspaceId)},select:{name:true,email:true,message:true,status:true,createdAt:true},
    });
    if(!match)notFound();
    return <article className="space-y-4"><a className="admin-btn-secondary" href="/admin#inquiry-records">Back to dashboard</a>
      <p>Inquiry · {match.status}</p><h1 className="text-3xl">{match.name}</h1>
      <p>{match.email}</p><p className="whitespace-pre-wrap">{match.message}</p>
    </article>;
  }
  const emailConfig = getInquiryEmailConfig();
  const [inquiries, users] = await Promise.all([prisma.inquiry.findMany({ orderBy: [{ status: "asc" }, { createdAt: "desc" }], include: { requestedServices: { include: { service: { select: { id: true, name: true } } } }, assignedTo: { select: { id: true, displayName: true } }, notes: { orderBy: { createdAt: "desc" }, include: { author: { select: { displayName: true } } }, take: 25 }, activities: { orderBy: { createdAt: "desc" }, include: { actor: { select: { displayName: true } } }, take: 25 } } }), prisma.adminUser.findMany({ where: { active: true }, orderBy: { displayName: "asc" }, select: { id: true, displayName: true, role: true } })]);
  const serialized: AdminInquiry[] = inquiries.map((item) => ({ ...item, desiredDate: item.desiredDate?.toISOString() ?? null, followUpAt: item.followUpAt?.toISOString() ?? null, createdAt: item.createdAt.toISOString(), updatedAt: item.updatedAt.toISOString(), lastActivityAt: item.lastActivityAt.toISOString(), notes: item.notes.map((note) => ({ ...note, createdAt: note.createdAt.toISOString() })), activities: item.activities.map((activity) => ({ ...activity, metadata: activity.metadata as Record<string, unknown> | null, createdAt: activity.createdAt.toISOString() })) }));
  return <div className="space-y-7"><section className="flex flex-col gap-5 border-b border-white/[0.08] pb-7 sm:flex-row sm:items-end sm:justify-between"><div><p className="eyebrow text-[var(--helios-orange)]">Sales pipeline</p><h1 className="mt-3 text-3xl font-light tracking-[-0.03em] text-white sm:text-4xl">Inquiries</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-white/40">Qualify incoming projects, assign ownership, schedule follow-up, and understand which campaigns generate business.</p></div><a href="/api/admin/inquiries/export" className="admin-btn-secondary">Export CSV</a></section><section role={emailConfig.notificationReady ? "status" : "alert"} className={`rounded-xl border px-5 py-4 text-sm ${emailConfig.notificationReady ? "border-white/10 bg-white/[0.02] text-white/50" : "border-amber-400/25 bg-amber-400/[0.06] text-amber-100/80"}`}><p className="font-medium">{emailConfig.notificationReady ? `Inquiry email alerts are configured for ${emailConfig.to}.` : "Inquiry email alerts need attention."}</p><p className="mt-1 text-xs leading-5">{emailConfig.notificationReady ? "New submissions record email provider acceptance or failures in their Activity. Provider acceptance does not confirm inbox delivery." : `${emailConfig.issues.join(" ")} Inquiries are still saved here. Update the deployment email settings to enable alerts.`}</p></section><InquiryManager key={inquiry||"all"} initialInquiryId={inquiry} initialInquiries={serialized} users={users as AdminUserOption[]} /></div>;
}
