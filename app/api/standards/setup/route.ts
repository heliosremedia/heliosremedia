import {
  handle,
  requireActor,
  json,
  sign,
  workspace,
} from "@/lib/standards/server";
import { check } from "@/lib/standards/library";
import { client, resource, redirect } from "@/lib/standards/oauth";
export function POST(req: Request) {
  return handle(async () => {
    check((await requireActor(req)).owner, "Owner required.", 403);
    return json({
      client,
      resource,
      redirect,
      secret: sign("oauth-client\n" + workspace),
    });
  });
}
