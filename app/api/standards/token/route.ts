import { client, credentials } from "@/lib/standards/oauth";
import {
  db,
  store,
  workspace,
  json,
  equal,
  sign,
} from "@/lib/standards/server";
import { boundedRequestText } from "@/lib/managed-operations";
export async function POST(req: Request) {
  try {
    if (
      req.headers.get("content-type")?.split(";")[0] !==
      "application/x-www-form-urlencoded"
    )
      return json({ error: "invalid_request" }, 400);
    const p = new URLSearchParams((await boundedRequestText(req, 8192)) || "");
    const auth = req.headers.get("authorization");
    const [id, secret] = auth?.startsWith("Basic ")
      ? Buffer.from(auth.slice(6), "base64").toString().split(":")
      : [p.get("client_id"), p.get("client_secret")];
    if (
      id !== client ||
      !secret ||
      !equal(secret, sign("oauth-client\n" + workspace))
    )
      return json({ error: "invalid_client" }, 401);
    return json(await credentials(db, store, workspace).exchange(p));
  } catch {
    return json({ error: "invalid_grant" }, 400);
  }
}
