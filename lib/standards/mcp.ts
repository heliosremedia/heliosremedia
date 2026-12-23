import {
  check,
  LibraryError,
  type Actor,
  type Library,
  type Command,
  type Edition,
} from "./library.ts";
import { issuer, scope } from "./oauth.ts";
const string = { type: "string" },
  draft = {
    ...string,
    description:
      "Draft UUID. For a new draft generate a fresh UUID and reuse it on retry.",
  },
  revision = { type: "integer", minimum: 1 },
  code = { ...string, description: "SOP number, e.g. SOP-003." };
function object(
  properties: Record<string, unknown>,
  required = Object.keys(properties),
) {
  return { type: "object", properties, required, additionalProperties: false };
}
const content = object({
  title: string,
  category: string,
  sections: {
    type: "array",
    minItems: 1,
    maxItems: 80,
    items: object(
      {
        heading: string,
        text: {
          ...string,
          description: "Plain text. Use one line per checklist or shot.",
        },
        kind: {
          type: "string",
          enum: ["instructions", "shots", "checklist", "diagram", "training"],
        },
        image: { ...string, description: "Image ID returned by attach_image." },
      },
      ["heading", "text", "kind"],
    ),
  },
});
const securitySchemes = [{ type: "oauth2", scopes: [scope] }];
function tool(
  name: string,
  description: string,
  fields: Record<string, unknown>,
  readOnlyHint = true,
) {
  return {
    name,
    title: name.replaceAll("_", " "),
    description,
    inputSchema: object(fields),
    securitySchemes,
    annotations: {
      readOnlyHint,
      destructiveHint: false,
      openWorldHint: name === "attach_image",
      idempotentHint: readOnlyHint,
    },
    _meta: {
      securitySchemes,
      ...(name === "attach_image" ? { "openai/fileParams": ["file"] } : {}),
    },
  };
}
export const tools = [
  tool("list_standards", "List approved standards and current editions.", {}),
  tool("read_standard", "Read the current approved standard before revising.", {
    code,
  }),
  tool(
    "list_drafts",
    "List accessible drafts, submission status and version numbers.",
    {},
  ),
  tool("read_draft", "Read a draft and its review history.", { draft }),
  tool("draft_status", "Check current revision and publication status.", {
    draft,
  }),
  tool(
    "create_draft",
    "Save a new draft. Use base 0 for a new SOP or the current approved edition for a revision.",
    {
      draft,
      code,
      base: { type: "integer", minimum: 0 },
      content,
      summary: string,
    },
    false,
  ),
  tool(
    "revise_draft",
    "Save the complete revised content using the latest draft revision number. Preserve unchanged sections and image IDs.",
    { draft, revision, content, summary: string },
    false,
  ),
  tool(
    "attach_image",
    "Upload a user-provided image or diagram for this library. Include the returned image ID in a section on create or revise.",
    {
      file: object(
        {
          download_url: string,
          file_id: string,
          mime_type: string,
          file_name: string,
        },
        ["download_url", "file_id"],
      ),
    },
    false,
  ),
  tool(
    "submit_draft",
    "Submit this saved revision for owner review. Locks editing until returned.",
    { draft, revision },
    false,
  ),
];
const challenge =
  'Bearer resource_metadata="' +
  issuer +
  '/.well-known/oauth-protected-resource/api/standards/mcp", scope="' +
  scope +
  '"';
const textResult = (data: unknown, isError = false) => ({
  content: [{ type: "text", text: JSON.stringify(data) }],
  isError,
});
export async function rpc(
  message: unknown,
  store: Library,
  authenticate: () => Promise<Actor | null>,
  attach: (a: Actor, file: unknown) => Promise<{ image: string }>,
) {
  const { id, jsonrpc, method, params } = Object(message);
  const reply = (result: unknown, status = 200) =>
    Response.json(
      { jsonrpc: "2.0", id, result },
      {
        status,
        headers: {
          "Cache-Control": "private, no-store",
          ...(status === 401 ? { "WWW-Authenticate": challenge } : {}),
        },
      },
    );
  const error = (code: number, message: string) =>
    Response.json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
  if (jsonrpc !== "2.0" || typeof method !== "string")
    return error(-32600, "Invalid request");
  if (id === undefined && method.startsWith("notifications/"))
    return new Response(null, { status: 202 });
  if (method === "initialize")
    return reply({
      protocolVersion: ["2025-03-26", "2025-06-18", "2025-11-25"].includes(
        params?.protocolVersion,
      )
        ? params.protocolVersion
        : "2025-11-25",
      capabilities: { tools: {} },
      serverInfo: { name: "helios-sop-library", version: "1.0.0" },
    });
  if (method === "ping") return reply({});
  if (method === "tools/list") return reply({ tools });
  if (method !== "tools/call") return error(-32601, "Unknown method");
  const a = await authenticate();
  if (!a)
    return reply(
      {
        ...textResult("Connect your Studio account.", true),
        _meta: { "mcp/www_authenticate": [challenge] },
      },
      401,
    );
  const name = params?.name,
    descriptor = tools.find((t) => t.name === name),
    args = params?.arguments ?? {};
  if (
    !descriptor ||
    typeof args !== "object" ||
    !args ||
    Object.keys(args).sort().join(",") !==
      [...descriptor.inputSchema.required].sort().join(",")
  )
    return error(-32602, "Invalid tool or arguments");
  try {
    const result = (value: unknown) => reply(textResult(value));
    switch (name) {
      case "list_standards":
        return result(
          (await store.approved()).map(({ code, edition, content }) => ({
            code,
            edition,
            title: content.title,
            category: content.category,
          })),
        );
      case "read_standard": {
        const current: Edition | undefined = (await store.approved()).find(
          (e) => e.code === args.code,
        );
        check(current, "Standard unavailable.");
        return result(current);
      }
      case "list_drafts":
        return result(
          (await store.drafts(a)).map(({ content, ...meta }) => ({
            ...meta,
            title: content.title,
          })),
        );
      case "draft_status":
      case "read_draft": {
        const rows = await store.drafts(a, args.draft);
        check(rows.length, "Draft unavailable.");
        const history = rows.map(
          ({
            revision,
            status,
            created,
            feedback,
            actor_name,
            summary,
            edition,
          }) => ({
            revision,
            status,
            created,
            feedback,
            actor_name,
            summary,
            edition,
          }),
        );
        return result(
          name === "draft_status" ? history[0] : { current: rows[0], history },
        );
      }
      case "attach_image":
        return result(await attach(a, args.file));
      default: {
        const action = (
          {
            create_draft: "create",
            revise_draft: "save",
            submit_draft: "submit",
          } as const
        )[name as "create_draft" | "revise_draft" | "submit_draft"];
        check(action);
        const row = await store.change(
          a,
          { revision: 0, ...args, action } as Command,
          true,
        );
        return result({
          draft: row.draft,
          revision: row.revision,
          status: row.status,
        });
      }
    }
  } catch (e) {
    return reply(
      textResult(
        e instanceof LibraryError
          ? e.message
          : "Unable to confirm. Reopen before retrying.",
        true,
      ),
    );
  }
}
