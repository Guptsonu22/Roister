export interface CsvStreamChunkPayload {
  chunkIndex: number;
  startRowNumber: number;
  rowsInChunk: number;
  csvChunk: string;
  isLastChunk: boolean;
  bytesRead: number;
  totalBytes: number;
}

/**
 * Reads a File via `file.stream()` in constant memory, preserving RFC-4180
 * multi-line quoted records and yielding self-contained CSV chunks (with the
 * header row prepended) ready for server-side `csv-parse`.
 */
export async function streamCsvFileInChunks(
  file: File,
  options: {
    maxRowsPerChunk?: number;
    maxCharsPerChunk?: number;
    onChunk: (payload: CsvStreamChunkPayload) => Promise<void>;
  }
): Promise<{ totalDataRows: number }> {
  const maxRowsPerChunk = options.maxRowsPerChunk ?? 300;
  const maxCharsPerChunk = options.maxCharsPerChunk ?? 380_000;

  const reader = file.stream().getReader();
  const decoder = new TextDecoder("utf-8", { fatal: false });

  let buffer = "";
  let inQuotes = false;
  let scanPos = 0;
  let recordStart = 0;

  let headerLine: string | null = null;
  let chunkRecords: string[] = [];
  let chunkChars = 0;
  let chunkIndex = 0;
  let nextRowNumber = 1;
  let totalDataRows = 0;
  let bytesRead = 0;

  const flushRecords = async (isLastChunk: boolean) => {
    if (!headerLine) return;
    if (chunkRecords.length === 0 && !isLastChunk) return;

    const csvChunk = [headerLine, ...chunkRecords].join("\n");
    const rowsInChunk = chunkRecords.length;
    const startRowNumber = nextRowNumber;
    nextRowNumber += rowsInChunk;

    chunkRecords = [];
    chunkChars = 0;

    if (rowsInChunk === 0 && chunkIndex > 0 && isLastChunk) {
      // Send a minimal finalization chunk only if we still need to mark completion
      await options.onChunk({
        chunkIndex,
        startRowNumber,
        rowsInChunk: 0,
        csvChunk: headerLine,
        isLastChunk: true,
        bytesRead,
        totalBytes: file.size,
      });
      chunkIndex++;
      return;
    }

    await options.onChunk({
      chunkIndex,
      startRowNumber,
      rowsInChunk,
      csvChunk,
      isLastChunk,
      bytesRead,
      totalBytes: file.size,
    });
    chunkIndex++;
  };

  const processCompleteRecords = async (finalFlush: boolean) => {
    while (scanPos < buffer.length) {
      const ch = buffer[scanPos];
      if (ch === '"') {
        if (inQuotes && buffer[scanPos + 1] === '"') {
          scanPos += 2;
          continue;
        }
        inQuotes = !inQuotes;
        scanPos++;
        continue;
      }

      if (!inQuotes && (ch === "\n" || ch === "\r")) {
        const lineEnd = scanPos;
        if (ch === "\r" && buffer[scanPos + 1] === "\n") {
          scanPos += 2;
        } else {
          scanPos++;
        }

        const rawRecord = buffer.slice(recordStart, lineEnd);
        recordStart = scanPos;

        const cleaned = rawRecord.replace(/^\uFEFF/, "");
        if (!cleaned.trim()) continue;

        if (headerLine === null) {
          headerLine = cleaned;
        } else {
          chunkRecords.push(rawRecord);
          chunkChars += rawRecord.length + 1;
          totalDataRows++;

          if (
            chunkRecords.length >= maxRowsPerChunk ||
            chunkChars >= maxCharsPerChunk
          ) {
            await flushRecords(false);
          }
        }
        continue;
      }

      scanPos++;
    }

    if (recordStart > 0) {
      buffer = buffer.slice(recordStart);
      scanPos -= recordStart;
      recordStart = 0;
    }

    if (finalFlush && buffer.trim().length > 0) {
      const cleaned = buffer.replace(/^\uFEFF/, "");
      if (headerLine === null) {
        headerLine = cleaned;
      } else {
        chunkRecords.push(buffer);
        totalDataRows++;
      }
      buffer = "";
      scanPos = 0;
      recordStart = 0;
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      buffer += decoder.decode();
      await processCompleteRecords(true);
      await flushRecords(true);
      break;
    }

    bytesRead += value.byteLength;
    buffer += decoder.decode(value, { stream: true });
    await processCompleteRecords(false);
  }

  return { totalDataRows };
}
