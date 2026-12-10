import "server-only";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getSiteUrl } from "@/lib/site";
import { bouncedBackSystemKey } from "./bounce-core";
import { renderCampaignEmail } from "./email";
import { renderPersonalizedEmail } from "./personalization";
import { addressIsMarketingEligible, createPreferenceToken } from "./preferences";
import { sendEmail } from "./providers/resend";
import { runPdfChunk } from "./pdf-dispatch";

function transportFingerprint() {
  return createHash("sha256").update(JSON.stringify([process.env.RESEND_API_KEY, process.env.CAMPAIGN_EMAIL_FROM,
    process.env.PORTAL_EMAIL_FROM, process.env.CAMPAIGN_REPLY_TO])).digest("hex");
}

export function processDuePdfChunk() {
  return runPdfChunk(prisma, {
    transport: transportFingerprint,
    async eligible(row, workspaceId) {
      const member = await prisma.communicationClient.findFirst({ where: {
        id: row.clientId, workspaceMemberships: { some: { workspaceId } }, normalizedEmail: row.email.trim().toLowerCase(),
        emailSubscribed: true, emailStatus: "VALID", archivedAt: null,
        groupMemberships: { none: { group: { systemKey: bouncedBackSystemKey(workspaceId) } } },
      }, select: { id: true } });
      return Boolean(member) && await addressIsMarketingEligible(row.email.trim().toLowerCase());
    },
    async prepare(campaign, row) {
      const token = await createPreferenceToken({ clientId: row.clientId, campaignId: campaign.id });
      const personalized = renderPersonalizedEmail({ ...campaign, recipient: { firstName: row.firstNameSnapshot,
        lastName: row.lastNameSnapshot, fullName: row.fullNameSnapshot || row.displayName, email: row.email, phone: row.phoneSnapshot } });
      return { transport: transportFingerprint(), to: row.email, subject: personalized.subject,
        html: renderCampaignEmail({ ...campaign, ...personalized, unsubscribeToken: token }),
        unsubscribeUrl: `${getSiteUrl()}/api/unsubscribe?token=${encodeURIComponent(token)}` };
    },
    async send(message, attachment, key) {
      return (await sendEmail({ ...message, source: "campaign", attachments: [attachment], singleAttempt: true, idempotencyKey: key })).messageId;
    },
  });
}
