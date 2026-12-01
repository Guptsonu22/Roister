import pdfParse from "pdf-parse/lib/pdf-parse.js";
import type { IcpBasicSummaryDto } from "@/types/campaign";

export interface PdfExtractionResult {
  status: "EXTRACTED" | "SCANNED_OR_EMPTY" | "FAILED";
  rawText: string | null;
  summary: IcpBasicSummaryDto | null;
  errorCode: string | null;
  errorMessage: string | null;
}

const MIN_READABLE_ALNUM_CHARS = 40;

export function hasPdfMagicHeader(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
}

function normalizeExtractedPdfText(text: string): string {
  return text
    .replace(/\u0000/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function extractIcpFromPdfBuffer(
  buffer: Buffer
): Promise<PdfExtractionResult> {
  if (!hasPdfMagicHeader(buffer)) {
    return {
      status: "FAILED",
      rawText: null,
      summary: null,
      errorCode: "INVALID_PDF_SIGNATURE",
      errorMessage:
        "Invalid PDF file. The file header does not start with %PDF-.",
    };
  }

  try {
    // pdf-parse / pdf.js v1.10 expects an unpooled buffer whose underlying ArrayBuffer matches byteOffset 0
    const standaloneBuffer =
      buffer.byteOffset === 0 && buffer.byteLength === buffer.buffer.byteLength
        ? buffer
        : Buffer.from(Uint8Array.from(buffer).buffer);
    const parsed = await pdfParse(standaloneBuffer);
    const cleanedText = normalizeExtractedPdfText(parsed.text ?? "");
    const alnumCount = cleanedText.replace(/[^a-zA-Z0-9]/g, "").length;
    const words = cleanedText
      ? cleanedText.split(/\s+/).filter((w) => w.length > 0)
      : [];

    if (alnumCount < MIN_READABLE_ALNUM_CHARS) {
      return {
        status: "SCANNED_OR_EMPTY",
        rawText: cleanedText || null,
        summary: {
          numPages: parsed.numpages ?? 0,
          wordCount: words.length,
          charCount: cleanedText.length,
          previewExcerpt: cleanedText.slice(0, 300),
        },
        errorCode: "SCANNED_OR_IMAGE_PDF",
        errorMessage:
          "No readable text layer found in this PDF. It appears to be scanned or image-only. Upload a text-based PDF or enter your ICP details in Segment Description.",
      };
    }

    return {
      status: "EXTRACTED",
      rawText: cleanedText,
      summary: {
        numPages: parsed.numpages ?? 1,
        wordCount: words.length,
        charCount: cleanedText.length,
        previewExcerpt: cleanedText.slice(0, 600),
      },
      errorCode: null,
      errorMessage: null,
    };
  } catch (err) {
    return {
      status: "FAILED",
      rawText: null,
      summary: null,
      errorCode: "PDF_PARSE_FAILED",
      errorMessage:
        err instanceof Error
          ? `Failed to extract PDF text: ${err.message}`
          : "Failed to parse PDF document.",
    };
  }
}
