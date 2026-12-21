import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdminSession } from "@/lib/auth/session";
import { ownerSchedule } from "@/lib/owner-dashboard";
import { recentVisitDays } from "@/lib/owner-commitments";
import { daysFrom, mountainTime } from "@/lib/owner-dashboard-core";
import { businessDate, VisitRows } from "../../components/OwnerOperatingDashboard";
import styles from "../../components/owner-operating-dashboard.module.css";

export const dynamic="force-dynamic";

export default async function ShootAppointment({params,searchParams}:{
  params:Promise<{orderId:string}>;searchParams:Promise<{date?:string}>;
}) {
  const session=await requireAdminSession();
  if(session.role!=="OWNER")notFound();
  const [{orderId},{date}]=await Promise.all([params,searchParams]);
  const {day}=mountainTime(new Date());
  if(!/^[1-9]\d{0,15}$/.test(orderId)||typeof date!=="string"||!/^\d{4}-\d\d-\d\d$/.test(date)||date<daysFrom(day,-recentVisitDays)||date>daysFrom(day,6))notFound();
  const result=await ownerSchedule(session.workspaceId,date,date);
  const visits=(result.value||[]).filter(visit=>visit.id.startsWith(orderId+":"));
  if(result.state==="ready"&&!visits.length)notFound();
  return <div className={styles.root}>
    <header className={styles.header}><div><p className={styles.label}>Team Shoots · {businessDate(date)}</p><h1>{visits[0]?.property||"Shoot appointment"}</h1></div>
      <Link href="/admin" className="admin-btn-secondary">Back to dashboard</Link></header>
    <section className={styles.panel}>
      <h2>Appointment #{orderId}</h2>
      {result.state!=="ready"&&<p className={styles.callout}>{result.note}</p>}
      <VisitRows visits={visits} staff={{}}/>
    </section>
  </div>;
}
