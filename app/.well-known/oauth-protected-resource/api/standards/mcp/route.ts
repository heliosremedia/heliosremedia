import { protectedResource } from "@/lib/standards/oauth";
export function GET() {
  return Response.json(protectedResource, {
    headers: { "Access-Control-Allow-Origin": "*" },
  });
}
