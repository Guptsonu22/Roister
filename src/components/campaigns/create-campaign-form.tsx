"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Papa from "papaparse";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  FileSpreadsheetIcon,
  FileTextIcon,
  UploadCloudIcon,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import {
  DEFAULT_BATCH_SIZE,
  MAX_BATCH_SIZE,
  MIN_BATCH_SIZE,
} from "@/lib/constants";
import { hasMappedEmailColumn } from "@/lib/csv/column-mapper";
import { streamCsvFileInChunks } from "@/lib/csv/browser-stream-chunker";
import { formatBytes, formatNumber } from "@/lib/format";
import type { CampaignListItemDto } from "@/types/campaign";
import type {
  CsvImportResultDto,
  IcpUploadResultDto,
} from "@/services/import.service";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";

const MAX_CSV_BYTES = 250 * 1024 * 1024;
const MAX_PDF_BYTES = 25 * 1024 * 1024;

interface CsvPreviewInfo {
  headers: string[];
  hasEmailHeader: boolean;
}

async function inspectCsvHeaders(file: File): Promise<CsvPreviewInfo> {
  const headSlice = await file.slice(0, 65536).text();
  const parsed = Papa.parse<Record<string, unknown>>(headSlice, {
    header: true,
    preview: 1,
    skipEmptyLines: true,
  });

  const headers = (parsed.meta.fields ?? [])
    .map((h) => h.replace(/^\uFEFF/, "").trim())
    .filter(Boolean);

  const hasEmailHeader =
    hasMappedEmailColumn(headers) ||
    headers.some((h) => h.toLowerCase().includes("email"));
  return { headers, hasEmailHeader };
}

async function validatePdfSignature(file: File): Promise<boolean> {
  const headerBuffer = await file.slice(0, 8).arrayBuffer();
  const prefix = new TextDecoder().decode(headerBuffer);
  return prefix.startsWith("%PDF-");
}

