import { after } from "next/server";
import { runManualInventory } from "@/lib/listing-reconciliation/scheduled-inventory";
import { runScheduledResearch } from "@/lib/listing-reconciliation/scheduled-research";
import { getReconciliationOwner, isReconciliationOrigin } from "@/lib/listing-reconciliation/server";

export const maxDuration = 300;

const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request) {
  const owner = await getReconciliationOwner();
  if (!owner?.workspaceId || !isReconciliationOrigin(request)) return json({ error: "Owner access required." }, 403);
  try {
    const result = await runManualInventory(owner.workspaceId);
    if (result.status === "skipped") return json({ message: "A Hub inventory check is already running." }, 202);
    if (result.status === "source-unavailable") {
      return json({ error: "The HDPhotoHub connection is unavailable. The previous inventory is still visible." }, 503);
    }
    if (result.status === "failed") {
      return json({ error: "HDPhotoHub did not return a complete inventory. The previous inventory is still visible." }, 503);
    }
    if (process.env.OPENAI_API_KEY?.trim()) {
      after(() => runScheduledResearch().catch(error => { console.error("Unable to start listing research", error); }));
    }
    return json({ message: `Captured ${result.siteCount} HDPhotoHub sites.` });
  } catch (error) {
    console.error("Unable to start owner reconciliation", error);
    return json({ error: "The inventory check could not start. Try again in a moment." }, 503);
  }
}
