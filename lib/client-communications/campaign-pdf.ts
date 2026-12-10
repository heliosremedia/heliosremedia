import { PDFDocument } from "pdf-lib";

export const MAX_PDF_BYTES = 2 * 1024 * 1024;

export async function validateCampaignPdf(input: unknown) {
  if (!input || typeof input !== "object" || !("filename" in input) || !("content" in input)) {
    throw new Error("Choose a PDF attachment.");
  }
  const { filename, content } = input;
  if (typeof filename !== "string" || !/^[^/\\\x00-\x1f\x7f]{1,150}\.pdf$/i.test(filename)) {
    throw new Error("Choose a file with a valid PDF filename.");
  }
  if (typeof content !== "string" || content.length > 4 * Math.ceil(MAX_PDF_BYTES / 3)) {
    throw new Error("Choose a PDF of 2 MiB or smaller.");
  }
  const bytes = Buffer.from(content, "base64");
  if (bytes.length > MAX_PDF_BYTES || bytes.toString("base64") !== content ||
      !bytes.subarray(0, 5).equals(Buffer.from("%PDF-")) ||
      !/%%EOF\s*$/.test(bytes.subarray(-1024).toString("latin1"))) {
    throw new Error("The attachment is not a valid PDF.");
  }
  try {
    const document = await PDFDocument.load(bytes, { throwOnInvalidObject: true });
    if (!document.getPageCount()) throw new Error();
  } catch {
    throw new Error("Choose a readable, unencrypted PDF.");
  }
  return { filename, size: bytes.length, content: new Uint8Array(bytes) };
}

export function providerPdf(pdf: { filename: string; content: Uint8Array }) {
  return { filename: pdf.filename, content: Buffer.from(pdf.content).toString("base64"), contentType: "application/pdf" };
}
