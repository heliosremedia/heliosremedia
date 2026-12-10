ALTER TABLE "CampaignPdf" ADD COLUMN "submittedVersion" INTEGER,
  ADD COLUMN "leaseToken" TEXT, ADD COLUMN "leaseUntil" TIMESTAMP(3), ADD COLUMN "nextChunkAt" TIMESTAMP(3);
ALTER TABLE "CampaignRecipient" ADD COLUMN "pdfFirstAttemptAt" TIMESTAMP(3),
  ADD COLUMN "pdfRetryAt" TIMESTAMP(3), ADD COLUMN "pdfAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "pdfEnvelope" JSONB;
