"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Site } from "@/lib/listing-reconciliation/inventory";
import { publicStatuses, type PublicObservation } from "@/lib/listing-reconciliation/public-evidence";
import { publicListingDomains, type SearchLead } from "@/lib/listing-reconciliation/public-search";
import styles from "./queue.module.css";

type Finding = PublicObservation & { id: string; checkedAt: string };
const endpoint = "/api/admin/listing-reconciliation/public-evidence";
const sourceLabels = ["Redfin", "Coldwell Banker", "Realtor.com"];

export default function PublicReview({ site, onClose }: { site: Site; onClose: () => void }) {
  const router = useRouter();
  const [review, setReview] = useState<{
    summary: string; observations: Finding[];
    search: { checkedAt: string; status: string; leads: SearchLead[] } | null;
  }>();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const search = `${site.address} ${site.zip ?? ""}`.trim();

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`${endpoint}?siteId=${site.siteId}`, { signal: controller.signal }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setReview(data);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Unable to load saved observations.");
    });
    return () => controller.abort();
  }, [site.siteId, refresh]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const { exactProperty, ...fields } = Object.fromEntries(new FormData(form));
    setSaving(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...fields, exactProperty: exactProperty === "on", siteId: site.siteId, address: site.address, zip: site.zip }),
      });
      if (!response.ok) throw new Error((await response.json()).error);
      form.reset();
      setRefresh(value => value + 1);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save observation.");
    } finally {
      setSaving(false);
    }
  }

  return <section className={styles.dryRun} aria-label="Public listing review">
    <div className={styles.toolbar}>
      <h3>{site.address || `Hub #${site.siteId}`}</h3>
      <button type="button" onClick={onClose}>Close review</button>
    </div>
    <p>Check the exact address, unit and ZIP, then look for a newer listing. Record the original source when a page credits a feed. A removed page alone is insufficient to recommend Offline.</p>
    <div className={styles.researchLinks}>{publicListingDomains.map((domain, index) => <a key={domain}
      href={`https://www.google.com/search?q=${encodeURIComponent(`site:${domain} "${search}"`)}`}
      target="_blank" rel="noopener noreferrer">{sourceLabels[index]}</a>)}</div>
    {review?.search && <div>
      <h4>Scheduled search · {review.search.checkedAt.slice(0, 10)}</h4>
      {review.search.leads.length ? <ul>{review.search.leads.map(lead => <li key={lead.url}>
        <a href={lead.url} target="_blank" rel="noopener noreferrer">{lead.title || lead.source}</a> · {lead.source}
      </li>)}</ul> : <p>{review.search.status === "failed" ? "Public search was unavailable." : "No source links were found."}</p>}
    </div>}
    <p role="status">{review?.summary ?? "Loading public observations…"}</p>
    {review?.observations.length ? <ul>{review.observations.map(row => <li key={row.id}>
      <a href={row.url} target="_blank" rel="noopener noreferrer">{row.source}</a> · {row.status} · {row.eventDate ?? "Event date unknown"}
      {row.listingId && ` · Listing ${row.listingId}`}{row.origin && ` · Reported origin ${row.origin}`}
      <small>Checked {row.checkedAt.slice(0, 10)}</small>
    </li>)}</ul> : null}
    <form onSubmit={save} className={styles.researchForm}>
      <label>Listing page URL<input name="url" type="url" maxLength={2048} placeholder="https://" required /></label>
      <label>Observed status<select name="status" required><option value="">Select status</option>
        {publicStatuses.map(status => <option key={status}>{status}</option>)}</select></label>
      <label>Event date<input type="date" name="eventDate" /></label>
      <label>Listing ID<input name="listingId" maxLength={80} /></label>
      <label>Original source, if known<input name="origin" maxLength={120} /></label>
      <label className={styles.researchMatch}><input name="exactProperty" type="checkbox" required /> I checked the exact property</label>
      <div><button type="submit" disabled={saving}>Save observation</button></div>
    </form>
    {error && <p role="alert">{error}</p>}
  </section>;
}