export function CreateCampaignForm() {
  const router = useRouter();
  const csvInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState("");
  const [segmentDescription, setSegmentDescription] = useState("");
  const [batchSize, setBatchSize] = useState(String(DEFAULT_BATCH_SIZE));

  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvPreview, setCsvPreview] = useState<CsvPreviewInfo | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);

  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [progressValue, setProgressValue] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");

  async function handleSelectCsv(file: File | undefined) {
    setCsvError(null);
    setCsvPreview(null);
    if (!file) {
      setCsvFile(null);
      return;
    }

    if (!file.name.toLowerCase().endsWith(".csv")) {
      setCsvFile(null);
      setCsvError("Please select a valid .csv file.");
      return;
    }
    if (file.size === 0) {
      setCsvFile(null);
      setCsvError("The selected CSV file is empty.");
      return;
    }
    if (file.size > MAX_CSV_BYTES) {
      setCsvFile(null);
      setCsvError("CSV file exceeds the 250 MB limit.");
      return;
    }

    try {
      const preview = await inspectCsvHeaders(file);
      if (preview.headers.length === 0) {
        setCsvFile(null);
        setCsvError("Could not detect column headers in this CSV file.");
        return;
      }
      if (!preview.hasEmailHeader) {
        setCsvFile(null);
        setCsvError(
          "CSV must include an Email column (e.g., Email, Work Email, or Email Address)."
        );
        return;
      }
      setCsvFile(file);
      setCsvPreview(preview);
    } catch {
      setCsvFile(null);
      setCsvError("Unable to read CSV header preview.");
    }
  }

  async function handleSelectPdf(file: File | undefined) {
    setPdfError(null);
    if (!file) {
      setPdfFile(null);
      return;
    }

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setPdfFile(null);
      setPdfError("Please select a valid .pdf file.");
      return;
    }
    if (file.size === 0) {
      setPdfFile(null);
      setPdfError("The selected PDF file is empty.");
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setPdfFile(null);
      setPdfError("ICP PDF exceeds the 25 MB limit.");
      return;
    }

    const isPdf = await validatePdfSignature(file);
    if (!isPdf) {
      setPdfFile(null);
      setPdfError("File header does not match a valid PDF document.");
      return;
    }

    setPdfFile(file);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    const parsedBatch = Number(batchSize);

    if (trimmedName.length < 2) {
      setFormError("Campaign name must be at least 2 characters.");
      return;
    }
    if (
      !Number.isInteger(parsedBatch) ||
      parsedBatch < MIN_BATCH_SIZE ||
      parsedBatch > MAX_BATCH_SIZE
    ) {
      setFormError(
        `Batch size must be between ${MIN_BATCH_SIZE} and ${MAX_BATCH_SIZE}.`
      );
      return;
    }
    if (!csvFile) {
      setCsvError("Please upload a leads CSV file.");
      return;
    }
    if (!pdfFile) {
      setPdfError("Please upload an ICP PDF file.");
      return;
    }

    setSubmitting(true);
    setProgressValue(8);
    setProgressLabel("Creating campaign record...");
    let createdCampaignId: string | null = null;

    try {
      const created = await apiFetch<CampaignListItemDto>("/api/campaigns", {
        method: "POST",
        body: JSON.stringify({
          name: trimmedName,
          segmentDescription: segmentDescription.trim(),
          batchSize: parsedBatch,
        }),
      });
      createdCampaignId = created.id;

      setProgressValue(20);
      setProgressLabel("Uploading and extracting ICP PDF text...");

      const icpForm = new FormData();
      icpForm.append("file", pdfFile);
      const icpRes = await apiFetch<IcpUploadResultDto>(
        `/api/campaigns/${created.id}/upload-icp`,
        {
          method: "POST",
          body: icpForm,
        }
      );

      if (icpRes.icpExtractionStatus !== "EXTRACTED") {
        toast.warning(
          icpRes.icpExtractionError ??
            "ICP PDF could not be extracted cleanly; check Campaign Details."
        );
      }

      setProgressValue(30);
      setProgressLabel("Streaming & preprocessing CSV leads in batches...");

      const importSessionId = crypto.randomUUID();
      const uploadTracker: { result: CsvImportResultDto | null } = {
        result: null,
      };
      let totalStreamedRows = 0;

      await streamCsvFileInChunks(csvFile, {
        maxRowsPerChunk: 300,
        maxCharsPerChunk: 380_000,
        onChunk: async (chunk) => {
          totalStreamedRows += chunk.rowsInChunk;
          uploadTracker.result = await apiFetch<CsvImportResultDto>(
            `/api/campaigns/${created.id}/upload-csv`,
            {
              method: "POST",
              body: JSON.stringify({
                importSessionId,
                chunkIndex: chunk.chunkIndex,
                isLastChunk: chunk.isLastChunk,
                startRowNumber: chunk.startRowNumber,
                csvFileName: csvFile.name,
                csvFileSize: csvFile.size,
                csvChunk: chunk.csvChunk,
              }),
            }
          );

          const pct =
            chunk.totalBytes > 0
              ? Math.min(
                  98,
                  30 + Math.round((chunk.bytesRead / chunk.totalBytes) * 68)
                )
              : 95;
          setProgressValue(pct);
          setProgressLabel(
            `Streaming & preprocessing leads (${formatNumber(totalStreamedRows)} rows)...`
          );
        },
      });

      setProgressValue(100);
      setProgressLabel("Import and preprocessing complete.");

      const m = uploadTracker.result?.metrics;
      if (m) {
        toast.success(
          `Imported ${formatNumber(m.totalImported)} rows: ${formatNumber(
            m.remainingAfterPreprocessing
          )} valid leads remaining.`
        );
      } else {
        toast.success(`Campaign "${created.name}" created.`);
      }

      router.push(`/campaigns/${created.id}`);
    } catch (err) {
      if (createdCampaignId) {
        await apiFetch(`/api/campaigns/${createdCampaignId}`, {
          method: "DELETE",
        }).catch(() => {});
      }
      const message =
        err instanceof Error ? err.message : "Failed to create campaign.";
      setFormError(message);
      toast.error(message);
      setProgressValue(0);
      setProgressLabel("");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      {formError && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Cannot create campaign</AlertTitle>
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Campaign Details</CardTitle>
          <CardDescription>
            Name your qualification campaign and describe the target segment.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <div className="grid gap-5 md:grid-cols-3">
              <Field className="md:col-span-2" data-invalid={Boolean(formError)}>
                <FieldLabel htmlFor="campaign-name">Campaign Name</FieldLabel>
                <Input
                  id="campaign-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Honeybadger - Tech Companies Q4"
                  maxLength={120}
                  disabled={submitting}
                  required
                />
                <FieldDescription>
                  A recognizable name shown across dashboards and CSV exports.
                </FieldDescription>
              </Field>

              <Field>
                <FieldLabel htmlFor="campaign-batch-size">
                  Batch Size (100–250)
                </FieldLabel>
                <Input
                  id="campaign-batch-size"
                  type="number"
                  min={MIN_BATCH_SIZE}
                  max={MAX_BATCH_SIZE}
                  value={batchSize}
                  onChange={(e) => setBatchSize(e.target.value)}
                  disabled={submitting}
                />
                <FieldDescription>
                  Leads processed per checkpoint batch.
                </FieldDescription>
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor="segment-description">
                Segment Description
              </FieldLabel>
              <Textarea
                id="segment-description"
                value={segmentDescription}
                onChange={(e) => setSegmentDescription(e.target.value)}
                placeholder="e.g. B2B SaaS & developer tools companies (50-500 employees) in North America and Europe targeting CTOs, VPs of Engineering, and DevOps Leads."
                rows={4}
                maxLength={2000}
                disabled={submitting}
              />
              <FieldDescription>
                Provides extra campaign segment context alongside your ICP PDF.
              </FieldDescription>
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        {/* CSV Upload Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileSpreadsheetIcon className="size-4 text-muted-foreground" />
              <span>Leads CSV Upload</span>
            </CardTitle>
            <CardDescription>
              Streamed in chunks directly to PostgreSQL with automatic
              preprocessing.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              aria-label="Upload Leads CSV"
              disabled={submitting}
              onChange={(e) => void handleSelectCsv(e.target.files?.[0])}
            />

            <div
              role="button"
              tabIndex={0}
              onClick={() => !submitting && csvInputRef.current?.click()}
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === " ") && !submitting) {
                  e.preventDefault();
                  csvInputRef.current?.click();
                }
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (!submitting) {
                  void handleSelectCsv(e.dataTransfer.files?.[0]);
                }
              }}
              className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/30 px-4 py-8 text-center transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <UploadCloudIcon className="size-6 text-muted-foreground" />
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">
                  Click or drag &amp; drop a CSV file
                </span>
                <span className="text-xs text-muted-foreground">
                  Supports large prospect lists up to 250 MB
                </span>
              </div>
            </div>

            {csvFile && csvPreview && (
              <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2Icon className="size-4 shrink-0 text-emerald-600" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {csvFile.name}
                      </p>
                      <p className="font-mono text-xs text-muted-foreground">
                        {formatBytes(csvFile.size)} &middot;{" "}
                        {csvPreview.headers.length} columns detected
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    disabled={submitting}
                    aria-label="Remove CSV file"
                    onClick={() => {
                      setCsvFile(null);
                      setCsvPreview(null);
                      if (csvInputRef.current) csvInputRef.current.value = "";
                    }}
                  >
                    <XIcon />
                  </Button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {csvPreview.headers.slice(0, 6).map((header) => (
                    <Badge key={header} variant="outline">
                      {header}
                    </Badge>
                  ))}
                  {csvPreview.headers.length > 6 && (
                    <Badge variant="secondary">
                      +{csvPreview.headers.length - 6} more
                    </Badge>
                  )}
                </div>

                {!csvPreview.hasEmailHeader && (
                  <p className="text-xs text-amber-600">
                    Warning: No column containing &ldquo;email&rdquo; was found
                    in the header row.
                  </p>
                )}
              </div>
            )}

            {csvError && <FieldError>{csvError}</FieldError>}
          </CardContent>
        </Card>

        {/* ICP PDF Upload Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileTextIcon className="size-4 text-muted-foreground" />
              <span>ICP PDF Upload</span>
            </CardTitle>
            <CardDescription>
              Extracts Ideal Customer Profile text and detects scanned PDFs.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <input
              ref={pdfInputRef}
              type="file"
              accept=".pdf,application/pdf"
              className="sr-only"
              aria-label="Upload ICP PDF"
              disabled={submitting}
              onChange={(e) => void handleSelectPdf(e.target.files?.[0])}
            />

            <div
              role="button"
              tabIndex={0}
              onClick={() => !submitting && pdfInputRef.current?.click()}
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === " ") && !submitting) {
                  e.preventDefault();
                  pdfInputRef.current?.click();
                }
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (!submitting) {
                  void handleSelectPdf(e.dataTransfer.files?.[0]);
                }
              }}
              className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/30 px-4 py-8 text-center transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <UploadCloudIcon className="size-6 text-muted-foreground" />
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">
                  Click or drag &amp; drop an ICP PDF
                </span>
                <span className="text-xs text-muted-foreground">
                  Text-based PDF documents up to 25 MB
                </span>
              </div>
            </div>

            {pdfFile && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card p-3">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2Icon className="size-4 shrink-0 text-emerald-600" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {pdfFile.name}
                    </p>
                    <p className="font-mono text-xs text-muted-foreground">
                      {formatBytes(pdfFile.size)} &middot; Valid PDF signature
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  disabled={submitting}
                  aria-label="Remove PDF file"
                  onClick={() => {
                    setPdfFile(null);
                    if (pdfInputRef.current) pdfInputRef.current.value = "";
                  }}
                >
                  <XIcon />
                </Button>
              </div>
            )}

            {pdfError && <FieldError>{pdfError}</FieldError>}
          </CardContent>
        </Card>
      </div>

      {/* Upload & Creation Progress */}
      {submitting && (
        <Card>
          <CardContent className="flex flex-col gap-2 pt-5">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">{progressLabel}</span>
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {progressValue}%
              </span>
            </div>
            <Progress value={progressValue} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardFooter className="flex flex-col-reverse gap-3 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            CSV rows are streamed, preprocessed, and stored in PostgreSQL during
            creation.
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" asChild disabled={submitting}>
              <Link href="/campaigns">Cancel</Link>
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Spinner data-icon="inline-start" />}
              {submitting ? "Importing & Preprocessing..." : "Create Campaign"}
            </Button>
          </div>
        </CardFooter>
      </Card>
    </form>
  );
}
