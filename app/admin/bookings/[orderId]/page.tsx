import Link from "next/link";
import {notFound} from "next/navigation";
import {requireAdminSession} from "@/lib/auth/session";
import {ownerBookings} from "@/lib/owner-dashboard";

export const dynamic="force-dynamic";

export default async function Booking({params}:{params:Promise<{orderId:string}>}){
  const session=await requireAdminSession();
  if(session.role!=="OWNER")notFound();
  const {orderId}=await params;
  if(!/^[1-9]\d{0,15}$/.test(orderId))notFound();
  const bookings=await ownerBookings(session.workspaceId,new Date());
  const booking=bookings.value?.find(row=>String(row.id)===orderId);
  if(!booking && bookings.state==="ready")notFound();
  return <section className="space-y-4">
    <p>This week’s bookings</p><h1>{booking?.property||"Booking unavailable"}</h1>
    <p>{booking?`Order placed ${booking.day} · Mountain Time`:bookings.note}</p>
    <Link href="/admin">Back to dashboard</Link>
  </section>;
}
