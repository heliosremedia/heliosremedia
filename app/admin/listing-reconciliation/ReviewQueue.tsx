"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Change, LogEntry } from "@/lib/listing-reconciliation/batch";
import { dispositions, type Disposition, type Review } from "@/lib/listing-reconciliation/review";
import styles from "./queue.module.css";
import PublicReview from "./PublicReview";
import type { Site } from "@/lib/listing-reconciliation/inventory";

const pageSize = 25;
type DryRun = { batchId: string; changes: Change[] };
type Audit = { id: string; summary: string; actorEmail: string | null; createdAt: string };
const formatTime = (date: string) => new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/Denver",
}).format(new Date(date));

export default function ReviewQueue({ rows, rehearsal, log, research, newSites, changedSites }: {
  rows: Review[]; rehearsal: boolean; log: Audit[]; research: boolean; newSites: number[]; changedSites: number[];
}) {
  const router = useRouter();
  const [researchSite, setResearchSite] = useState<Site | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Disposition | "All">("All");
  const [changesOnly, setChangesOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const [dryRun, setDryRun] = useState<DryRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const keyword = search.trim().toLowerCase();
  const changes = new Set([...newSites, ...changedSites]);
  const filtered = rows.filter(row => (!changesOnly || changes.has(row.site.siteId)) && (status === "All" || row.disposition === status) &&
    (!keyword || `${row.site.address} ${row.site.siteId} ${row.site.zip ?? ""} ${row.observed?.listingId ?? ""}`.toLowerCase().includes(keyword)));
  const visible = filtered.slice(page * pageSize, (page + 1) * pageSize);
  const counts = new Map(dispositions.map(group => [group, rows.filter(row => row.disposition === group).length]));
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
      <div className={styles.filters} aria-label="Review outcome">
        {(["All", ...dispositions] as const).map(group => <button type="button" key={group}
          aria-pressed={status === group} onClick={() => { setStatus(group); setPage(0); }}>
          {group} <span>{group === "All" ? rows.length : counts.get(group)}</span>
        </button>)}
        {research && changes.size > 0 && <button type="button" aria-pressed={changesOnly}
          onClick={() => { setChangesOnly(!changesOnly); setPage(0); }}>New or changed <span>{changes.size}</span></button>}
      </div>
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
          <tbody>{visible.map(row => <tr key={row.site.siteId}>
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
            </th>
            <td>{row.site.status ?? "Conflicting"}</td>
            <td>{row.observed?.status ?? "—"}</td>
            <td>{row.observed ? <>{row.observed.source}<small>{row.observed.eventDate ?? "Date unverified"}{row.observed.listingId && ` · ${row.observed.listingId}`}</small></> : "—"}</td>
            <td>{row.latestListingCheck}{row.checkedAt && <small>{formatTime(row.checkedAt)} MT</small>}</td>
            <td>{row.proposed ? `${row.site.status} → ${row.proposed}` : "—"}</td>
            <td><span className={styles.outcome} data-kind={row.disposition}>{row.disposition}</span><small>{row.reason}</small></td>
          </tr>)}</tbody>
        </table>
        {!visible.length && <p className={styles.empty}>{rows.length ? "No sites match this view." : "No inventory snapshot is loaded."}</p>}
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
