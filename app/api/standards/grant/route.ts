import {
  handle,
  requireActor,
  store,
  origin,
  headers,
} from "@/lib/standards/server";
import { check } from "@/lib/standards/library";
export function POST(req: Request) {
  return handle(async () => {
    const owner = await requireActor(req),
      body = await req.formData(),
      id = String(body.get("id")),
      action = body.get("action");
    check(
      /^[a-zA-Z0-9_-]{1,100}$/.test(id) &&
        (action === "grant" || action === "revoke"),
    );
    await store.grant(owner, id, action === "grant");
    return new Response(null, {
      status: 303,
      headers: { ...headers, Location: origin + "/admin/users/" + id },
    });
  });
}
