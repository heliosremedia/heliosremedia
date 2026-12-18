import { requireAdminSession } from "@/lib/auth/session";
import { approvedEditorialLab, editorialLabConfig, launchOwnerLab, ownerLabConfig } from "@/lib/editorial-lab";

export const maxDuration = 60;

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

export async function GET() {
  if (process.env.HELIOS_EDITORIAL_OWNER_ENABLED === "1") {
    const owner = await requireAdminSession();
    if (!ownerLabConfig(owner, process.env)) return new Response("Not found", { status: 404, headers });
    const url = await launchOwnerLab(owner, process.env);
    if (!url) return new Response("Editorial Lab is unavailable. Try again from Studio.", { status: 503, headers });
    return new Response(null, { status: 303, headers: { ...headers, Location: url.href } });
  }
  const config = editorialLabConfig(process.env);
  if (!config) return new Response("Not found", { status: 404, headers });
  const session = await requireAdminSession();
  if (session.role !== "OWNER" || session.workspaceId !== config.workspace) return new Response("Not found", { status: 404, headers });

  const approved = await approvedEditorialLab(session, process.env);
  if (!approved) return new Response("Editorial Lab is awaiting a current approved recipe.", { status: 503, headers });
  return new Response(null, { status: 303, headers: { ...headers, Location: approved.href } });
}
