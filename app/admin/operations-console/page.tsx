import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { requireAdminSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import Calendar from "./Calendar";
import styles from "./pilot.module.css";

const path = "/admin/operations-console";
const cookie = "studio_sample_105";
const validTime = /^(07:[45]\d|08:00)$/;

async function owner() {
  const session = await requireAdminSession();
  const id = process.env.OPS_SAMPLE_OWNER_ID;
  const workspaceId = process.env.OPS_SAMPLE_WORKSPACE_ID;
  if (!id || !workspaceId || session.userId !== id || session.workspaceId !== workspaceId ||
      session.role !== "OWNER" || process.env.OPS_SAMPLE_ENABLED !== "1") notFound();
  // The shared session helper rejects removed users. Require ACTIVE explicitly here.
  const active = await prisma.adminUser.findFirst({
    where: { id, workspaceId, active: true, state: "ACTIVE", role: "OWNER", sessionVersion: session.sessionVersion },
    select: { displayName: true },
  });
  if (!active) notFound();
  return active;
}

// Disposable UI progress only. This cookie is never access or delivery evidence.
async function progress() {
  const jar = await cookies();
  const [time, status] = (jar.get(cookie)?.value ?? "").split("|");
  return { jar, time: validTime.test(time) ? time : "", done: status === "done" };
}

async function update(form: FormData) {
  "use server";
  await owner();
  if (process.env.OPS_OWNER_CALENDAR === "1") notFound();
  const { jar, time } = await progress();
  const action = form.get("action");
  const input = form.get("time");
  const options = { path, httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict" as const };
  if (action === "reset") {
    jar.set(cookie, "", { ...options, maxAge: 0 });
  } else if (action === "release" && typeof input === "string" && validTime.test(input) && form.get("attest") === "yes") {
    if (!time) jar.set(cookie, input, { ...options, maxAge: 3600 });
  } else if (action === "resolve" && time) {
    jar.set(cookie, time + "|done", { ...options, maxAge: 3600 });
  } else notFound();
  redirect(path + (action === "reset" ? "" : "?order=105"));
}

export default async function Morning({ searchParams }: { searchParams: Promise<{ order?: string; period?: string; date?: string; view?: string }> }) {
  const { displayName } = await owner();
  const query = await searchParams;
  if (process.env.OPS_OWNER_CALENDAR === "1") {
    if (query.order !== undefined) notFound();
    return <Calendar query={query} name={displayName} />;
  }
  const { order } = query;
  if (order !== undefined && order !== "105") notFound();
  const { time, done } = await progress();
  return <section className={styles.pilot}>
    <small>OPERATIONS CONSOLE / SAMPLE ONLY · COLORADO</small>
    <h1>Morning worklist</h1>
    <p>{displayName} · June 16, 2026 · 8:00 AM MDT</p>
    <p>Fictional order. Nothing is sent. Progress stays in this browser for one hour after each change.</p>
    <h2>Editing and delivery</h2>
    <article>
      <a href={path + "?order=105"}>#105 · 25 Birch Street</a>
      <span>{time ? "Final release recorded at " + time + " AM MDT" : displayName + " · Verify final release after film delivery"}</span>
    </article>
    {order && <aside>
      <strong>Sample order #105 · Fin Lane</strong>
      <p>Final film available at 7:40 AM. Try a release at 7:45 AM MDT.</p>
      {!time && <form action={update}>
        <label>Actual release time (MDT) <input type="time" required name="time" min="07:40" max="08:00" /></label>
        <label><input type="checkbox" name="attest" value="yes" required /> All promised sample media was released.</label>
        <button name="action" value="release">Confirm final client release</button>
      </form>}
    </aside>}
    <h2>Follow-up</h2>
    <p>Example policy · 24 hours after final release</p>
    {time ? <article>
      <strong>#105 · 25 Birch Street</strong>
      <span>{done ? "Done · Receipt confirmed" : displayName + " · Confirm receipt by June 17, " + time + " AM MDT"}</span>
      {!done && <form action={update}><button name="action" value="resolve">Record receipt confirmed</button></form>}
    </article> : <p>No confirmed final release for #105 yet.</p>}
    <form action={update}><button name="action" value="reset">Reset sample</button></form>
  </section>;
}
