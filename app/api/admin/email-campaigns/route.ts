import { NextResponse } from "next/server";
import { isFeedbackSelection } from "@/lib/feedback";
import { recordAuditEvent } from "@/lib/audit";
import { getAdminSession } from "@/lib/auth/session";
import { processEmailCampaign } from "@/lib/client-communications/campaign-delivery";
import { renderCampaignEmail, sendTestCampaign } from "@/lib/client-communications/email";
import { EmailDeliveryError } from "@/lib/client-communications/email";
import { findUnsupportedVariables, renderPersonalizedEmail } from "@/lib/client-communications/personalization";
import { DEFAULT_CAMPAIGN_TIME_ZONE, zonedLocalToUtc } from "@/lib/client-communications/scheduling";
import { prisma } from "@/lib/prisma";
import { bouncedBackSystemKey } from "@/lib/client-communications/bounce-core";
import { normalizeEmailTemplateKey } from "@/lib/client-communications/email-format";
import { validateCampaignPdf } from "@/lib/client-communications/campaign-pdf";
import { submitPdf } from "@/lib/client-communications/pdf-dispatch";

type Payload = {
  rowVersion?: number;
  pdf?: unknown;
  action?: "draft" | "test" | "send" | "schedule";
  draftId?: string;
  subject?: string; previewText?: string; body?: string;
  mode?: "ALL" | "GROUPS" | "INDIVIDUALS";
  groupIds?: string[]; clientIds?: string[];
  testEmail?: string; previewClientId?: string; useSampleProfile?: boolean;
  scheduledLocal?: string; scheduledTimeZone?: string;
  templateKey?: string;
  imageUrl?: string; imageAlt?: string; imageCaption?: string; imageLink?: string;
};

