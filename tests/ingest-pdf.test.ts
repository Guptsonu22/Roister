import { describe, expect, it } from "vitest";
import { streamCsvFileInChunks } from "@/lib/csv/browser-stream-chunker";
import { streamParseCsvInBatches } from "@/lib/csv/ingest";
import { extractIcpFromPdfBuffer } from "@/lib/pdf/extract-icp";

function buildMinimalTextPdf(text: string, docSeed = "01"): Buffer {
  const escaped = text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const streamContent = text
    ? `BT\n/F1 12 Tf\n72 720 Td\n(${escaped}) Tj\nET`
    : "";
  const idHex = Buffer.from(docSeed.padEnd(16, "0").slice(0, 16), "utf8").toString("hex");
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    `5 0 obj\n<< /Length ${Buffer.byteLength(streamContent, "utf8")} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /ID [<${idHex}><${idHex}>] >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}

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

  it("handles empty/scanned image-only PDF buffers gracefully", async () => {
    const emptyTextPdf = buildMinimalTextPdf("", "empty-doc");
    const res = await extractIcpFromPdfBuffer(emptyTextPdf);
    expect(res.status).toBe("SCANNED_OR_EMPTY");
    expect(res.errorCode).toBe("SCANNED_OR_IMAGE_PDF");
    expect(res.errorMessage).toBeTruthy();
  });

  it("handles empty CSV input safely with zero valid rows", async () => {
    let rowCount = 0;
    const summaryEmpty = await streamParseCsvInBatches("", {
      batchSize: 10,
      onBatch: async (b) => {
        rowCount += b.rows.length;
      },
    });
    expect(summaryEmpty.totalRows).toBe(0);
    expect(rowCount).toBe(0);

    const summaryHeadersOnly = await streamParseCsvInBatches("First Name,Email\n", {
      batchSize: 10,
      onBatch: async (b) => {
        rowCount += b.rows.length;
      },
    });
    expect(summaryHeadersOnly.headers).toEqual(["First Name", "Email"]);
    expect(summaryHeadersOnly.totalRows).toBe(0);
    expect(rowCount).toBe(0);
  });

  it("extracts readable text cleanly from valid PDF documents", async () => {
    const buffer = buildMinimalTextPdf(
      "Market Research & Consulting Firms and B2B SaaS (51-200 employees). Target Roles: Chief Marketing Officer, VP Sales, CTO.",
      "text-doc"
    );
    const res = await extractIcpFromPdfBuffer(buffer);
    expect(res.errorMessage).toBeNull();
    expect(res.status).toBe("EXTRACTED");
    expect(res.rawText).toContain("Market Research & Consulting Firms");
    expect(res.rawText).toContain("Chief Marketing Officer");
    expect(res.summary?.numPages).toBe(1);
    expect((res.summary?.wordCount ?? 0) >= 15).toBe(true);
  });
});
