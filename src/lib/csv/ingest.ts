import { Readable } from "node:stream";
import { parse } from "csv-parse";
import { cleanHeaderNames } from "@/lib/csv/column-mapper";

export interface ParsedCsvRowItem {
  rowNumber: number;
  record: Record<string, string>;
}

export interface ParsedCsvErrorItem {
  rowNumber: number;
  errorCode: string;
  message: string;
  rawRow: unknown;
}

export interface ParsedCsvBatchResult {
  headers: string[];
  rows: ParsedCsvRowItem[];
  errors: ParsedCsvErrorItem[];
}

/**
 * Streams a CSV ReadableStream or string through `csv-parse` in constant-memory
 * batches, capturing malformed rows without aborting valid rows.
 */
export async function streamParseCsvInBatches(
  source: Readable | string,
  options: {
    startRowNumber?: number;
    batchSize?: number;
    onBatch: (batch: ParsedCsvBatchResult) => Promise<void>;
  }
): Promise<{ headers: string[]; totalRows: number; totalErrors: number }> {
  const startRowNumber = options.startRowNumber ?? 1;
  const batchSize = options.batchSize ?? 250;

  let headers: string[] = [];
  let recordSeq = 0;
  let totalRows = 0;
  let totalErrors = 0;
  let batchRows: ParsedCsvRowItem[] = [];
  let batchErrors: ParsedCsvErrorItem[] = [];

  const readable =
    typeof source === "string" ? Readable.from([source]) : source;

  const parser = parse({
    bom: true,
    columns: (rawHeaders: string[]) => {
      headers = cleanHeaderNames(rawHeaders);
      return headers;
    },
    skip_empty_lines: true,
    relax_column_count: true,
    skip_records_with_error: true,
  });

  parser.on("skip", (err: Error & { lines?: number }, rawRecord: unknown) => {
    const rowNumber = startRowNumber + recordSeq;
    recordSeq++;
    totalErrors++;
    batchErrors.push({
      rowNumber,
      errorCode: "CSV_MALFORMED_ROW",
      message: err.message || "Malformed CSV row skipped during import.",
      rawRow: rawRecord ?? null,
    });
  });

  const flushBatch = async () => {
    if (batchRows.length === 0 && batchErrors.length === 0) return;
    const rowsToFlush = batchRows;
    const errorsToFlush = batchErrors;
    batchRows = [];
    batchErrors = [];
    await options.onBatch({
      headers,
      rows: rowsToFlush,
      errors: errorsToFlush,
    });
  };

  readable.on("error", (err) => {
    parser.destroy(err);
  });

  readable.pipe(parser);

  for await (const rawRecord of parser) {
    const currentRowNumber = startRowNumber + recordSeq;
    recordSeq++;
    totalRows++;

    if (!rawRecord || typeof rawRecord !== "object") {
      totalErrors++;
      batchErrors.push({
        rowNumber: currentRowNumber,
        errorCode: "CSV_INVALID_RECORD",
        message: "Parsed CSV record is not a valid object.",
        rawRow: rawRecord ?? null,
      });
    } else {
      const record = rawRecord as Record<string, string>;
      const presentKeys = Object.keys(record);
      if (headers.length > 0 && presentKeys.length === 0) {
        totalErrors++;
        batchErrors.push({
          rowNumber: currentRowNumber,
          errorCode: "CSV_EMPTY_MAPPED_ROW",
          message: "CSV row contained no mappable columns.",
          rawRow: record,
        });
      } else {
        batchRows.push({
          rowNumber: currentRowNumber,
          record,
        });
      }
    }

    if (batchRows.length + batchErrors.length >= batchSize) {
      await flushBatch();
    }
  }

  await flushBatch();

  return {
    headers,
    totalRows,
    totalErrors,
  };
}