function cleanText(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function cleanHttpsUrl(value: unknown) {
  const text = cleanText(value, 2_000);
  if (!text) return "";
  try { const parsed = new URL(text); return parsed.protocol === "https:" ? parsed.toString() : ""; } catch { return ""; }
}

async function authorizedSession() {
  const session = await getAdminSession();
  return session?.workspaceId && ["OWNER", "ADMIN"].includes(session.role) ? session : null;
}

export async function POST(request: Request) {
  const session = await authorizedSession();
  if (!session) return NextResponse.json({ success: false, error: "Owner or administrator access is required." }, { status: 403 });
  try {
    const input = await request.json() as Payload;
    const draft = input.draftId ? await prisma.emailCampaign.findFirst({
      where: { id: input.draftId, status: "DRAFT", createdBy: { workspaceId: session.workspaceId } },
      select: { id: true, rowVersion: true, createdById: true, selection: true, pdf: true },
    }) : null;
    const pdfSubmission = input.pdf === "saved" && (input.action === "send" || input.action === "schedule");
    if (pdfSubmission && input.draftId && !draft && Number.isInteger(input.rowVersion)) {
      const prior = await prisma.emailCampaign.findFirst({ where: { id: input.draftId, createdBy: { workspaceId: session.workspaceId },
        pdf: { workspaceId: session.workspaceId, submittedVersion: input.rowVersion } }, select: { id: true } });
      if (prior) return NextResponse.json({ success: true, queuedPdf: true, campaignId: prior.id, message: "This PDF campaign was already submitted." });
    }
    if (input.draftId && !draft) return NextResponse.json({ success: false, error: "Draft unavailable. Refresh the composer." }, { status: 409 });
    if (draft && isFeedbackSelection(draft.selection)) return NextResponse.json({ success: false, error: "Manage survey reminders from Client Feedback." }, { status: 409 });
    if (draft?.pdf && draft.pdf.workspaceId !== session.workspaceId) return NextResponse.json({ success: false, error: "Attachment unavailable." }, { status: 403 });
    let pdf;
    try {
      if (input.pdf === "saved" && !draft?.pdf) throw new Error("Saved PDF unavailable. Select the file again.");
      pdf = input.pdf === "saved" || input.pdf === undefined ? draft?.pdf : input.pdf === null ? null : await validateCampaignPdf(input.pdf);
    } catch (error) {
      return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Invalid PDF." }, { status: 400 });
    }
    if (pdf && ["send", "schedule"].includes(input.action ?? "") &&
        (!pdfSubmission || !draft || input.rowVersion !== draft.rowVersion)) {
      return NextResponse.json({ success: false, error: "Save or reopen this PDF draft before submitting." }, { status: 409 });
    }
    const storedPdf = pdf ? { filename: pdf.filename, content: pdf.content, size: pdf.size, workspaceId: session.workspaceId } : null;
    const createPdf = storedPdf ? { create: storedPdf } : undefined;
    const subject = cleanText(input.subject, 160);
    const previewText = cleanText(input.previewText, 180);
    const body = cleanText(input.body, 20_000);
    const templateKey = normalizeEmailTemplateKey(input.templateKey);
    const requestedImageUrl = cleanText(input.imageUrl, 2_000);
    const imageUrl = cleanHttpsUrl(input.imageUrl);
    const imageAlt = cleanText(input.imageAlt, 300);
    const imageCaption = imageUrl ? cleanText(input.imageCaption, 500) || null : null;
    const requestedImageLink = cleanText(input.imageLink, 2_000);
    const imageLink = imageUrl ? cleanHttpsUrl(input.imageLink) || null : null;
    if (requestedImageUrl && !imageUrl) return NextResponse.json({ success: false, error: "Email images must use a secure HTTPS URL." }, { status: 400 });
    if (requestedImageLink && !imageLink) return NextResponse.json({ success: false, error: "Image links must use a secure HTTPS URL." }, { status: 400 });
    if (imageUrl && input.action !== "draft" && !imageAlt) return NextResponse.json({ success: false, error: "Add an accessibility description before sending an image." }, { status: 400 });
    if (input.action === "draft" && !subject && !body) return NextResponse.json({ success: false, error: "Add a subject or message before saving a draft." }, { status: 400 });
    if (input.action !== "draft" && (!subject || !body)) return NextResponse.json({ success: false, error: "Subject and message are required." }, { status: 400 });
    const unsupported = findUnsupportedVariables(subject, previewText, body);
    if (unsupported.length) {
      return NextResponse.json({ success: false, error: `Unsupported personalization variable: {{${unsupported[0]}}}` }, { status: 400 });
    }

    if (input.action === "draft") {
      const mode = input.mode ?? "ALL";
      const groupIds = [...new Set((input.groupIds ?? []).filter((value): value is string => typeof value === "string"))];
      const clientIds = [...new Set((input.clientIds ?? []).filter((value): value is string => typeof value === "string"))];
      const selection = { groupIds, clientIds };
      const existing = draft?.createdById === session.userId ? draft : null;
      const updatePdf = storedPdf ? { upsert: { create: storedPdf, update: storedPdf } } : existing?.pdf ? { delete: true } : undefined;
      const campaign = existing
        ? await prisma.emailCampaign.update({ where: { id: existing.id, status: "DRAFT", rowVersion: existing.rowVersion }, data: { pdf: updatePdf, subject: subject || "Untitled email", previewText: previewText || null, body, templateKey, imageUrl: imageUrl || null, imageAlt: imageUrl ? imageAlt || null : null, imageCaption, imageLink, recipientMode: mode, selection, rowVersion: { increment: 1 } } })
        : await prisma.emailCampaign.create({ data: { pdf: createPdf, subject: subject || "Untitled email", previewText: previewText || null, body, templateKey, imageUrl: imageUrl || null, imageAlt: imageUrl ? imageAlt || null : null, imageCaption, imageLink, status: "DRAFT", recipientMode: mode, selection, recipientCount: 0, createdById: session.userId } });
      await recordAuditEvent({
        actorId: session.userId, actorEmail: session.email, action: existing ? "EMAIL_CAMPAIGN_DRAFT_UPDATED" : "EMAIL_CAMPAIGN_DRAFT_SAVED",
        entityType: "EmailCampaign", entityId: campaign.id, summary: `Email draft "${campaign.subject}" saved.`,
        metadata: { templateKey, recipientMode: mode },
      });
      return NextResponse.json({ success: true, campaignId: campaign.id, rowVersion: campaign.rowVersion, updatedAt: campaign.updatedAt.toISOString(), message: "Draft saved. You can resume it from campaign history." });
    }

    if (input.action === "test") {
      const testEmail = cleanText(input.testEmail, 320).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testEmail)) {
        return NextResponse.json({ success: false, error: "Enter a valid test email." }, { status: 400 });
      }
      const selected = input.previewClientId ? await prisma.communicationClient.findFirst({
        where: { id: input.previewClientId, ...(pdf ? { workspaceMemberships: { some: { workspaceId: session.workspaceId } } } : {}), emailSubscribed: true, archivedAt: null },
        select: { firstName: true, lastName: true, displayName: true, email: true, phone: true },
      }) : null;
      if (pdf && input.previewClientId && !selected) return NextResponse.json({ success: false, error: "Preview recipient unavailable." }, { status: 400 });
      const profile = selected ? {
        firstName: selected.firstName, lastName: selected.lastName, fullName: selected.displayName,
        email: selected.email, phone: selected.phone,
      } : {
        firstName: "Preview", lastName: "Recipient", fullName: "Preview Recipient",
        email: "preview@example.com", phone: "(555) 010-0193",
      };
      const personalized = renderPersonalizedEmail({ subject, previewText, body, recipient: profile });
      await sendTestCampaign({
        attachments: pdf ? [{ filename: pdf.filename, content: Buffer.from(pdf.content).toString("base64"), contentType: "application/pdf" }] : undefined,
        to: testEmail,
        subject: personalized.subject,
        html: renderCampaignEmail({ body: personalized.body, previewText: personalized.previewText, unsubscribeToken: "test-preview-disabled", templateKey, imageUrl, imageAlt, imageCaption, imageLink }),
        source: "campaign",
      });
      await recordAuditEvent({
        actorId: session.userId, actorEmail: session.email, action: "EMAIL_CAMPAIGN_TEST_SENT",
        entityType: "EmailCampaign", summary: `Personalized campaign test sent to ${testEmail}.`,
        metadata: { previewClientId: selected ? input.previewClientId : null, sampleProfile: !selected },
      });
      return NextResponse.json({ success: true, message: `Personalized test sent to ${testEmail}.` });
    }

    const mode = input.mode;
    const groupIds = [...new Set((input.groupIds ?? []).filter((value): value is string => typeof value === "string"))];
    const clientIds = [...new Set((input.clientIds ?? []).filter((value): value is string => typeof value === "string"))];
    if (!mode || (mode === "GROUPS" && !groupIds.length) || (mode === "INDIVIDUALS" && !clientIds.length)) {
      return NextResponse.json({ success: false, error: "Choose at least one recipient." }, { status: 400 });
    }
    const clients = await prisma.communicationClient.findMany({
      where: {
        emailSubscribed: true, emailStatus: "VALID", archivedAt: null, normalizedEmail: { not: "" },
        groupMemberships: {
          none: { group: { systemKey: bouncedBackSystemKey(session.workspaceId) } },
          ...(mode === "GROUPS" ? { some: { groupId: { in: groupIds } } } : {}),
        },
        ...(mode === "INDIVIDUALS" ? { id: { in: clientIds } } : {}),
      },
      orderBy: { displayName: "asc" },
      select: { id: true, firstName: true, lastName: true, displayName: true, email: true, normalizedEmail: true, phone: true },
    });
    const unique = [...new Map(clients.filter(({ normalizedEmail }) =>
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)).map((client) => [client.normalizedEmail, client])).values()];
    if (!unique.length) return NextResponse.json({ success: false, error: "No eligible subscribed recipients were found." }, { status: 400 });
    if (unique.length > 1_000) return NextResponse.json({ success: false, error: "Campaigns are limited to 1,000 recipients." }, { status: 400 });

    let scheduledAt: Date | null = null;
    const timeZone = cleanText(input.scheduledTimeZone, 100) || DEFAULT_CAMPAIGN_TIME_ZONE;
    if (input.action === "schedule") {
      scheduledAt = zonedLocalToUtc(cleanText(input.scheduledLocal, 40), timeZone);
      if (scheduledAt.getTime() <= Date.now() + 60_000) {
        return NextResponse.json({ success: false, error: "Choose a delivery time at least one minute in the future." }, { status: 400 });
      }
    }
    if (!["send", "schedule"].includes(input.action ?? "")) {
      return NextResponse.json({ success: false, error: "Choose Send Now or Schedule Email." }, { status: 400 });
    }
    if (pdf && draft && input.rowVersion !== undefined) {
      const members = await prisma.communicationClientWorkspace.count({ where: { workspaceId: session.workspaceId, clientId: { in: unique.map(c => c.id) } } });
      if (members !== unique.length) return NextResponse.json({ success: false, error: "Review the audience. Every PDF recipient must belong to this workspace." }, { status: 400 });
      const queued = await submitPdf(prisma, draft.id, input.rowVersion, session.workspaceId, {
        subject, previewText: previewText || null, body, templateKey, imageUrl: imageUrl || null, imageAlt: imageAlt || null, imageCaption, imageLink,
        recipientMode: mode, selection: { groupIds, clientIds }, recipientCount: unique.length,
        scheduledTimeZone: scheduledAt ? timeZone : null, scheduledById: session.userId,
        recipients: { create: unique.map(c => ({ clientId: c.id, email: c.email, displayName: c.displayName, firstNameSnapshot: c.firstName,
          lastNameSnapshot: c.lastName, fullNameSnapshot: c.displayName, phoneSnapshot: c.phone })) },
      }, scheduledAt ?? new Date());
      return queued ? NextResponse.json({ success: true, queuedPdf: true, campaignId: queued.id, message: "PDF campaign queued for delivery." })
        : NextResponse.json({ success: false, error: "Draft changed. Reopen the saved version." }, { status: 409 });
    }
    const status = input.action === "schedule" ? "SCHEDULED" : "PROCESSING";
    const campaign = await prisma.emailCampaign.create({
      data: {
        subject, previewText: previewText || null, body, templateKey, imageUrl: imageUrl || null, imageAlt: imageUrl ? imageAlt : null, imageCaption, imageLink, status, recipientMode: mode,
        selection: { groupIds, clientIds }, recipientCount: unique.length, createdById: session.userId,
        scheduledAt, scheduledTimeZone: scheduledAt ? timeZone : null,
        scheduledById: scheduledAt ? session.userId : null,
        processingStartedAt: scheduledAt ? null : new Date(),
        recipients: { create: unique.map((client) => ({
          clientId: client.id, email: client.email, displayName: client.displayName,
          firstNameSnapshot: client.firstName, lastNameSnapshot: client.lastName,
          fullNameSnapshot: client.displayName, phoneSnapshot: client.phone,
        })) },
      },
    });
    await recordAuditEvent({
      actorId: session.userId, actorEmail: session.email,
      action: scheduledAt ? "EMAIL_CAMPAIGN_SCHEDULED" : "EMAIL_CAMPAIGN_SEND_NOW",
      entityType: "EmailCampaign", entityId: campaign.id,
      summary: scheduledAt ? `Campaign "${subject}" scheduled for ${scheduledAt.toISOString()}.` : `Campaign "${subject}" started immediately.`,
      metadata: { recipientMode: mode, recipients: unique.length, scheduledAt: scheduledAt?.toISOString(), timeZone, templateKey, variables: [...new Set([subject, previewText, body].flatMap((value) => [...value.matchAll(/\{\{([A-Z_]+)\}\}/g)].map((match) => match[1])))] },
    });
    if (scheduledAt) {
      if (input.draftId) await prisma.emailCampaign.deleteMany({ where: { id: input.draftId, status: "DRAFT", createdById: session.userId } });
      return NextResponse.json({ success: true, campaignId: campaign.id, scheduledAt: scheduledAt.toISOString(), message: `Email scheduled for ${unique.length} recipients.` });
    }
    const completed = await processEmailCampaign(campaign.id);
    if (completed.sentCount > 0 && input.draftId) await prisma.emailCampaign.deleteMany({ where: { id: input.draftId, status: "DRAFT", createdById: session.userId } });
    return NextResponse.json({
      success: completed.sentCount > 0, campaignId: campaign.id,
      sent: completed.sentCount, failed: completed.failedCount,
      message: `${completed.sentCount} email${completed.sentCount === 1 ? "" : "s"} sent${completed.failedCount ? `; ${completed.failedCount} failed` : ""}.`,
    }, { status: completed.sentCount ? 200 : 502 });
  } catch (error) {
    // ORM errors can include arguments containing private attachment bytes.
    console.error("Unable to process email campaign", error instanceof Error ? error.name : "UnknownError");
    if (error instanceof EmailDeliveryError) {
      return NextResponse.json(
        { success: false, code: error.code, error: error.message },
        { status: error.code === "EMAIL_PROVIDER_NOT_CONFIGURED" ? 503 : 502 },
      );
    }
    return NextResponse.json({ success: false, error: "The campaign could not be processed. Refresh the draft and try again." }, { status: 500 });
  }
}
