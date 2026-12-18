import { randomUUID } from "node:crypto";
import type { EmailCampaign, CampaignRecipient, PrismaClient, Prisma } from "@/app/generated/prisma/client";

type Envelope = { transport?: string; to: string; subject: string; html: string; unsubscribeUrl: string };
type Hooks = {
  eligible: (row: CampaignRecipient, workspaceId: string) => Promise<boolean>;
  prepare: (campaign: EmailCampaign, row: CampaignRecipient) => Promise<Envelope>;
  send: (message: Envelope, attachment: { filename: string; content: string; contentType: string }, key: string) => Promise<string>;
  transport?: () => string;
  now?: () => Date;
};

// The provider retains idempotency keys for 24 hours. Leave an hour for clock skew and transport.
const replayWindow = 23 * 60 * 60_000;
const leaseMs = 120_000;
const chunkSize = 12;

export async function submitPdf(db: PrismaClient, id: string, version: number, workspaceId: string,
  data: Prisma.EmailCampaignUpdateInput, due: Date) {
  return db.$transaction(async tx => {
    const claimed = await tx.emailCampaign.updateMany({
      where: { id, rowVersion: version, status: "DRAFT", createdBy: { workspaceId }, pdf: { workspaceId, submittedVersion: null } },
      data: { status: "SCHEDULED", scheduledAt: due, rowVersion: { increment: 1 } },
    });
    if (claimed.count) {
      await tx.campaignPdf.update({ where: { campaignId: id }, data: { submittedVersion: version, nextChunkAt: due } });
      await tx.emailCampaign.update({ where: { id }, data });
    }
    return tx.emailCampaign.findFirst({
      where: { id, createdBy: { workspaceId }, pdf: { workspaceId, submittedVersion: version } },
      select: { id: true, scheduledAt: true, status: true },
    });
  });
}

export async function runPdfChunk(db: PrismaClient, hooks: Hooks) {
  const now = hooks.now ?? (() => new Date());
  const start = now();
  const due = { nextChunkAt: { lte: start }, submittedVersion: { not: null }, OR: [{ leaseUntil: null }, { leaseUntil: { lte: start } }],
    campaign: { status: "SCHEDULED" as const, scheduledAt: { lte: start } } };
  const next = await db.campaignPdf.findFirst({ where: due, orderBy: { nextChunkAt: "asc" }, select: { campaignId: true } });
  if (!next) return;
  const id = next.campaignId;
  const token = randomUUID();
  const owned = { campaignId: id, leaseToken: token };
  const claim = await db.campaignPdf.updateMany({ where: { ...due, campaignId: id },
    data: { leaseToken: token, leaseUntil: new Date(+start + leaseMs) } });
  if (!claim.count) return;
  // A crash leaves the lease to expire. Every later provider call uses the saved envelope and key.
  const pdf = await db.campaignPdf.findUniqueOrThrow({ where: { campaignId: id }, include: { campaign: { include: { createdBy: { select: { workspaceId: true } } } } } });
  const attachment = { filename: pdf.filename, content: Buffer.from(pdf.content).toString("base64"), contentType: "application/pdf" };
  const rows = await db.campaignRecipient.findMany({ where: { campaignId: id, status: "PENDING",
    OR: [{ pdfRetryAt: null }, { pdfRetryAt: { lte: start } }] }, take: chunkSize, orderBy: { id: "asc" } });
  for (const row of rows) {
    if (+now() - +start > 45_000) break;
    const time = now();
    if (!(await db.campaignPdf.updateMany({ where: { ...owned, leaseUntil: { gt: time } }, data: { leaseUntil: new Date(+time + leaseMs) } })).count) return;
    const where = { id: row.id, status: "PENDING" as const, campaign: { pdf: owned } };
    const expired = row.pdfFirstAttemptAt && +time - +row.pdfFirstAttemptAt >= replayWindow;
    if (expired || pdf.workspaceId !== pdf.campaign.createdBy.workspaceId || !(await hooks.eligible(row, pdf.workspaceId))) {
      await db.campaignRecipient.updateMany({ where, data: row.pdfFirstAttemptAt ?
        { status: "FAILED", error: "Provider receipt uncertain. Manual reconciliation required before any resend." } :
        { status: "SKIPPED", error: "Recipient is no longer eligible." } });
      continue;
    }
    const envelope = row.pdfEnvelope as Envelope | null ?? await hooks.prepare(pdf.campaign, row);
    if (hooks.transport && envelope.transport !== hooks.transport()) {
      await db.campaignRecipient.updateMany({ where, data: { status: "FAILED",
        error: "Delivery configuration changed. Reconcile the previous attempt before resending." } });
      continue;
    }
    const first = row.pdfFirstAttemptAt ?? now();
    const attempt = await db.campaignRecipient.updateMany({ where: { ...where, pdfAttempts: row.pdfAttempts },
      data: { pdfEnvelope: envelope, pdfFirstAttemptAt: first, pdfAttempts: { increment: 1 }, pdfRetryAt: new Date(+now() + leaseMs) } });
    if (!attempt.count || +now() - +first >= replayWindow || +now() - +time >= leaseMs) continue;
    let receipt: string;
    try {
      receipt = await hooks.send(envelope, attachment, `campaign-pdf/${id}/${row.id}`);
    } catch {
      // A timeout can mean acceptance. Retry only this exact envelope inside the replay window.
      continue;
    }
    await db.campaignRecipient.updateMany({ where, data: { status: "SENT", providerMessageId: receipt, sentAt: now(), error: null } });
  }
  await db.$transaction(async tx => {
    if (!(await tx.campaignPdf.updateMany({ where: owned, data: { leaseToken: null, leaseUntil: null, nextChunkAt: now() } })).count) return;
    const counts = await tx.campaignRecipient.groupBy({ by: ["status"], where: { campaignId: id }, _count: true });
    const count = (status: string) => counts.find(item => item.status === status)?._count ?? 0;
    const pending = count("PENDING"), sent = count("SENT"), failed = count("FAILED");
    await tx.emailCampaign.update({ where: { id }, data: {
      sentCount: sent, failedCount: failed,
      status: pending ? "SCHEDULED" : sent ? (failed ? "PARTIAL" : "SENT") : "FAILED",
      ...(!pending ? { sentAt: sent ? now() : null } : {}),
      scheduleError: failed ? "Review unresolved recipient receipts before any resend." : null,
    } });
  });
  return id;
}
