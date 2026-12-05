"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Change, LogEntry } from "@/lib/listing-reconciliation/batch";
import { dispositions, type Disposition, type Review } from "@/lib/listing-reconciliation/review";
import styles from "./queue.module.css";
import PublicReview from "./PublicReview";
import type { Site } from "@/lib/listing-reconciliation/inventory";
import type { ManualFinding } from "@/lib/listing-reconciliation/public-evidence";

const pageSize = 25;
type DryRun = { batchId: string; changes: Change[] };
type Audit = { id: string; summary: string; actorEmail: string | null; createdAt: string };
const formatTime = (date: string) => new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/Denver",
}).format(new Date(date));

export default function ReviewQueue({ rows, rehearsal, log, research, newSites, changedSites, manual, captureStatus, manualRun, publicSearchConnected }: {
  rows: Review[]; rehearsal: boolean; log: Audit[]; research: boolean; newSites: number[]; changedSites: number[];
  manual?: { findings: Record<number, ManualFinding>; checked: number; unavailable: number; total: number };
  captureStatus: "idle" | "running" | "failed";
  manualRun: boolean;
  publicSearchConnected: boolean;
}) {
  const router = useRouter();
  const [researchSite, setResearchSite] = useState<Site | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Disposition | "All" | "Status differences" | "Needs more evidence">(() => {
    if (!manual) return "All";
    const findings = Object.values(manual.findings);
    return findings.length && !findings.some(finding => finding.ready) ? "Needs more evidence" : "Status differences";
  });
  const [startingAudit, setStartingAudit] = useState(false);
  const [auditMessage, setAuditMessage] = useState("");
  const [clipboard, setClipboard] = useState<{ siteId: number; copied: boolean } | null>(null);
  const [changesOnly, setChangesOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const [dryRun, setDryRun] = useState<DryRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const pendingResearch = Boolean(manual && manualRun && publicSearchConnected && manual.checked + manual.unavailable < manual.total);
  useEffect(() => {
    if (!startingAudit && captureStatus !== "running" && !pendingResearch) return;
    const timer = window.setInterval(() => router.refresh(), 20_000);
    return () => window.clearInterval(timer);
  }, [startingAudit, captureStatus, pendingResearch, router]);

  async function startAudit() {
    setStartingAudit(true);
    setAuditMessage("Reading HDPhotoHub inventory…");
    try {
      const response = await fetch("/api/admin/listing-reconciliation/run", { method: "POST" });
      const result = await response.json();
      setAuditMessage(response.ok ? result.message : result.error ?? "The audit could not start.");
    } catch {
      setAuditMessage("Studio could not confirm the request. Check the audit progress before retrying.");
    } finally {
      setStartingAudit(false);
      router.refresh();
    }
  }
  const keyword = search.trim().toLowerCase();
  const changes = new Set([...newSites, ...changedSites]);
  const findings = manual?.findings ?? {};
  const candidates = Object.values(findings);
  const readyCount = candidates.filter(finding => finding.ready).length;
  const filtered = rows.filter(row => {
    const finding = findings[row.site.siteId];
    const match = status === "All" || (status === "Status differences" && finding?.ready) ||
      (status === "Needs more evidence" && finding && !finding.ready) || row.disposition === status;
    return match && (!changesOnly || changes.has(row.site.siteId)) &&
      (!keyword || `${row.site.address} ${row.site.siteId} ${row.site.zip ?? ""} ${finding?.event.listingId ?? row.observed?.listingId ?? ""}`.toLowerCase().includes(keyword));
  });
  const visible = filtered.slice(page * pageSize, (page + 1) * pageSize);
  const counts = new Map(dispositions.map(group => [group, rows.filter(row => row.disposition === group).length]));
  async function copySiteId(siteId: number) {
    try {
      await navigator.clipboard.writeText(String(siteId));
      setClipboard({ siteId, copied: true });
    } catch {
      setClipboard({ siteId, copied: false });
    }
  }
  const pick = (id: number) => {
    if (!selected.includes(id) && selected.length === 10) {
      setMessage("Select up to ten proposals.");
      return;
    }
    setDryRun(null);
    setMessage("");
    setSelected(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  };

  async function submit(action: "dry-run" | "approve") {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/listing-reconciliation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "dry-run" ? { action, ids: selected } : { action, batchId: dryRun?.batchId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The rehearsal request failed.");
      if (action === "dry-run") {
        setDryRun(result);
      } else {
        const outcomes = result.outcomes as LogEntry[];
        const verified = outcomes.filter(entry => entry.phase === "verified").length;
        setMessage(outcomes.every(entry => entry.phase === "verified")
          ? `Rehearsal complete. ${verified} fixture change(s) verified.`
          : `Rehearsal halted after ${verified} verified change(s). Review the audit log.`);
        setDryRun(null);
        setSelected([]);
        router.refresh();
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The rehearsal request failed.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <section className={styles.queue} aria-labelledby="review-heading">
      <div className={styles.toolbar}>
        <h2 id="review-heading">Review queue</h2>
        <label>
          <span className="sr-only">Search by address or site ID</span>
          <input type="search" placeholder="Address, site ID or MLS ID" value={search} onChange={event => {
            setSearch(event.target.value); setPage(0);
          }} />
        </label>
      </div>
      {manual && <div className={styles.dryRun}>
        <div className={styles.batch}>
          <button type="button" className={styles.primary} disabled={startingAudit || captureStatus === "running" || pendingResearch}
            onClick={() => void startAudit()}>Run reconciliation</button>
          <span role="status">{auditMessage || (captureStatus === "running" ? "Reading HDPhotoHub inventory…" :
            captureStatus === "failed" ? "The last inventory check could not finish." :
              pendingResearch ? "Public listing research in progress." : null)}</span>
        </div>
        <p>{manual.checked} of {manual.total} Live sites searched for this inventory.
          {manual.unavailable > 0 && ` ${manual.unavailable} unavailable.`}
          {manualRun && !publicSearchConnected && " Public listing research needs an OpenAI connection."}</p>
      </div>}
      <div className={styles.filters} aria-label="Review outcome">
        {manual && <>
          <button type="button" aria-pressed={status === "Status differences"} onClick={() => { setStatus("Status differences"); setPage(0); }}>
            Status differences <span>{readyCount}</span>
          </button>
          <button type="button" aria-pressed={status === "Needs more evidence"} onClick={() => { setStatus("Needs more evidence"); setPage(0); }}>
            Needs more evidence <span>{candidates.length - readyCount}</span>
          </button>
        </>}
        {(manual ? ["All"] as const : ["All", ...dispositions] as const).map(group => <button type="button" key={group}
          aria-pressed={status === group} onClick={() => { setStatus(group); setPage(0); }}>
          {group === "All" && manual ? "All Hub sites" : group} <span>{group === "All" ? rows.length : counts.get(group)}</span>
        </button>)}
        {research && changes.size > 0 && <button type="button" aria-pressed={changesOnly}
          onClick={() => { setChangesOnly(!changesOnly); setPage(0); }}>New or changed <span>{changes.size}</span></button>}
      </div>
      <span className="sr-only" role="status">{clipboard?.copied ? `Copied Hub site ID ${clipboard.siteId}` : ""}</span>
      {rehearsal && <div className={styles.batch}>
        <span>{selected.length} selected</span>
        <button type="button" className={styles.primary} disabled={!selected.length || busy} onClick={() => void submit("dry-run")}>Run dry run</button>
        {message && <span role="status">{message}</span>}
      </div>}
      {dryRun && <section className={styles.dryRun} aria-label="Dry run result">
        <h3>Dry run ready</h3>
        <ul>{dryRun.changes.map(change => <li key={change.siteId}>{change.address} · {change.before} → {change.after}
          {change.changesPublicLinks && " · Review visibility and links"}</li>)}</ul>
        <div className={styles.batch}>
          <button type="button" className={styles.primary} disabled={busy} onClick={() => void submit("approve")}>Approve fixture batch</button>
          <button type="button" disabled={busy} onClick={() => setDryRun(null)}>Cancel</button>
        </div>
      </section>}
      {researchSite && <PublicReview key={researchSite.siteId} site={researchSite} onClose={() => setResearchSite(null)} />}
      <div className={styles.tableRegion} tabIndex={0} role="region" aria-label="Listing evidence table">
        <table>
          <thead><tr>
            {rehearsal && <th scope="col"><span className="sr-only">Select proposal</span></th>}
            {["Property", "Hub status", "Observed status", "Source and event date", "Latest-listing check", "Proposed change", "Outcome and reason"].map(label => <th scope="col" key={label}>{label}</th>)}
          </tr></thead>
          <tbody>{visible.map(row => {
            const finding = findings[row.site.siteId];
            return <tr key={row.site.siteId}>
            {rehearsal && <td>{row.proposed && <input type="checkbox" checked={selected.includes(row.site.siteId)} disabled={busy}
              aria-label={`Select ${row.site.address}`} onChange={() => pick(row.site.siteId)} />}</td>}
            <th scope="row">
              <details>
                <summary>{row.site.address || "Address unavailable"}</summary>
                <ul>
                  {row.site.observations.map((item, index) => <li key={index}>
                    Hub filter {item.filter} · {item.displayStatus}{item.bought ? ` · Delivered ${item.bought}` : ""}
                  </li>)}
                  {row.evidence.map((event, index) => <li key={index}>
                    {event.source} · {event.status} · {event.eventDate ?? "Date unverified"} · {event.reference}
                  </li>)}
                </ul>
              </details>
              {research && <button type="button" onClick={() => setResearchSite(row.site)} aria-label={`Research ${row.site.address}`}>Research</button>}
              {changes.has(row.site.siteId) && <small>{newSites.includes(row.site.siteId) ? "New Hub site" : "Hub record changed"}</small>}
              <small>Hub #{row.site.siteId}{row.site.zip && ` · ${row.site.zip}`}</small>
              <button type="button" onClick={() => void copySiteId(row.site.siteId)} aria-label={`Copy site ID ${row.site.siteId}`}>
                {clipboard?.siteId === row.site.siteId && clipboard.copied ? "Copied" : "Copy site ID"}
              </button>
              {clipboard?.siteId === row.site.siteId && !clipboard.copied && <small role="alert">Select and copy {row.site.siteId} from the text above.</small>}
            </th>
            <td>{row.site.status ?? "Conflicting"}</td>
            <td>{finding?.event.status ?? row.observed?.status ?? "—"}</td>
            <td>{finding ? <>
              {finding.sources.map(source => <small key={source.source}><a href={source.url} target="_blank" rel="noopener noreferrer">{source.source}</a></small>)}
              <small>{finding.event.eventDate}{finding.event.listingId && ` · ${finding.event.listingId}`}</small>
            </> : row.observed ? <>{row.observed.source}<small>{row.observed.eventDate ?? "Date unverified"}{row.observed.listingId && ` · ${row.observed.listingId}`}</small></> : "—"}</td>
            <td>{finding ? (finding.ready ? "Owner to confirm current listing" : "Review listing history") : row.latestListingCheck}
              {row.checkedAt && <small>{formatTime(row.checkedAt)} MT</small>}</td>
            <td>{finding?.ready ? `Manual: ${row.site.status} → ${finding.target}` : row.proposed ? `${row.site.status} → ${row.proposed}` : "—"}</td>
            <td><span className={styles.outcome} data-kind={finding ? "Conflict" : row.disposition}>
              {finding ? (finding.ready ? "Owner review" : "Hold") : row.disposition}</span><small>{finding?.reason ?? row.reason}</small></td>
          </tr>;
          })}</tbody>
        </table>
        {!visible.length && <p className={styles.empty}>{!rows.length ? "No inventory snapshot is loaded." :
          status === "Status differences" && !keyword && !changesOnly ?
            (manual?.checked ? "No multi-site status differences found so far." : "Waiting for public listing evidence for this inventory.") :
            "No sites match this view."}</p>}
      </div>
      {filtered.length > pageSize && <div className={styles.pagination}>
        <span>{page * pageSize + 1}–{Math.min((page + 1) * pageSize, filtered.length)} of {filtered.length}</span>
        <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
        <button type="button" disabled={(page + 1) * pageSize >= filtered.length} onClick={() => setPage(page + 1)}>Next</button>
      </div>}
    </section>
    {rehearsal && <section className={styles.summary} aria-labelledby="rehearsal-log">
      <h2 id="rehearsal-log">Rehearsal audit log</h2>
      {log.length ? <ul className={styles.log}>{log.map(event => <li key={event.id}>
        {event.summary}<small>{formatTime(event.createdAt)} MT · {event.actorEmail ?? "Owner"}</small>
      </li>)}</ul> : <p>Approved rehearsals and before/after results appear here.</p>}
    </section>}
  </>;
}
