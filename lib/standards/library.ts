import { createHash } from "node:crypto";

export type Query = <T>(sql: string, params: unknown[]) => Promise<T[]>;
export type Identity = {
  userId: string;
  workspaceId: string;
  sessionVersion: number;
};
export type Actor = Identity & {
  name: string;
  owner: boolean;
  generation: string;
};
export type Section = {
  heading: string;
  text: string;
  kind: "instructions" | "checklist" | "shots" | "training" | "diagram";
  image?: string;
};
export type Content = { title: string; category: string; sections: Section[] };
export type Edition = { code: string; edition: number; content: Content };
export type Snapshot = {
  draft: string;
  revision: number;
  code: string;
  base: number;
  edition: number | null;
  content: Content;
  summary: string;
  feedback: string;
  status: string;
  actor_name: string;
  created: string;
};
export type Command = {
  draft: string;
  revision: number;
  action: "create" | "save" | "submit" | "return" | "publish";
  code?: string;
  base?: number;
  content?: Content;
  summary?: string;
  feedback?: string;
};
export const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
export const sopCode = /^SOP-(?!000$)[0-9]{3,6}$/;
export const hash = (value: string) =>
  createHash("sha256").update(value).digest("base64url");
export class LibraryError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
export function check(
  value: unknown,
  message = "Check the submitted fields.",
  status = 400,
): asserts value {
  if (!value) throw new LibraryError(message, status);
}
function line(s: unknown, max: number) {
  check(
    typeof s === "string" &&
      s.trim() &&
      s.length <= max &&
      !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s),
    "Enter text within the field limit.",
  );
  return s.trim();
}
export function validateContent(c: Content): Content {
  check(
    c &&
      Array.isArray(c.sections) &&
      c.sections.length >= 1 &&
      c.sections.length <= 80 &&
      JSON.stringify(c).length <= 100000,
    "Use 1–80 sections and at most 100,000 characters.",
  );
  return {
    title: line(c.title, 160),
    category: line(c.category, 100),
    sections: c.sections.map((s) => {
      check(
        s &&
          [
            "instructions",
            "checklist",
            "shots",
            "training",
            "diagram",
          ].includes(s.kind) &&
          (!s.image || (typeof s.image === "string" && uuid.test(s.image))),
      );
      return {
        heading: line(s.heading, 180),
        text: line(s.text, 20000),
        kind: s.kind,
        ...(s.image ? { image: s.image } : {}),
      };
    }),
  };
}
export function library(
  db: Query,
  workspace: string,
  publisher: string,
  originals: () => Promise<Edition[]>,
) {
  async function identify(session?: Identity | null) {
    if (
      !session ||
      !workspace ||
      !publisher ||
      session.workspaceId !== workspace
    )
      return null;
    const [user] = await db<{
      name: string;
      owner: boolean;
      generation: string;
    }>(
      `SELECT u."displayName" name,
 (u.id=$4 AND u.role='OWNER') AS owner, coalesce(g.generation::text,'publisher') AS generation
 FROM "AdminUser" u LEFT JOIN sop_editor g ON g.workspace=u."workspaceId" AND g.account=u.id
 WHERE u.id=$1 AND u."workspaceId"=$2 AND u.active AND u.state='ACTIVE' AND u."sessionVersion"=$3
 AND ((u.id=$4 AND u.role='OWNER') OR (u.role='VIEWER' AND g.account IS NOT NULL))`,
      [session.userId, workspace, session.sessionVersion, publisher],
    );
    return user ? { ...session, ...user } : null;
  }
  async function grant(a: Actor, id: string, enable: boolean) {
    check(
      a.owner && a.workspaceId === workspace && a.userId === publisher,
      "Owner required.",
      403,
    );
    const rows = await db(
      enable
        ? `INSERT INTO sop_editor(workspace,account,granted_by)
 SELECT $1,id,$3 FROM "AdminUser" WHERE id=$2 AND "workspaceId"=$1 AND active AND state='ACTIVE' AND role='VIEWER'
 ON CONFLICT DO NOTHING RETURNING account`
        : `DELETE FROM sop_editor WHERE workspace=$1 AND account=$2 RETURNING account`,
      enable ? [workspace, id, a.userId] : [workspace, id],
    );
    check(rows.length, "Check this account and reload.", 409);
  }
  async function published(code?: string) {
    return db<Edition>(
      `SELECT DISTINCT ON (code) code,edition,content FROM sop_event
 WHERE workspace=$1 AND edition IS NOT NULL AND ($2::text IS NULL OR code=$2) ORDER BY code,edition DESC`,
      [workspace, code ?? null],
    );
  }
  async function approved() {
    const saved = await published();
    const missing = ["SOP-001", "SOP-002"].filter(
      (c) => !saved.some((s) => s.code === c),
    );
    return [
      ...saved,
      ...(missing.length
        ? (await originals()).filter((e) => missing.includes(e.code))
        : []),
    ].sort((a, b) => a.code.localeCompare(b.code));
  }
  async function drafts(a: Actor, id?: string) {
    check(a.workspaceId === workspace, "Access denied.", 403);
    check(id === undefined || (typeof id === "string" && uuid.test(id)));
    return db<Snapshot>(
      `SELECT ${id ? "" : "DISTINCT ON (draft)"} draft,revision,code,base,edition,content,summary,feedback,status,actor_name,created
 FROM sop_event WHERE workspace=$1 AND (author=$2 OR $3) AND ($4::uuid IS NULL OR draft=$4)
 ORDER BY draft,revision DESC`,
      [workspace, a.userId, a.owner, id ?? null],
    );
  }
  async function image(a: Actor | null, id: string) {
    check(typeof id === "string" && uuid.test(id));
    const [row] = await db<{ jpeg: Uint8Array }>(
      `SELECT jpeg FROM sop_image i WHERE workspace=$1 AND id=$2
 AND (author=$3 OR $4 OR EXISTS (SELECT 1 FROM sop_event e WHERE e.workspace=i.workspace AND edition IS NOT NULL
 AND content->'sections' @> $5::jsonb))`,
      [
        workspace,
        id,
        a?.userId ?? null,
        a?.owner ?? false,
        JSON.stringify([{ image: id }]),
      ],
    );
    check(row, "Image unavailable.", 404);
    return row.jpeg;
  }
  async function change(a: Actor, b: Command, chat = false) {
    check(a.workspaceId === workspace, "Access denied.", 403);
    check(
      b &&
        typeof b.draft === "string" &&
        uuid.test(b.draft) &&
        Number.isSafeInteger(b.revision) &&
        ["create", "save", "submit", "return", "publish"].includes(b.action),
    );
    const review = b.action === "return" || b.action === "publish";
    check(
      !review || (!chat && a.owner && a.userId === publisher),
      "Studio owner required.",
      403,
    );
    const history = await drafts(a, b.draft),
      last = history[0];
    const creating = b.action === "create";
    check(
      creating
        ? !last && b.revision === 0
        : last && last.revision === b.revision,
      "Draft changed or unavailable. Reopen the latest revision.",
      409,
    );
    if (!creating)
      check(
        review
          ? last.status === "submitted"
          : ["draft", "returned"].includes(last.status),
        "This revision is locked.",
        409,
      );
    const code = creating ? b.code : last.code,
      base = creating ? b.base : last.base;
    check(
      typeof code === "string" &&
        sopCode.test(code) &&
        typeof base === "number" &&
        Number.isSafeInteger(base) &&
        base >= 0,
      "Use SOP-001 through SOP-999999 and the current edition.",
    );
    if (creating || b.action === "publish") {
      const current = (await approved()).find((e) => e.code === code);
      check(
        (current?.edition ?? 0) === base,
        "Approved content changed. Start from the latest edition.",
        409,
      );
    }
    const editing = creating || b.action === "save";
    const content = editing ? validateContent(b.content!) : last.content;
    const summary = editing ? line(b.summary, 1000) : last.summary;
    const feedback = b.action === "return" ? line(b.feedback, 1000) : "";
    const status = {
      create: "draft",
      save: "draft",
      submit: "submitted",
      return: "returned",
      publish: "published",
    }[b.action];
    if (editing)
      for (const id of new Set(
        content.sections.map((s) => s.image).filter(Boolean),
      ))
        await image(a, id!);
    // The draft primary key serializes concurrent edits. The edition key prevents competing approvals.
    const [row] = await db<Snapshot>(
      `INSERT INTO sop_event(workspace,draft,revision,code,base,edition,author,actor,actor_name,status,content,summary,feedback)
 SELECT $1,$2,$3,$4,$5,$6,coalesce((SELECT author FROM sop_event WHERE workspace=$1 AND draft=$2 AND revision=1),$7),$7,$8,$9,$10::jsonb,$11,$12
 WHERE EXISTS (SELECT 1 FROM "AdminUser" u WHERE u.id=$7 AND u."workspaceId"=$1 AND u.active AND u.state='ACTIVE'
 AND u."sessionVersion"=$13 AND ((u.id=$14 AND u.role='OWNER') OR (u.role='VIEWER' AND EXISTS
 (SELECT 1 FROM sop_editor WHERE account=u.id AND workspace=$1 AND generation::text=$15))))
 ON CONFLICT DO NOTHING RETURNING draft,revision,code,base,edition,content,summary,feedback,status,actor_name,created`,
      [
        workspace,
        b.draft,
        b.revision + 1,
        code,
        base,
        status === "published" ? base + 1 : null,
        a.userId,
        a.name,
        status,
        JSON.stringify(content),
        summary,
        feedback,
        a.sessionVersion,
        publisher,
        a.generation,
      ],
    );
    check(
      row,
      "Revision conflict or access changed. Reload before retrying.",
      409,
    );
    return row;
  }
  return { identify, grant, published, approved, drafts, image, change };
}
export type Library = ReturnType<typeof library>;
