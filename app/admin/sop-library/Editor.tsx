"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import type {
  Snapshot,
  Content,
  Edition,
  Section,
} from "@/lib/standards/library";
import css from "./editor.module.css";
const blank: Section = { heading: "", kind: "instructions", text: "" };
const endpoint = "/api/standards/library";
async function request(url: string, body?: unknown) {
  const r = await fetch(url, {
    cache: "no-store",
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Reload to verify access.");
  return data;
}
function PageContent({ value }: { value: Content }) {
  return (
    <>
      <small>{value.category}</small>
      <h2>{value.title}</h2>
      {value.sections.map((s, i) => (
        <section key={i}>
          <h3>{s.heading}</h3>
          <small>{s.kind}</small>
          {s.image && (
            // eslint-disable-next-line @next/next/no-img-element -- authenticated images must stay behind the session boundary
            <img alt={s.heading} src={"/api/standards/asset?id=" + s.image} />
          )}
          <p className={css.copy}>{s.text}</p>
        </section>
      ))}
    </>
  );
}
function Setup() {
  const [secret, set] = useState("");
  return (
    <details
      className={css.setup}
      onToggle={(e) => {
        if (!e.currentTarget.open) set("");
      }}
    >
      <summary>Connect the private ChatGPT plugin</summary>
      <p>
        In the Helios workspace add a custom MCP server with OAuth, manual
        credentials and scope standards.draft. Keep the secret in the workspace
        configuration. Every user must still authorize their own Studio account.
      </p>
      <div className={css.actions}>
        <button
          className="admin-btn-secondary"
          onClick={async () =>
            set(
              JSON.stringify(
                await request("/api/standards/setup", {}),
                null,
                2,
              ),
            )
          }
        >
          Show OAuth settings
        </button>
      </div>
      {secret && <code className={css.copy}>{secret}</code>}
    </details>
  );
}
export default function Editor({
  owner,
  approved,
  initial,
}: {
  owner: boolean;
  approved: Edition[];
  initial: Snapshot[];
}) {
  const [drafts, setDrafts] = useState(initial),
    [catalog, setCatalog] = useState(approved),
    [history, track] = useState<Snapshot[]>([]);
  const [row, set] = useState<Snapshot | null>(null),
    [busy, wait] = useState(false),
    [dirty, edit] = useState(false),
    [notice, say] = useState(""),
    [feedback, comment] = useState("");
  const [paused, pause] = useState(false);
  const generation = useRef(0);
  const [saving, save] = useState(false);
  const editable = row && ["draft", "returned"].includes(row.status);
  const source = catalog.find((s) => s.code === row?.code);
  const change = (props: Partial<Snapshot>) => {
    if (row) {
      generation.current++;
      set({ ...row, ...props });
      edit(true);
      pause(false);
      say("Unsaved changes");
    }
  };
  const content = (props: Partial<Content>) =>
    row && change({ content: { ...row.content, ...props } });
  const section = (index: number, props: Partial<Section>) =>
    row &&
    content({
      sections: row.content.sections.map((s, i) =>
        index === i ? { ...s, ...props } : s,
      ),
    });
  const error = (e: unknown) => {
    pause(true);
    say(
      e instanceof Error
        ? e.message
        : "Please reopen and verify the latest revision.",
    );
  };
  const commit = useCallback(
    async (action: string) => {
      if (!row || busy || saving) return;
      const sent = generation.current;
      if (action === "save") save(true);
      else wait(true);
      try {
        const saved: Snapshot = await request(endpoint, {
          ...row,
          action: action === "save" && !row.revision ? "create" : action,
          feedback,
        });
        if (generation.current === sent) set(saved);
        else
          set((latest) =>
            latest
              ? {
                  ...latest,
                  revision: saved.revision,
                  status: saved.status,
                  code: saved.code,
                }
              : saved,
          );
        track((h) => [saved, ...h]);
        setDrafts((d) => [saved, ...d.filter((x) => x.draft !== saved.draft)]);
        if (saved.edition)
          setCatalog((c) => [
            {
              code: saved.code,
              content: saved.content,
              edition: saved.edition!,
            },
            ...c.filter((e) => e.code !== saved.code),
          ]);
        if (generation.current === sent) {
          edit(false);
          comment("");
          say("Saved · revision " + saved.revision + " · " + saved.status);
        }
      } catch (e) {
        error(e);
      } finally {
        wait(false);
        save(false);
      }
    },
    [row, busy, feedback, saving],
  );
  useEffect(() => {
    if (
      !dirty ||
      paused ||
      !row ||
      busy ||
      saving ||
      !row.summary.trim() ||
      !row.content.title.trim() ||
      !row.content.category.trim() ||
      row.content.sections.some((s) => !s.text.trim() || !s.heading.trim())
    )
      return;
    const timer = setTimeout(() => void commit("save"), 1400);
    return () => clearTimeout(timer);
  }, [dirty, paused, row, busy, saving, commit]);
  useEffect(() => {
    if (!dirty) return;
    const leave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);
  const start = (e?: Edition) => {
    set({
      code:
        e?.code ||
        "SOP-" +
          String(
            Math.max(
              2,
              ...catalog.map((s) => Number(s.code.slice(4))),
              ...drafts.map((s) => Number(s.code.slice(4))),
            ) + 1,
          ).padStart(3, "0"),
      base: e?.edition || 0,
      content: e?.content || { title: "", category: "", sections: [blank] },
      summary: "",
      draft: crypto.randomUUID(),
      status: "draft",
      revision: 0,
      feedback: "",
      created: "",
      actor_name: "",
      edition: null,
    });
    track([]);
    say("");
    comment("");
    window.scrollTo(0, 0);
  };
  async function open(d: Snapshot) {
    wait(true);
    try {
      const rows = await request(endpoint + "?draft=" + d.draft);
      track(rows);
      set(rows[0]);
      say("");
      comment("");
      window.scrollTo(0, 0);
    } catch (e) {
      error(e);
    } finally {
      wait(false);
    }
  }
  async function upload(file: File, index: number) {
    if (file.size > 2400000) return say("Use an image up to 2.4 MB.");
    wait(true);
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      section(index, await request(endpoint, { action: "upload", data }));
    } catch (e) {
      error(e);
    } finally {
      wait(false);
    }
  }
  return (
    <main className={css.main}>
      {!row ? (
        <a className={css.back} href="/admin">
          ← Studio
        </a>
      ) : (
        <button
          className={css.back}
          disabled={busy || saving}
          onClick={() => {
            if (!dirty || confirm("Discard unsaved changes?")) {
              set(null);
              edit(false);
              say("");
            }
          }}
        >
          ← Library
        </button>
      )}
      <header className={css.header}>
        <div>
          <p className={css.kicker}>Studio / SOP Library</p>
          <h1>Production Standards</h1>
        </div>
        {!row && (
          <div className={css.actions}>
            <button
              className="admin-btn-primary"
              onClick={() => start()}
              disabled={busy}
            >
              New SOP
            </button>
            <button
              className="admin-btn-secondary"
              onClick={() => location.reload()}
            >
              Refresh library
            </button>
          </div>
        )}
      </header>
      {!row ? (
        <>
          <div className={css.columns}>
            <section>
              <h2 className={css.columnTitle}>
                {owner ? "Review and history" : "My drafts"}{" "}
                <small>{drafts.length}</small>
              </h2>
              {!drafts.length && (
                <p className={css.empty}>
                  No drafts yet. Start a new SOP or revise an approved standard.
                </p>
              )}
              {[...drafts]
                .sort(
                  (a, b) =>
                    Number(b.status === "submitted") -
                      Number(a.status === "submitted") ||
                    Date.parse(b.created) - Date.parse(a.created),
                )
                .map((d) => (
                  <article key={d.draft}>
                    <p className={css.kicker}>
                      {d.code} · {d.status} · r{d.revision}
                    </p>
                    <h3>{d.content.title}</h3>
                    <p>{d.summary}</p>
                    <small>Last action by {d.actor_name}</small>
                    <div className={css.actions}>
                      <button
                        className="admin-btn-secondary"
                        disabled={busy}
                        onClick={() => open(d)}
                      >
                        Open revision
                      </button>
                    </div>
                  </article>
                ))}
            </section>
            <section>
              <h2 className={css.columnTitle}>
                Approved library <small>{catalog.length}</small>
              </h2>
              {catalog.map((s) => (
                <article key={s.code}>
                  <p className={css.kicker}>
                    {s.code} · v{s.edition}
                  </p>
                  <h3>{s.content.title}</h3>
                  <details>
                    <summary>Read standard</summary>
                    <PageContent value={s.content} />
                  </details>
                  <div className={css.actions}>
                    <button
                      className="admin-btn-secondary"
                      disabled={busy}
                      onClick={() => start(s)}
                    >
                      Revise
                    </button>
                  </div>
                </article>
              ))}
            </section>
          </div>
          {owner && <Setup />}
        </>
      ) : (
        <>
          <p className={css.kicker}>
            {row.code} · {row.status} · Revision {row.revision}
          </p>
          {history.length > 0 && <p>Created by {history.at(-1)?.actor_name}</p>}
          {row.feedback && (
            <article>Requested changes · {row.feedback}</article>
          )}
          {editable ? (
            <fieldset disabled={busy}>
              <p className={css.hint}>
                Complete all fields to autosave. Field checklists and original
                PDFs stay unchanged.
              </p>
              {!row.base && (
                <label>
                  SOP number
                  <input
                    value={row.code}
                    disabled={!!row.revision || saving}
                    onChange={(e) => change({ code: e.target.value })}
                  />
                </label>
              )}
              <label>
                Title
                <input
                  maxLength={160}
                  value={row.content.title}
                  onChange={(e) => content({ title: e.target.value })}
                />
              </label>
              <label>
                Category
                <input
                  maxLength={100}
                  value={row.content.category}
                  onChange={(e) => content({ category: e.target.value })}
                />
              </label>
              <label>
                Change summary
                <input
                  maxLength={1000}
                  value={row.summary}
                  onChange={(e) => change({ summary: e.target.value })}
                />
              </label>
              {row.content.sections.map((s, i) => (
                <fieldset key={i}>
                  <legend>Section {i + 1}</legend>
                  <label>
                    Heading
                    <input
                      maxLength={180}
                      value={s.heading}
                      onChange={(e) => section(i, { heading: e.target.value })}
                    />
                  </label>
                  <label>
                    Format
                    <select
                      value={s.kind}
                      onChange={(e) =>
                        section(i, { kind: e.target.value as Section["kind"] })
                      }
                    >
                      <option value="instructions">Instructions</option>
                      <option value="checklist">Checklist</option>
                      <option value="shots">Shot list</option>
                      <option value="training">Training</option>
                      <option value="diagram">Diagram</option>
                    </select>
                  </label>
                  <label>
                    Content · one line per item
                    <textarea
                      rows={6}
                      value={s.text}
                      onChange={(e) => section(i, { text: e.target.value })}
                    />
                  </label>
                  <label>
                    Photo or diagram
                    <input
                      type="file"
                      disabled={saving}
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void upload(f, i);
                      }}
                    />
                  </label>
                  {s.image && (
                    // eslint-disable-next-line @next/next/no-img-element -- authenticated images must stay behind the session boundary
                    <img
                      src={"/api/standards/asset?id=" + s.image}
                      alt={s.heading}
                    />
                  )}
                  <div className={css.actions}>
                    {s.image && (
                      <button
                        className="admin-btn-secondary"
                        onClick={() => section(i, { image: undefined })}
                      >
                        Remove image
                      </button>
                    )}
                    {row.content.sections.length > 1 && (
                      <button
                        className="admin-btn-secondary"
                        onClick={() =>
                          content({
                            sections: row.content.sections.filter(
                              (_, j) => j !== i,
                            ),
                          })
                        }
                      >
                        Remove section
                      </button>
                    )}
                  </div>
                </fieldset>
              ))}
              <button
                className="admin-btn-secondary"
                onClick={() =>
                  content({ sections: [...row.content.sections, blank] })
                }
              >
                Add section
              </button>
              <div className={css.actions}>
                <button
                  className="admin-btn-secondary"
                  disabled={!dirty || saving}
                  onClick={() => commit("save")}
                >
                  Save draft
                </button>
                <button
                  className="admin-btn-primary"
                  disabled={dirty || !row.revision}
                  onClick={() => commit("submit")}
                >
                  Submit for review
                </button>
              </div>
            </fieldset>
          ) : (
            <>
              <h2>{row.summary}</h2>
              <div className={css.columns}>
                {row.status !== "published" && (
                  <article>
                    <p className={css.kicker}>Currently approved</p>
                    {source ? (
                      <PageContent value={source.content} />
                    ) : (
                      <p>New standard</p>
                    )}
                  </article>
                )}
                <article>
                  <p className={css.kicker}>
                    {row.status} · r{row.revision}
                  </p>
                  <PageContent value={row.content} />
                </article>
              </div>
              {owner && row.status === "submitted" && (
                <>
                  <label>
                    Requested changes
                    <textarea
                      value={feedback}
                      onChange={(e) => comment(e.target.value)}
                    />
                  </label>
                  <div className={css.actions}>
                    <button
                      className="admin-btn-secondary"
                      disabled={busy || !feedback.trim()}
                      onClick={() => commit("return")}
                    >
                      Return for changes
                    </button>
                    <button
                      disabled={busy}
                      className="admin-btn-primary"
                      onClick={() => {
                        if (
                          confirm(
                            "Publish " +
                              row.code +
                              " revision " +
                              row.revision +
                              " to the team?",
                          )
                        )
                          void commit("publish");
                      }}
                    >
                      Approve and publish
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </>
      )}
      <p role="status">{busy ? "Working…" : saving ? "Saving…" : notice}</p>
      {row && history.length > 0 && (
        <article>
          <h2>Revision history</h2>
          {history.map((h) => (
            <details key={h.revision}>
              <summary>
                r{h.revision} · {h.status} · {h.actor_name} ·{" "}
                {new Date(h.created).toLocaleString()}
              </summary>
              <p>
                {h.summary} {h.feedback}
              </p>
              <PageContent value={h.content} />
            </details>
          ))}
        </article>
      )}
    </main>
  );
}
