"use client";

import { useEffect, useState } from "react";
import type { PortalMember } from "@/lib/managed-operations";
import { needsTeamRecord, type PortalPermission } from "@/lib/portal-permissions";
import styles from "./PortalList.module.css";

type Row = { label: string; permission: PortalPermission; eligible: PortalMember[] };
type Grant = { permission: PortalPermission; memberId: string | null };
type Draft = { permission: PortalPermission; previous: boolean; memberId: string | null; verified: boolean };

export default function PortalList({ userId, name, active, rows, initial, preferred, directoryAvailable }: {
  userId: string; name: string; active: boolean; rows: Row[]; initial: Grant[];
  preferred?: string; directoryAvailable: boolean;
}) {
  const [saved, setSaved] = useState(initial);
  const [changes, setChanges] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const dirty = changes.length > 0;

  useEffect(() => {
    if (!dirty) return;
    function unload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    function leave(event: Event) {
      if (event.type === "click" && !(event.target instanceof Element && event.target.closest("a[href]"))) return;
      if (busy || !window.confirm("Discard unsaved portal changes for " + name + "?")) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }
    function traverse(event: Event) {
      if ("navigationType" in event && event.navigationType === "traverse" && event.cancelable) leave(event);
    }
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    navigation?.addEventListener("navigate", traverse);
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", leave, true);
    document.addEventListener("submit", leave, true);
    return () => {
      navigation?.removeEventListener("navigate", traverse);
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", leave, true);
      document.removeEventListener("submit", leave, true);
    };
  }, [dirty, name, busy]);

  function edit(next: Draft[]) {
    setError("");
    setNotice("");
    setChanges(next);
  }

  async function save() {
    setBusy(true);
    setError("");
    const confirmed: string[] = [];
    for (const change of changes) {
      const { permission, previous, memberId, verified } = change;
      const label = rows.find(row => row.permission === permission)?.label ?? permission;
      const body = new URLSearchParams({
        action: previous ? "revoke-studio" : "grant-studio",
        studioId: userId, returnToAccount: "yes", permission,
      });
      if (memberId && verified && !previous) {
        body.set("member", memberId);
        body.set("verified", "yes");
      }
      try {
        const response = await fetch("/api/portal-access/operations", { method: "POST", body, cache: "no-store" });
        const target = new URL(response.url);
        if (!response.ok || !response.redirected || target.origin !== location.origin ||
            target.pathname !== "/admin/users/" + userId || target.searchParams.get("studioOperations") !== "updated") {
          throw new Error("Unconfirmed");
        }
        setSaved(current => previous ? current.filter(g => g.permission !== permission)
          : [...current, { permission, memberId }]);
        setChanges(current => current.filter(c => c.permission !== permission));
        confirmed.push(label);
      } catch {
        setError("Could not confirm " + label + ". Remaining edits are unsaved. Review and retry.");
        break;
      }
    }
    if (confirmed.length) setNotice("Saved " + confirmed.join(", ") + ".");
    setBusy(false);
  }

  return <div className={styles.panel}>
    <ul aria-label="Portal permissions">
      {rows.map(row => {
        const { permission, label } = row;
        const grant = saved.find(g => g.permission === permission);
        const draft = changes.find(c => c.permission === permission);
        const checked = draft ? !grant : !!grant;
        const needsRecord = needsTeamRecord(row.permission);
        const member = row.eligible.find(m => m.id === grant?.memberId);
        const blocked = !active ? "Inactive account" : needsRecord && !row.eligible.length
          ? directoryAvailable ? "No eligible team record" : "Directory unavailable" : "";
        const status = draft ? (busy ? "Saving…" : "Unsaved · currently " + (grant ? "on" : "off"))
          : grant ? member ? member.name + " · " + member.email : grant.memberId ? "Assigned record unavailable" : "On"
          : blocked || "Off";
        const update = (patch: Partial<Draft>) => edit(changes.map(c => c === draft ? { ...c, ...patch } : c));
        return <li key={permission}>
          <div>{label}<small id={permission}>{status}</small></div>
          <button type="button" role="switch" aria-label={label} aria-checked={checked} aria-describedby={permission}
            disabled={busy || (!grant && !!blocked)} onClick={() => edit(draft ? changes.filter(c => c !== draft) :
              [...changes, { permission: row.permission, previous: !!grant, verified: false,
                memberId: row.eligible.find(m => m.id === preferred)?.id ?? null }])}/>
          {draft && checked && needsRecord && <div className={styles.verify}>
            <label>Team record for {label}
              <select value={draft.memberId ?? ""} disabled={busy}
                onChange={e => update({ memberId: e.target.value, verified: false })}>
                <option value="" disabled>Choose the exact team record</option>
                {row.eligible.map(m => <option key={m.id} value={m.id}>{m.name} · {m.email}</option>)}
              </select>
            </label>
            <label><input type="checkbox" disabled={busy || !draft.memberId} checked={draft.verified}
              onChange={e => update({ verified: e.target.checked })}/> I verified this record belongs to {name}.</label>
          </div>}
        </li>;
      })}
    </ul>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {dirty && <div className={styles.controls}>
      <button type="button" className="admin-btn-primary" disabled={busy || changes.some(c =>
        !c.previous && needsTeamRecord(c.permission) && !c.verified)} onClick={save}>{busy ? "Saving…" : "Save changes"}</button>
      <button type="button" className="admin-btn-secondary" disabled={busy} onClick={() => edit([])}>Discard</button>
    </div>}
  </div>;
}
