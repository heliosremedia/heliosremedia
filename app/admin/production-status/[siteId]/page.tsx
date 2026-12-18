import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdminSession } from "@/lib/auth/session";
import { readStudioPayActor } from "@/lib/studio-team-pay-actor";
import { ownerProduction } from "@/lib/owner-dashboard";
import styles from "../../components/owner-operating-dashboard.module.css";

export const dynamic="force-dynamic";

export default async function ProductionStatus({params}:{params:Promise<{siteId:string}>}) {
  const session=await requireAdminSession();
  if(session.role!=="OWNER")notFound();
  const {siteId}=await params;
  if(!/^[1-9]\d{0,15}$/.test(siteId))notFound();
  const source=await ownerProduction(await readStudioPayActor());
  const item=source.value?.find(row=>row.id===`production:${siteId}`);
  return <div className={styles.root}>
    <header className={styles.header}><div><p className={styles.label}>Production · Shoot #{siteId}</p><h1>{item?.title||"Production status"}</h1></div>
      <Link href="/admin" className="admin-btn-secondary">Back to dashboard</Link></header>
    <section className={styles.panel}>
      <p className={styles.callout}>{item?.detail||(source.value?"This shoot has no current verified issue in the review list.":source.note)}</p>
      <Link href="/admin/production-console/" className="admin-btn-secondary">Open Uploader</Link>
    </section>
  </div>;
}
