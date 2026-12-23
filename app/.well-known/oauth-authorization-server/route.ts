import { metadata } from "@/lib/standards/oauth";
export function GET() {
  return Response.json(metadata, {
    headers: { "Access-Control-Allow-Origin": "*" },
  });
}
