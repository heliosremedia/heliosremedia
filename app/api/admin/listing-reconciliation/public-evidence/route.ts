import { prisma } from "@/lib/prisma";
import { getReconciliationOwner, getReconciliationQueue, isReconciliationOrigin } from "@/lib/listing-reconciliation/server";
import { parsePublicObservation, publicEvidenceSummary, type PublicObservation } from "@/lib/listing-reconciliation/public-evidence";

const action = "LISTING_PUBLIC_OBSERVATION";
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

async function siteContext(siteId: number) {
  const owner = await getReconciliationOwner();
  if (!owner?.workspaceId) return { error: json({ error: "Owner access required." }, 403) };
  if (!Number.isSafeInteger(siteId) || siteId < 1) return { error: json({ error: "Invalid site ID." }, 400) };
  const queue = await getReconciliationQueue(owner.workspaceId, "inventory");
  const site = queue.rows.find(row => row.site.siteId === siteId)?.site;
  if (!site) return { error: json({ error: "The site is unavailable in the current inventory." }, 404) };
  const property = JSON.stringify([siteId, site.address, site.zip]);
  return { owner: { ...owner, workspaceId: owner.workspaceId }, site, property };
}

export async function GET(request: Request) {
  const context = await siteContext(Number(new URL(request.url).searchParams.get("siteId")));
  if (context.error) return context.error;
  const records = await prisma.listingReconciliationAudit.findMany({
    where: { workspaceId: context.owner.workspaceId, action, metadata: { path: ["property"], equals: context.property } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, metadata: true, createdAt: true },
  });
  const observations = records.map(record => ({
    ...(record.metadata as unknown as { observation: PublicObservation }).observation,
    id: record.id, checkedAt: record.createdAt.toISOString(),
  }));
  return json({ observations, summary: publicEvidenceSummary(observations) });
}

export async function POST(request: Request) {
  if (!isReconciliationOrigin(request)) return json({ error: "Open the review queue in this workspace." }, 403);
  const input = await request.json().catch(() => null) as Record<string, unknown> | null;
  const observation = input && parsePublicObservation(input);
  if (!observation || typeof input?.siteId !== "number") return json({ error: "Supply a listing URL, status and exact property match." }, 400);
  const context = await siteContext(input.siteId);
  if (context.error) return context.error;
  if (input.address !== context.site.address || input.zip !== context.site.zip) {
    return json({ error: "The captured property changed. Refresh the inventory before reviewing it." }, 409);
  }
  if (observation.eventDate && Date.parse(observation.eventDate) > Date.now()) return json({ error: "The event date is in the future." }, 400);
  await prisma.listingReconciliationAudit.create({ data: {
    workspaceId: context.owner.workspaceId, actorId: context.owner.userId, actorEmail: context.owner.email,
    action, summary: "Saved an owner-reviewed public listing observation.",
    metadata: { property: context.property, observation },
  } });
  return json({ saved: true }, 201);
}
