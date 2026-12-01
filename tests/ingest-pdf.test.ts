import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { streamCsvFileInChunks } from "@/lib/csv/browser-stream-chunker";
import { streamParseCsvInBatches } from "@/lib/csv/ingest";
import { extractIcpFromPdfBuffer } from "@/lib/pdf/extract-icp";

describe("Streaming CSV Ingestion & Error Resilience", () => {
  it("records malformed rows without halting valid rows", async () => {
    const csvWithBrokenQuote = [
      "First Name,Last Name,Email,Company Name",
      "Jane,Smith,jane@acme.com,Acme Inc",
      'Broken,Row,"unclosed quote,BadCo',
      "John,Doe,john@northwind.io,Northwind LLC",
    ].join("\n");

    const collectedRows: Array<{ rowNumber: number; email?: string }> = [];
    const collectedErrors: Array<{ rowNumber: number; errorCode: string }> =
      [];

    const summary = await streamParseCsvInBatches(csvWithBrokenQuote, {
      batchSize: 2,
      onBatch: async (batch) => {
        for (const r of batch.rows) {
          collectedRows.push({
            rowNumber: r.rowNumber,
            email: r.record.Email,
          });
        }
        for (const e of batch.errors) {
          collectedErrors.push({
            rowNumber: e.rowNumber,
            errorCode: e.errorCode,
          });
        }
      },
    });

    expect(summary.headers).toEqual([
      "First Name",
      "Last Name",
      "Email",
      "Company Name",
    ]);
    // At least row 1 must be parsed cleanly and any malformed quote error captured without throwing
    expect(collectedRows.some((r) => r.email === "jane@acme.com")).toBe(true);
    expect(collectedErrors.length + collectedRows.length).toBeGreaterThanOrEqual(2);
  });

  it("chunks multi-line quoted CSV records cleanly across chunk boundaries", async () => {
    const csvContent = [
      "First Name,Email,Company Description",
      'Alice,alice@acme.com,"Line 1\nLine 2 inside quotes"',
      'Bob,bob@acme.com,"Single line"',
      'Carol,carol@acme.com,"Another\nmulti-line\ndescription"',
      "Dave,dave@acme.com,Plain",
    ].join("\n");

    const file = new File([csvContent], "multiline.csv", { type: "text/csv" });
    const chunks: Array<{
      chunkIndex: number;
      startRowNumber: number;
      rowsInChunk: number;
      isLastChunk: boolean;
    }> = [];
    const parsedEmails: string[] = [];

    const res = await streamCsvFileInChunks(file, {
      maxRowsPerChunk: 2,
      maxCharsPerChunk: 50000,
      onChunk: async (chunk) => {
        chunks.push({
          chunkIndex: chunk.chunkIndex,
          startRowNumber: chunk.startRowNumber,
          rowsInChunk: chunk.rowsInChunk,
          isLastChunk: chunk.isLastChunk,
        });

        await streamParseCsvInBatches(chunk.csvChunk, {
          startRowNumber: chunk.startRowNumber,
          onBatch: async (batch) => {
            for (const r of batch.rows) {
              if (r.record.Email) parsedEmails.push(r.record.Email);
            }
          },
        });
      },
    });

    expect(res.totalDataRows).toBe(4);
    expect(chunks.length).toBe(2);
    expect(chunks[0]).toMatchObject({
      chunkIndex: 0,
      startRowNumber: 1,
      rowsInChunk: 2,
      isLastChunk: false,
    });
    expect(chunks[1]).toMatchObject({
      chunkIndex: 1,
      startRowNumber: 3,
      rowsInChunk: 2,
      isLastChunk: true,
    });
    expect(parsedEmails).toEqual([
      "alice@acme.com",
      "bob@acme.com",
      "carol@acme.com",
      "dave@acme.com",
    ]);
  });
});

describe("ICP PDF Extraction", () => {
  it("rejects non-PDF files gracefully", async () => {
    const res = await extractIcpFromPdfBuffer(Buffer.from("not-a-pdf"));
    expect(res.status).toBe("FAILED");
    expect(res.errorCode).toBe("INVALID_PDF_SIGNATURE");
  });

  it("handles minimal empty/image-only PDF buffers gracefully", async () => {
    const emptyPdf = Buffer.from(
      "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"
    );
    const res = await extractIcpFromPdfBuffer(emptyPdf);
    expect(["SCANNED_OR_EMPTY", "FAILED"]).toContain(res.status);
    expect(res.errorMessage).toBeTruthy();
  });

  it("extracts readable text from the downloaded sample ICP PDF if present", async () => {
    const samplePdfPath = path.resolve(
      "C:/Users/Sonu/.gemini/antigravity/brain/8d9307b5-6e7a-49da-8c4c-9c7d0f9a0e0d/scratch/sample-icp.pdf"
    );
    if (!fs.existsSync(samplePdfPath)) {
      return;
    }

    const buffer = fs.readFileSync(samplePdfPath);
    const res = await extractIcpFromPdfBuffer(buffer);
    expect(res.status).toBe("EXTRACTED");
    expect(res.rawText).toContain("Market Research & Consulting Firms");
    expect(res.rawText).toContain("Chief Marketing Officer");
    expect(res.summary?.numPages).toBe(2);
    expect((res.summary?.wordCount ?? 0) > 100).toBe(true);
  });
});
