import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import { MAX_PDF_BYTES, providerPdf, validateCampaignPdf } from "./campaign-pdf.ts";

test("a real PDF round trips byte for byte", async () => {
  const doc = await PDFDocument.create();
  doc.addPage();
  const input = { filename: "Synthetic.pdf", content: Buffer.from(await doc.save()).toString("base64") };
  const stored = await validateCampaignPdf(input);
  assert.deepEqual(providerPdf(stored), { ...input, contentType: "application/pdf" });
  assert.equal(stored.size, stored.content.length);
});

test("rejects oversized, disguised, malformed and unsafe filenames", async () => {
  for (const [filename, content] of [
    ["oversized.pdf", Buffer.alloc(MAX_PDF_BYTES + 1).toString("base64")],
    ["fake.pdf", Buffer.from("GIF89a").toString("base64")],
    ["broken.pdf", Buffer.from("%PDF-1.7\n%%EOF").toString("base64")],
    ["../escape.pdf", ""],
  ]) await assert.rejects(validateCampaignPdf({ filename, content }));
});
