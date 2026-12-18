import { NextResponse } from "next/server";
import { claimDueEmailCampaigns, processEmailCampaign } from "@/lib/client-communications/campaign-delivery";

import { processDuePdfChunk } from "@/lib/client-communications/pdf-campaign-worker";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ success: false }, { status: 401 });
  }
  let pdfCampaignId;
  let pdfError = false;
  try { pdfCampaignId = await processDuePdfChunk(); } catch { pdfError = true; }
  const campaignIds = await claimDueEmailCampaigns();
  const results = [];
  for (const campaignId of campaignIds) {
    try {
      await processEmailCampaign(campaignId);
      results.push({ campaignId, success: true });
    } catch (error) {
      results.push({ campaignId, success: false, error: error instanceof Error ? error.message : "Delivery failed." });
    }
  }
  return NextResponse.json({ success: !pdfError, pdfCampaignId, claimed: campaignIds.length, results }, { status: pdfError ? 503 : 200 });
}
