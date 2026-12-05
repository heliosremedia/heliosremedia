import { notFound } from "next/navigation";
import Link from "next/link";
import { baseline } from "@/lib/listing-reconciliation/inventory";
import { getManualReview, getReconciliationOwner, getReconciliationQueue, manualCaptureStatus, recentRehearsals, reconciliationPath } from "@/lib/listing-reconciliation/server";
import ReviewQueue from "./ReviewQueue";
import styles from "./queue.module.css";

export default async function ListingReconciliationPage({ searchParams }: {
  searchParams: Promise<{ view?: string }>;
}) {
  const owner = await getReconciliationOwner();
  if (!owner?.workspaceId) notFound();
  const mode = (await searchParams).view === "fixtures" ? "fixtures" : "inventory";
  const rehearsalEnabled = process.env.LISTING_RECONCILIATION_REHEARSAL === "true";
  const [queue, log, captureStatus] = await Promise.all([
    getReconciliationQueue(owner.workspaceId, mode),
    mode === "fixtures" && rehearsalEnabled ? recentRehearsals(owner.workspaceId) : [],
    mode === "inventory" ? manualCaptureStatus(owner.workspaceId) : "idle" as const,
  ]);
  const { rows, capturedAt, changes } = queue;
  const manual = mode === "inventory" ? await getManualReview(owner.workspaceId, rows.map(row => row.site), capturedAt,
    queue.run?.manual ? queue.run.period : undefined) : undefined;
  return (
    <div className={styles.workspace}>
      <header className={styles.heading}>
        <div>
          <h1>Listing Reconciliation</h1>
          <p>Review status differences and copy site IDs to update manually in HDPhotoHub.</p>
        </div>
        <span className={styles.state}>Provider writes off</span>
      </header>
      <section className={styles.summary} aria-labelledby="baseline">
        <div>
          <h2 id="baseline">December 5, 2026 Hub baseline</h2>
          <p>Inventory counts from HDPhotoHub.</p>
        </div>
        <dl className={styles.metrics}>
          <div><dt>Inventoried</dt><dd>{baseline.total}</dd></div>
          {Object.entries(baseline.counts).map(([label, total]) => <div key={label}><dt>{label}</dt><dd>{total}</dd></div>)}
        </dl>
      </section>
      <nav className={styles.views} aria-label="Review queue data">
        <Link href={reconciliationPath} aria-current={mode === "inventory" ? "page" : undefined}>Hub inventory</Link>
        <Link href={`${reconciliationPath}?view=fixtures`} aria-current={mode === "fixtures" ? "page" : undefined}>Fixture rehearsal</Link>
      </nav>
      <div className={styles.note}>
        {mode === "inventory" ? <>
          <strong>{capturedAt ? `${rows.length} sites across seven Hub filters` : "Hub inventory unavailable"}</strong>
          <p>{capturedAt ? `Captured ${new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Denver" }).format(new Date(capturedAt))} MT. ` : ""}
            Public listing evidence is for owner review.</p>
          {changes && <p>{changes.newSites.length} new · {changes.changedSites.length} changed · {changes.missingSites.length} missing since the previous capture.</p>}
        </> : <>
          <strong>Fixture rehearsal</strong>
          <p>Run the review and approval workflow with regression cases and simulated Hub responses. Pending/Sold automation is off.</p>
          {changes && <p>{changes.newSites.length} new site · {changes.relisted.length} relist caught in the fixture comparison.</p>}
        </>}
      </div>
      <ReviewQueue key={mode} research={mode === "inventory"} rows={rows}
        manual={manual} captureStatus={captureStatus} manualRun={queue.run?.manual ?? false}
        publicSearchConnected={Boolean(process.env.OPENAI_API_KEY?.trim())}
        newSites={changes?.newSites ?? []} changedSites={changes?.changedSites ?? []} rehearsal={mode === "fixtures" && rehearsalEnabled} log={log} />
    </div>
  );
}
