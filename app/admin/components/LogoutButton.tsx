"use client";
import { useState } from "react";

export default function LogoutButton() {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function logout() {
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch("/api/admin/auth/logout", {
        method: "POST",
        mode: "same-origin",
        credentials: "same-origin",
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok || (await response.json())?.success !== true) {
        throw new Error("Sign out not confirmed");
      }
      window.location.replace("/login");
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <span className="relative inline-flex">
      <button type="button" onClick={logout} disabled={busy} aria-label="Sign out" title="Sign out" className="admin-btn-icon">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4"><path d="M10 5H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4M14 8l4 4-4 4M9 12h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {failed && (
        <span role="alert" className="absolute right-0 top-full z-50 mt-2 w-52 rounded-lg border bg-[var(--studio-appearance-surface)] p-3 text-sm">
          Couldn’t confirm sign out. Select Sign out to retry.
        </span>
      )}
    </span>
  );
}
