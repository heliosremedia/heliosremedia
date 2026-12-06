import { notFound } from "next/navigation";
import { requireAdminSession } from "@/lib/auth/session";
import OwnerDashboardPreview from "../components/OwnerDashboardPreview";

export const dynamic="force-dynamic";

export default async function Page({searchParams}:{searchParams:Promise<{scenario?:string;record?:string}>}) {
  if(process.env.VERCEL_ENV!=="preview")notFound();
  const actor=await requireAdminSession();
  if(actor.role!=="OWNER")notFound();
  return <OwnerDashboardPreview query={await searchParams} preview="/admin/owner-dashboard-preview"/>;
}
