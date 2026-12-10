CREATE TABLE "CampaignPdf" (
  "campaignId" TEXT PRIMARY KEY REFERENCES "EmailCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "workspaceId" TEXT NOT NULL,
  "filename" TEXT NOT NULL,
  "size" INTEGER NOT NULL CHECK ("size" BETWEEN 1 AND 2097152),
  "content" BYTEA NOT NULL CHECK (octet_length("content") = "size")
);
