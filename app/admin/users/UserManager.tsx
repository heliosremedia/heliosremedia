"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AdminRole } from "@/app/generated/prisma/client";
import { getAccountIdentity } from "@/lib/workspace-account-policy";
import styles from "./UserManager.module.css";
import AccountActions, { type AccountMenuOption } from "./AccountActions";

type User = { id: string; email: string; displayName: string; title: string | null; role: AdminRole; active: boolean; lastLoginAt: string | null; createdAt: string };
type RemovedAccount = { id: string; email: string; displayName: string; accessRemovedAt: string | null };
type AccessAction = { action: "remove" | "restore"; user: Pick<User, "id" | "displayName" | "email"> };
type Invitation = { id: string; email: string; displayName: string; title: string | null; role: AdminRole; expiresAt: string; createdAt: string };
const roles: AdminRole[] = ["OWNER", "ADMIN", "EDITOR", "VIEWER"];

export default function UserManager({ initialUsers, initialRemovedAccounts = [], invitations, currentUserId, currentRole, showPortalAccess }: { initialUsers: User[]; initialRemovedAccounts?: RemovedAccount[]; invitations: Invitation[]; currentUserId: string; currentRole: AdminRole; showPortalAccess?: boolean }) {
  const router = useRouter();
  const [users, setUsers] = useState(initialUsers);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [removedAccounts, setRemovedAccounts] = useState(initialRemovedAccounts);
  const [accessAction, setAccessAction] = useState<AccessAction | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [accessError, setAccessError] = useState<string | null>(null);
  const accessDialog = useRef<HTMLDialogElement>(null);
  const accountListHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const dialog = accessDialog.current;
    if (accessAction && dialog && !dialog.open) dialog.showModal();
  }, [accessAction]);
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AdminRole>("EDITOR");
  const [busy, setBusy] = useState(false);
  const [roleNotice, setRoleNotice] = useState<{ id: string; text: string; error?: boolean; saving?: boolean } | null>(null);
  useEffect(() => {
    if (roleNotice && !roleNotice.saving && document.activeElement === document.body) {
      document.getElementById(`permission-role-${roleNotice.id}`)?.focus({ preventScroll: true });
    }
  }, [roleNotice]);

  const [message, setMessage] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [inviteMessage, setInviteMessage] = useState<string | null>(null);
  const inviteDialog = useRef<HTMLDialogElement>(null);
  const inviteButton = useRef<HTMLButtonElement>(null);
  function openInvite() {
    setInviteMessage(null); setInviteUrl(null);
    if (inviteDialog.current && !inviteDialog.current.open) inviteDialog.current.showModal();
  }
  function finishInvite() {
    setInviteUrl(null); setInviteMessage(null);
    inviteButton.current?.focus();
  }
  async function copyInvite() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setInviteMessage("Invitation link copied.");
    } catch {
      setInviteMessage("Copy wasn’t available. Select and copy the invitation link above.");
    }
  }
  const [resetUser, setResetUser] = useState<User | null>(null);
  const [password, setPassword] = useState("");
  const resetDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (resetUser && resetDialog.current && !resetDialog.current.open) resetDialog.current.showModal(); }, [resetUser]);
  function closeResetDialog() {
    resetDialog.current?.close(); setResetUser(null); setPassword("");
  }

  async function invite(event: React.FormEvent) {
    event.preventDefault(); if (busy || inviteUrl) return;
    setBusy(true); setInviteMessage(null); setMessage(null);
    try {
      const response = await fetch("/api/admin/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ displayName: name, title, email, role }) });
      const data = await response.json();
      if (!response.ok || !data.success || typeof data.invitationUrl !== "string") throw new Error(data.error || "Unable to create invitation.");
      setInviteUrl(data.invitationUrl); setName(""); setTitle(""); setEmail(""); setRole("EDITOR");
      setInviteMessage("Invitation created. Copy the secure link to share with your teammate.");
      setMessage("Invitation created. No email was sent.");
      router.refresh();
    } catch (caught) { setInviteMessage(caught instanceof Error ? caught.message : "Unable to create invitation."); }
    finally { setBusy(false); }
  }

  async function update(user: User, patch: { role?: AdminRole; active?: boolean }) {
    if (!window.confirm(patch.role ? `Change ${user.displayName}'s role to ${patch.role}?` : `${patch.active ? "Reactivate" : "Deactivate"} ${user.displayName}?`)) return;
    setBusy(true); setMessage(null);
    setRoleNotice(patch.role ? { id: user.id, saving: true, text: "Saving Studio role…" } : null);
    try {
      const response = await fetch("/api/admin/users", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, ...patch }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success || !data.user) {
        throw new Error(data?.error || "Unable to confirm the update. Reload to check account access.");
      }
      setUsers(current => current.map(item => item.id === user.id ? { ...item, ...data.user } : item));
      if (patch.role) setRoleNotice({ id: user.id, text: "Studio role saved." });
      else setMessage("Account access updated.");
    } catch (caught) {
      const text = caught instanceof Error && !(caught instanceof TypeError)
        ? caught.message : "Unable to confirm the update. Reload to check account access.";
      if (patch.role) setRoleNotice({ id: user.id, text, error: true });
      else setMessage(text);
    } finally { setBusy(false); }
  }

  async function updateTitle(user: User, nextTitle: string) {
    setBusy(true); setMessage(null);
    try { const response = await fetch("/api/admin/users", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: user.id, title: nextTitle }) }); const data = await response.json(); if (!response.ok || !data.success) throw new Error(data.error || "Unable to update title."); setUsers(current => current.map(item => item.id === user.id ? { ...item, title: data.user.title } : item)); setMessage("Professional title updated. Account permissions were unchanged."); }
    catch (caught) { setMessage(caught instanceof Error ? caught.message : "Unable to update title."); }
    finally { setBusy(false); }
  }

  async function revokeInvitation(invitationId: string) {
    if (!window.confirm("Revoke this pending invitation? The current link will stop working.")) return;
    setBusy(true); setMessage(null);
    try {
      const response = await fetch("/api/admin/users", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ invitationId }) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Unable to revoke invitation.");
      setMessage("Invitation revoked."); router.refresh();
    } catch (caught) { setMessage(caught instanceof Error ? caught.message : "Unable to revoke invitation."); }
    finally { setBusy(false); }
  }

  function openAccessDialog(action: AccessAction["action"], user: AccessAction["user"]) {
    setConfirmation(""); setAccessError(null); setMessage(null); setAccessAction({ action, user });
  }

  function closeAccessDialog() {
    accessDialog.current?.close();
    setAccessAction(null);
  }

  async function changeAccess(event: React.FormEvent) {
    event.preventDefault();
    if (!accessAction || busy || confirmation !== accessAction.user.email) return;
    setBusy(true); setAccessError(null);
    const { action, user } = accessAction;
    try {
      const response = await fetch("/api/admin/users/access-removal", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, userId: user.id, confirmation }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Could not confirm the account change.");
      if (action === "remove") {
        setUsers(current => current.filter(item => item.id !== user.id));
        setRemovedAccounts(current => [{ ...user, accessRemovedAt: data.user.accessRemovedAt }, ...current.filter(item => item.id !== user.id)]);
        setMessage(`Access removed for ${user.displayName}. Workspace history was kept.`);
      } else {
        setRemovedAccounts(current => current.filter(item => item.id !== user.id));
        setUsers(current => [...current.filter(item => item.id !== user.id), data.user]);
        setMessage(`${user.displayName} was restored as inactive. Set a new password before reactivating.`);
      }
      closeAccessDialog();
      requestAnimationFrame(() => accountListHeading.current?.focus({ preventScroll: true }));
      router.refresh();
    } catch (caught) {
      setAccessError(caught instanceof Error ? caught.message : "Could not confirm the account change.");
    } finally { setBusy(false); }
  }

  async function resetPassword(event: React.FormEvent) {
    event.preventDefault(); if (!resetUser) return; setBusy(true); setMessage(null);
    try { const response = await fetch("/api/admin/users", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: resetUser.id, password }) }); const data = await response.json(); if (!response.ok || !data.success) throw new Error(data.error || "Unable to reset password."); const isSelf = resetUser.id === currentUserId; const displayName = resetUser.displayName; closeResetDialog(); if (isSelf) { window.location.assign("/login?passwordReset=1"); return; } setMessage(`Password reset for ${displayName}. Their active sessions were signed out.`); }
    catch (caught) { setMessage(caught instanceof Error ? caught.message : "Unable to reset password."); }
    finally { setBusy(false); }
  }

  const roleOptions = roles.filter(item => currentRole === "OWNER" || item !== "OWNER");
  return <>
    <div className={styles.workspaceLayout}>
      <section className={`${styles.accountsPanel} overflow-hidden rounded-2xl border`}>
        <div className={`${styles.accountHeading} border-b p-5 sm:p-6`}>
          <div><h2 ref={accountListHeading} tabIndex={-1} className="text-2xl font-light">Workspace accounts</h2><p className={`${styles.helpCopy} mt-2 text-sm`}>Manage roles, reset passwords, and revoke account access without deleting activity history.</p></div>
          <button ref={inviteButton} type="button" disabled={busy} onClick={openInvite} className="admin-btn-primary">
            <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
            Invite teammate
          </button>
        </div>
        {message&&<p role="status" className={`${styles.accountNotice} ${styles.helpCopy} px-5 py-3 text-sm sm:px-6`}>{message}</p>}
        <div className={styles.accountRows}>
          {users.map(user => {
            const identity = getAccountIdentity(user.displayName, user.title);
            const isOwner = user.role === "OWNER";
            const roleControlId = `permission-role-${user.id}`;
            const titleControlId = `professional-title-${user.id}`;
            const ownerReasonId = `owner-protection-${user.id}`;
            const canResetPassword = currentRole === "OWNER" || user.id === currentUserId;
            const ownerProtectedFromAdmin = isOwner && currentRole === "ADMIN";
            const accountOptions: AccountMenuOption[] = [];
            if (canResetPassword) accountOptions.push({ id: "reset", label: "Reset password", choose: () => {
              setResetUser(user); setPassword(""); setMessage(null);
            } });
            if (!isOwner && user.id !== currentUserId) {
              accountOptions.push({ id: "active", label: user.active ? "Deactivate" : "Reactivate", destructive: user.active,
                choose: () => { void update(user, { active: !user.active }); } });
              if (currentRole === "OWNER") accountOptions.push({ id: "remove", label: "Remove access", destructive: true,
                choose: () => openAccessDialog("remove", user) });
            }
            return (
              <article
                key={user.id}
                aria-busy={busy}
                className={`${styles.accountRow} min-w-0 px-4 py-3 sm:px-5 sm:py-3.5`}
              >
                <div className={`${styles.identity} min-w-0 self-center`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className={`${styles.strongCopy} break-words text-base font-medium leading-6`}>
                      {identity.displayName}
                    </h3>
                    {user.id === currentUserId && <span className="rounded-full border border-[var(--helios-orange)]/25 bg-[var(--helios-orange)]/[0.06] px-2 py-1 text-[0.52rem] font-semibold uppercase tracking-[0.12em] text-[var(--helios-orange)]">You</span>}
                    {!user.active && <span className="rounded-full border border-white/10 px-2 py-1 text-[0.52rem] font-semibold uppercase tracking-[0.12em]">Inactive</span>}
                  </div>
                  <a href={`mailto:${user.email}`} title={user.email} className={`${styles.email} mt-1 block text-sm text-white/45 transition hover:text-white focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--helios-orange)]`}>
                    {user.email}
                  </a>
                  <p className={`${styles.helpCopy} mt-1 text-xs leading-5`}>
                    {user.lastLoginAt ? `Last signed in ${new Date(user.lastLoginAt).toLocaleDateString()}` : "Never signed in"}
                  </p>
                </div>

                <label htmlFor={titleControlId} className={`${styles.professionalTitle} ${styles.helpCopy} min-w-0 text-[0.62rem] font-semibold uppercase tracking-[0.12em] text-white/65`}>
                  Professional title
                  <input
                    id={titleControlId}
                    defaultValue={user.title || ""}
                    placeholder="Not provided"
                    maxLength={120}
                    disabled={busy || ownerProtectedFromAdmin}
                    aria-describedby={ownerProtectedFromAdmin ? ownerReasonId : undefined}
                    title={user.title || "No professional title provided"}
                    onBlur={event => {
                      if (event.currentTarget.value.trim() !== (user.title || "")) void updateTitle(user, event.currentTarget.value.trim());
                    }}
                    className={`${styles.titleInput} mt-1.5 min-h-10 w-full min-w-0 rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-sm font-normal normal-case leading-5 tracking-normal text-white outline-none placeholder:text-white/25 focus:border-[var(--helios-orange)] focus:ring-1 focus:ring-[var(--helios-orange)] disabled:cursor-not-allowed disabled:text-white/55`}
                  />
                  <span className={`${styles.helpCopy} mt-1 block text-[0.66rem] font-normal normal-case leading-4 tracking-normal`}>Public-facing credit</span>
                </label>

                <div role="group" aria-label={`Access controls for ${identity.displayName}`} className={styles.accessControls}>
                  <div className={`${styles.helpCopy} min-w-0 text-[0.62rem] font-semibold uppercase tracking-[0.12em] text-white/65`}>
                    Permission role
                    {isOwner ? (
                      <div
                        id={roleControlId}
                        role="status"
                        aria-label="Owner permission role, role locked"
                        aria-describedby={ownerReasonId}
                        className="mt-1.5 flex min-h-10 w-full min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-xl border border-[var(--helios-orange)]/20 bg-[var(--helios-orange)]/[0.05] px-3 py-2.5"
                      >
                        <span className={`${styles.strongCopy} text-sm font-semibold tracking-[0.08em]`}>OWNER</span>
                        <span className={`${styles.ownerAccent} shrink-0 text-[0.6rem] font-semibold uppercase tracking-[0.12em]`}>Role locked</span>
                      </div>
                    ) : (
                      <select
                        id={roleControlId}
                        aria-label={`Permission role for ${identity.displayName}`}
                        disabled={busy}
                        value={user.role}
                        onChange={event => update(user, { role: event.target.value as AdminRole })}
                        className={`${styles.roleInput} mt-1.5 min-h-10 w-full min-w-0 rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-sm font-normal tracking-normal text-white outline-none focus:border-[var(--helios-orange)] focus:ring-1 focus:ring-[var(--helios-orange)] disabled:cursor-not-allowed disabled:opacity-55`}
                      >
                        {roles.map(item => <option key={item} disabled={item === "OWNER" && currentRole !== "OWNER"}>{item}</option>)}
                      </select>
                    )}
                    <span className={`${styles.helpCopy} mt-1 block text-[0.66rem] font-normal normal-case leading-4 tracking-normal`}>{isOwner ? "Ownership-protected access" : "Studio access only"}</span>
                  </div>
                  {showPortalAccess && <Link href={`/admin/users/${user.id}`} prefetch={false} className="admin-btn-secondary inline-flex justify-center" aria-label={`Portal access for ${identity.displayName}`}>Portal access</Link>}
                  {roleNotice?.id === user.id && (
                    <p role={roleNotice.error ? "alert" : "status"} className={`${styles.strongCopy} col-span-full text-xs`}>
                      {roleNotice.text}
                    </p>
                  )}
                </div>

                <div className={`${styles.actions} min-w-0`}>
                  <AccountActions id={user.id} name={identity.displayName} options={accountOptions} busy={busy}
                    open={openMenuId === user.id} setOpen={next => setOpenMenuId(current => next ? user.id : current === user.id ? null : current)} />
                </div>
                {isOwner && <div id={ownerReasonId} className={`${styles.ownerNotice} ${styles.helpCopy} rounded-xl border border-[var(--helios-orange)]/15 bg-[var(--helios-orange)]/[0.035] px-3 py-2 text-xs leading-5 text-white/70`}><span className={`${styles.ownerAccent} font-medium`}>Ownership protected.</span> The workspace owner cannot be deactivated, removed, or assigned a lower role here. Use the ownership-transfer workflow to change ownership.</div>}
              </article>
            );
          })}
        </div>
        {currentRole === "OWNER" && removedAccounts.length > 0 && <details className="border-t border-white/[0.08] px-5 py-4 sm:px-6">
          <summary className="cursor-pointer text-sm font-medium">Removed accounts ({removedAccounts.length})</summary>
          <p className={`${styles.helpCopy} mt-2 text-xs leading-5`}>These accounts cannot sign in. Restore one only if the same person is returning.</p>
          <ul className="mt-3 divide-y divide-white/[0.06]">
            {removedAccounts.map(user => <li key={user.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0 break-words"><p className="text-sm">{user.displayName}</p><p className={`${styles.helpCopy} mt-1 text-xs`}>{user.email}</p></div>
              <div className="flex flex-wrap items-center gap-2">
                {showPortalAccess && <Link href={`/admin/users/${user.id}`} prefetch={false} className="admin-btn-secondary" aria-label={`Portal access for ${user.displayName}`}>Portal access</Link>}
                <button type="button" disabled={busy} onClick={() => openAccessDialog("restore", user)} className="admin-btn-secondary h-11! min-h-11!">Restore as inactive</button>
              </div>
            </li>)}
          </ul>
        </details>}
        {invitations.length > 0 && <details className={`${styles.pendingInvites} px-5 py-4 sm:px-6`}>
          <summary className="cursor-pointer text-sm font-medium">Pending invitations ({invitations.length})</summary>
          <ul className="mt-3">
            {invitations.map(item => {
              const expired = new Date(item.expiresAt) <= new Date();
              return <li key={item.id} className={`${styles.inviteRow} py-3`}>
                <div className="min-w-0 break-words"><p className="text-sm">{item.displayName} · {item.role}</p><p className={`${styles.helpCopy} mt-1 text-xs`}>{item.email} · {expired ? "Expired" : `expires ${new Date(item.expiresAt).toLocaleDateString()}`}</p></div>
                <button type="button" disabled={busy} onClick={() => revokeInvitation(item.id)} className="admin-btn-secondary">Revoke</button>
              </li>;
            })}
          </ul>
        </details>}
      </section>
    </div>
    <dialog ref={inviteDialog} onClose={finishInvite} onCancel={event => {if (busy) event.preventDefault();}}
      aria-labelledby="invite-teammate-title" aria-describedby="invite-teammate-description"
      className={`${styles.accessDialog} ${styles.inviteDialog} m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border p-5 sm:p-6`}>
      <p className="eyebrow text-[var(--helios-orange)]">Workspace access</p>
      <h2 id="invite-teammate-title" className="mt-2 text-2xl font-light">Invite teammate</h2>
      <p id="invite-teammate-description" className={`${styles.helpCopy} mt-2 text-sm`}>Create a secure Studio invitation for a teammate. No email is sent automatically.</p>
      {inviteUrl ? <div className={`${styles.inviteResult} mt-5 rounded-xl border p-4`}>
        <label className="block text-sm">Invitation link
          <input readOnly value={inviteUrl} onFocus={event => event.currentTarget.select()} className={`${styles.titleInput} mt-2 min-h-11 w-full rounded-lg border px-3 text-sm`} />
        </label>
        <p className={`${styles.helpCopy} mt-2 text-xs`}>Single-use link · expires in 7 days</p>
        <div className={styles.inviteButtons}>
          <button type="button" className="admin-btn-secondary" onClick={() => inviteDialog.current?.close()}>Done</button>
          <button type="button" className="admin-btn-primary" onClick={() => {void copyInvite();}}>Copy link</button>
        </div>
      </div> : <form onSubmit={invite} className="mt-5 grid gap-4">
        <label className="block text-sm">Display name<input autoFocus autoComplete="off" required maxLength={120} value={name} onChange={event => setName(event.target.value)} className={`${styles.titleInput} mt-2 min-h-11 w-full rounded-xl border px-3 text-sm`} /></label>
        <label className="block text-sm">Professional title <span className={`${styles.helpCopy} text-xs`}>(optional)</span><input autoComplete="off" maxLength={120} value={title} onChange={event => setTitle(event.target.value)} className={`${styles.titleInput} mt-2 min-h-11 w-full rounded-xl border px-3 text-sm`} /><span className={`${styles.helpCopy} mt-2 block text-xs`}>Public-facing credit, independent of permissions.</span></label>
        <label className="block text-sm">Email<input autoComplete="off" required type="email" value={email} onChange={event => setEmail(event.target.value)} className={`${styles.titleInput} mt-2 min-h-11 w-full rounded-xl border px-3 text-sm`} /></label>
        <label className="block text-sm">Permission role<select value={role} onChange={event => setRole(event.target.value as AdminRole)} className={`${styles.roleInput} mt-2 min-h-11 w-full rounded-xl border px-3 text-sm`}>{roleOptions.map(item => <option key={item}>{item}</option>)}</select><span className={`${styles.helpCopy} mt-2 block text-xs`}>Choose the minimum Studio access they need.</span></label>
        <div className={styles.inviteButtons}>
          <button type="button" disabled={busy} className="admin-btn-secondary" onClick={() => inviteDialog.current?.close()}>Cancel</button>
          <button type="submit" disabled={busy} className="admin-btn-primary">{busy ? "Creating…" : "Create invitation"}</button>
        </div>
      </form>}
      {inviteMessage&&<p role="status" className={`${styles.helpCopy} mt-3 text-sm`}>{inviteMessage}</p>}
    </dialog>
    {accessAction && <dialog ref={accessDialog} onCancel={event => { event.preventDefault(); if (!busy) closeAccessDialog(); }}
      aria-labelledby="account-access-title" className={`${styles.accessDialog} m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border p-6`}>
      <form onSubmit={changeAccess}>
        <p className="eyebrow text-[var(--helios-orange)]">Account access</p>
        <h2 id="account-access-title" className="mt-3 text-2xl font-light">{accessAction.action === "remove" ? "Remove access" : "Restore as inactive"}</h2>
        <p className={`${styles.helpCopy} mt-3 text-sm leading-6`}>
          {accessAction.action === "remove" ? <>Remove <strong>{accessAction.user.displayName}</strong> from workspace accounts and sign them out. Pending invitations for or from this account will stop working. Their history and separate Uploader login will stay intact.</>
            : <>Return <strong>{accessAction.user.displayName}</strong> to the workspace list without granting access. A new password and reactivation are required before they can sign in.</>}
        </p>
        <label className="mt-4 block break-words text-sm">Type {accessAction.user.email} to confirm
          <input autoFocus name="account-confirmation" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={254} value={confirmation}
            onChange={event => setConfirmation(event.currentTarget.value)} disabled={busy}
            className={`${styles.titleInput} mt-2 w-full rounded-xl border border-white/15 bg-black/25 px-4 py-3 text-sm text-white`} />
        </label>
        {accessError && <p role="alert" className={`${styles.strongCopy} mt-3 text-sm`}>{accessError}</p>}
        <div className="mt-6 grid grid-cols-2 gap-3">
          <button type="button" disabled={busy} onClick={closeAccessDialog} className="admin-btn-secondary h-11! min-h-11! w-full">Cancel</button>
          <button type="submit" disabled={busy || confirmation !== accessAction.user.email} className={`${accessAction.action === "remove" ? "admin-btn-danger" : "admin-btn-primary"} h-11! min-h-11! w-full`}>
            {busy ? "Saving…" : accessAction.action === "remove" ? "Remove access" : "Restore account"}
          </button>
        </div>
      </form>
    </dialog>}
    {resetUser && <dialog ref={resetDialog} onCancel={event => { event.preventDefault(); if (!busy) closeResetDialog(); }} className={`${styles.accessDialog} m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border p-6`} aria-labelledby="reset-password-title"><form onSubmit={resetPassword}><p className="eyebrow text-[var(--helios-orange)]">Account security</p><h2 id="reset-password-title" className="mt-3 text-2xl font-light text-white">Reset {resetUser.displayName}&apos;s password</h2><p className={`${styles.helpCopy} mt-3 text-sm leading-6`}>Set a temporary password of at least 12 characters. All existing sessions for this account will be signed out.</p><label className="mt-5 block text-xs">New password<input autoFocus required type="password" minLength={12} maxLength={128} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} className={`${styles.titleInput} mt-2 w-full rounded-xl border border-white/10 bg-black/25 px-4 py-3 text-sm text-white`} /></label><div className="mt-6 grid grid-cols-2 gap-3"><button type="button" disabled={busy} onClick={closeResetDialog} className="admin-btn-secondary h-11! min-h-11! w-full">Cancel</button><button disabled={busy || password.length < 12} className="admin-btn-primary h-11! min-h-11! w-full">{busy ? "Resetting…" : "Reset password"}</button></div></form></dialog>}
  </>;
}
