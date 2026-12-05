import { runScheduledResearch } from "@/lib/listing-reconciliation/scheduled-research";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ status: "unauthorized" }, { status: 401 });
  }
  try {
    const result = await runScheduledResearch();
    return Response.json(result, { status: ["incomplete", "source-unavailable"].includes(result.status) ? 503 : 200 });
  } catch {
    return Response.json({ status: "failed" }, { status: 503 });
  }
}
