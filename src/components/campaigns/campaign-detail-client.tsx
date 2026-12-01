"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ActivityIcon,
  AlertCircleIcon,
  ArrowLeftIcon,
  CheckCircle2Icon,
  FileSpreadsheetIcon,
  FileTextIcon,
  LayersIcon,
  PencilIcon,
  RefreshCwIcon,
  SparklesIcon,
  Trash2Icon,
  UploadCloudIcon,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { streamCsvFileInChunks } from "@/lib/csv/browser-stream-chunker";
import { formatBytes, formatDateTime, formatNumber } from "@/lib/format";
import type {
  CampaignDetailDto,
  IcpBasicSummaryDto,
} from "@/types/campaign";
import type { IcpUploadResultDto } from "@/services/import.service";
import { CampaignErrorsList } from "@/components/campaigns/campaign-errors-list";
import { CampaignLeadsPreview } from "@/components/campaigns/campaign-leads-preview";
import { DeleteCampaignDialog } from "@/components/campaigns/delete-campaign-dialog";
import { EditCampaignDialog } from "@/components/campaigns/edit-campaign-dialog";
import { StatusBadge } from "@/components/campaigns/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

function DetailSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-14 w-full rounded-xl" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
      <Skeleton className="h-72 w-full rounded-xl" />
    </div>
  );
}

function getIcpBadge(status: CampaignDetailDto["icpExtractionStatus"]) {
  switch (status) {
    case "EXTRACTED":
      return <Badge variant="success">Extracted</Badge>;
    case "SCANNED_OR_EMPTY":
      return <Badge variant="warning">Scanned / Empty</Badge>;
    case "FAILED":
      return <Badge variant="destructive">Extraction Failed</Badge>;
    default:
      return <Badge variant="outline">Not Uploaded</Badge>;
  }
}

export function CampaignDetailClient({
  campaignId,
}: {
  campaignId: string;
}) {
  const router = useRouter();
  const csvReuploadRef = useRef<HTMLInputElement>(null);
  const pdfReuploadRef = useRef<HTMLInputElement>(null);

  const [detail, setDetail] = useState<CampaignDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const [uploadingCsv, setUploadingCsv] = useState(false);
  const [csvUploadProgress, setCsvUploadProgress] = useState(0);
  const [uploadingPdf, setUploadingPdf] = useState(false);

  const reloadDetail = useCallback(() => {
    setLoading(true);
    setError(null);
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!campaignId) return;
    let active = true;

    apiFetch<CampaignDetailDto>(`/api/campaigns/${campaignId}`, {
      cache: "no-store",
    })
      .then((data) => {
        if (!active) return;
        setDetail(data);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load campaign details."
        );
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [campaignId, refreshTick]);

  async function handleLateCsvUpload(file: File | undefined) {
    if (!file || !detail) return;
    if (!file.name.toLowerCase().endsWith(".csv") || file.size === 0) {
      toast.error("Please select a valid non-empty .csv file.");
      return;
    }

    setUploadingCsv(true);
    setCsvUploadProgress(10);
    const importSessionId = crypto.randomUUID();

    try {
      await streamCsvFileInChunks(file, {
        maxRowsPerChunk: 300,
        maxCharsPerChunk: 380_000,
        onChunk: async (chunk) => {
          await apiFetch(`/api/campaigns/${detail.id}/upload-csv`, {
            method: "POST",
            body: JSON.stringify({
              importSessionId,
              chunkIndex: chunk.chunkIndex,
              isLastChunk: chunk.isLastChunk,
              startRowNumber: chunk.startRowNumber,
              csvFileName: file.name,
              csvFileSize: file.size,
              csvChunk: chunk.csvChunk,
            }),
          });
          if (chunk.totalBytes > 0) {
            setCsvUploadProgress(
              Math.min(
                98,
                Math.round((chunk.bytesRead / chunk.totalBytes) * 90) + 10
              )
            );
          }
        },
      });

      toast.success("CSV imported and preprocessed.");
      reloadDetail();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to import CSV file."
      );
    } finally {
      setUploadingCsv(false);
      setCsvUploadProgress(0);
      if (csvReuploadRef.current) csvReuploadRef.current.value = "";
    }
  }

  async function handleLatePdfUpload(file: File | undefined) {
    if (!file || !detail) return;
    if (!file.name.toLowerCase().endsWith(".pdf") || file.size === 0) {
      toast.error("Please select a valid non-empty .pdf file.");
      return;
    }

    setUploadingPdf(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await apiFetch<IcpUploadResultDto>(
        `/api/campaigns/${detail.id}/upload-icp`,
        {
          method: "POST",
          body: form,
        }
      );

      if (res.icpExtractionStatus === "EXTRACTED") {
        toast.success("ICP PDF text extracted successfully.");
      } else {
        toast.warning(
          res.icpExtractionError ?? "ICP PDF extraction completed with warnings."
        );
      }
      reloadDetail();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to extract ICP PDF."
      );
    } finally {
      setUploadingPdf(false);
      if (pdfReuploadRef.current) pdfReuploadRef.current.value = "";
    }
  }

  if (loading) {
    return <DetailSkeleton />;
  }

  if (error || !detail) {
    return (
      <div className="flex flex-col gap-4">
        <Button variant="outline" size="sm" className="w-fit" asChild>
          <Link href="/campaigns">
            <ArrowLeftIcon data-icon="inline-start" />
            Back to Campaigns
          </Link>
        </Button>

        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Unable to load campaign</AlertTitle>
          <AlertDescription className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span>{error ?? "Campaign could not be found."}</span>
            <Button variant="outline" size="sm" onClick={reloadDetail}>
              <RefreshCwIcon data-icon="inline-start" />
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const latestJob = detail.jobs[0] ?? null;
  const icpSummary = detail.icpSummaryJson as IcpBasicSummaryDto | null;

  const importReportingRows = [
    { label: "Total imported", value: detail.metrics.totalImported },
    { label: "Blank email drops", value: detail.metrics.blankEmailDrops },
    {
      label: "Malformed email drops",
      value: detail.metrics.malformedEmailDrops,
    },
    {
      label: "Duplicate email drops",
      value: detail.metrics.duplicateEmailDrops,
    },
    { label: "Parsing errors", value: detail.metrics.parseErrors },
    {
      label: "Remaining leads (valid)",
      value: detail.metrics.remainingAfterPreprocessing,
      bold: true,
    },
  ];

  const qualificationRows = [
    { label: "Company fit count", value: detail.metrics.companyFitCount },
    { label: "Company no-fit count", value: detail.metrics.companyNoFitCount },
    { label: "Title fit count", value: detail.metrics.titleFitCount },
    { label: "Title no-fit count", value: detail.metrics.titleNoFitCount },
    { label: "Personal email drops", value: detail.metrics.personalEmailDrops },
    {
      label: "Domain mismatch drops",
      value: detail.metrics.domainMismatchDrops,
    },
    {
      label: "Final qualified leads",
      value: detail.metrics.finalQualifiedLeads,
      bold: true,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-2">
          <Link
            href="/campaigns"
            className="inline-flex w-fit items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeftIcon className="size-3.5" />
            <span>Back to Campaigns</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight">
              {detail.name}
            </h1>
            <StatusBadge status={detail.status} />
          </div>

          <p className="max-w-2xl text-sm text-muted-foreground">
            {detail.segmentDescription || "No segment description specified."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setEditOpen(true)}>
            <PencilIcon data-icon="inline-start" />
            Edit
          </Button>
          <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
            <Trash2Icon data-icon="inline-start" />
            Delete
          </Button>
        </div>
      </div>

      {/* Top KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Imported</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {formatNumber(detail.metrics.totalImported)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              {formatNumber(detail.metrics.remainingAfterPreprocessing)} valid
              after preprocessing
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Preprocessing Drops</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {formatNumber(
                detail.metrics.blankEmailDrops +
                  detail.metrics.malformedEmailDrops +
                  detail.metrics.duplicateEmailDrops
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Blank, malformed &amp; duplicate emails
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Qualified Leads</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {formatNumber(detail.metrics.finalQualifiedLeads)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Batch size: {formatNumber(detail.batchSize)} leads
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Processing Status</CardDescription>
            <CardTitle className="flex items-center gap-2 text-base">
              <StatusBadge
                status={latestJob ? latestJob.status : detail.status}
              />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              {latestJob
                ? `Stage: ${latestJob.currentStage.replaceAll("_", " ")}`
                : detail.importStatus === "COMPLETED"
                  ? "Preprocessed & ready for AI pipeline"
                  : "Awaiting CSV import"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="overview" className="flex flex-col gap-4">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="prompts">Prompts</TabsTrigger>
          <TabsTrigger value="leads">
            Leads ({formatNumber(detail.metrics.totalImported)})
          </TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
          <TabsTrigger value="errors">
            Errors ({formatNumber(detail.errorCount)})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="flex flex-col gap-6">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Uploaded File & ICP Information */}
            <Card>
              <CardHeader>
                <CardTitle>Uploaded Files &amp; ICP Extraction</CardTitle>
                <CardDescription>
                  CSV ingestion status, detected headers, and PDF text
                  extraction.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <input
                  ref={csvReuploadRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="sr-only"
                  onChange={(e) => void handleLateCsvUpload(e.target.files?.[0])}
                />
                <input
                  ref={pdfReuploadRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  className="sr-only"
                  onChange={(e) => void handleLatePdfUpload(e.target.files?.[0])}
                />

                {/* CSV Box */}
                <div className="flex flex-col gap-2 rounded-lg border border-border p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <FileSpreadsheetIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">
                          {detail.csvFileName || "No CSV uploaded"}
                        </p>
                        <p className="font-mono text-xs text-muted-foreground">
                          Size: {formatBytes(detail.csvFileSize)} &middot;{" "}
                          {formatNumber(detail.metrics.totalImported)} rows
                        </p>
                      </div>
                    </div>
                    <Badge
                      variant={
                        detail.importStatus === "COMPLETED"
                          ? "success"
                          : detail.importStatus === "IN_PROGRESS"
                            ? "info"
                            : "outline"
                      }
                    >
                      {detail.importStatus.replaceAll("_", " ")}
                    </Badge>
                  </div>

                  {detail.csvHeaders.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {detail.csvHeaders.slice(0, 8).map((header) => (
                        <Badge key={header} variant="outline">
                          {header}
                        </Badge>
                      ))}
                      {detail.csvHeaders.length > 8 && (
                        <Badge variant="secondary">
                          +{detail.csvHeaders.length - 8} headers
                        </Badge>
                      )}
                    </div>
                  )}

                  {detail.importStatus === "NOT_STARTED" && (
                    <div className="pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={uploadingCsv}
                        onClick={() => csvReuploadRef.current?.click()}
                      >
                        {uploadingCsv ? (
                          <Spinner data-icon="inline-start" />
                        ) : (
                          <UploadCloudIcon data-icon="inline-start" />
                        )}
                        {uploadingCsv ? "Uploading..." : "Upload Leads CSV"}
                      </Button>
                      {uploadingCsv && (
                        <Progress
                          value={csvUploadProgress}
                          className="mt-2"
                        />
                      )}
                    </div>
                  )}
                </div>

                {/* ICP PDF Box */}
                <div className="flex flex-col gap-2 rounded-lg border border-border p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <FileTextIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">
                          {detail.icpFileName || "No ICP PDF uploaded"}
                        </p>
                        <p className="font-mono text-xs text-muted-foreground">
                          Size: {formatBytes(detail.icpFileSize)}
                          {icpSummary?.numPages
                            ? ` • ${icpSummary.numPages} pages • ${formatNumber(icpSummary.wordCount ?? 0)} words`
                            : ""}
                        </p>
                      </div>
                    </div>
                    {getIcpBadge(detail.icpExtractionStatus)}
                  </div>

                  {detail.icpExtractionError && (
                    <Alert variant="destructive" className="mt-1">
                      <AlertCircleIcon />
                      <AlertTitle>ICP Extraction Issue</AlertTitle>
                      <AlertDescription>
                        {detail.icpExtractionError}
                      </AlertDescription>
                    </Alert>
                  )}

                  {detail.icpRawText && (
                    <pre className="max-h-40 overflow-y-auto rounded-md bg-muted/50 p-2.5 font-mono text-xs whitespace-pre-wrap text-muted-foreground">
                      {detail.icpRawText.slice(0, 900)}
                      {detail.icpRawText.length > 900 ? "..." : ""}
                    </pre>
                  )}

                  {detail.icpExtractionStatus !== "EXTRACTED" && (
                    <div className="pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={uploadingPdf}
                        onClick={() => pdfReuploadRef.current?.click()}
                      >
                        {uploadingPdf ? (
                          <Spinner data-icon="inline-start" />
                        ) : (
                          <UploadCloudIcon data-icon="inline-start" />
                        )}
                        {uploadingPdf
                          ? "Extracting PDF..."
                          : detail.icpFileName
                            ? "Replace ICP PDF"
                            : "Upload ICP PDF"}
                      </Button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1 text-xs text-muted-foreground">
                  <div>
                    <span className="block font-medium text-foreground">
                      Created
                    </span>
                    {formatDateTime(detail.createdAt)}
                  </div>
                  <div>
                    <span className="block font-medium text-foreground">
                      Last Updated
                    </span>
                    {formatDateTime(detail.updatedAt)}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Import & Qualification Reporting Breakdown */}
            <div className="flex flex-col gap-6">
              <Card>
                <CardHeader>
                  <CardTitle>Import &amp; Preprocessing Reporting</CardTitle>
                  <CardDescription>
                    Real-time counts from PostgreSQL lead ingestion and
                    deduplication.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="rounded-lg border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Metric</TableHead>
                          <TableHead className="text-right">Count</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {importReportingRows.map((row) => (
                          <TableRow key={row.label}>
                            <TableCell
                              className={
                                row.bold ? "text-sm font-semibold" : "text-sm"
                              }
                            >
                              {row.label}
                            </TableCell>
                            <TableCell
                              className={`text-right font-mono tabular-nums ${
                                row.bold ? "font-semibold" : ""
                              }`}
                            >
                              {formatNumber(row.value)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>AI &amp; Post-Fit Summary</CardTitle>
                  <CardDescription>
                    Populated when Company Fit, Title Fit, and Post-Fit stages
                    run in Phases 4–5.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="rounded-lg border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Stage Metric</TableHead>
                          <TableHead className="text-right">Count</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {qualificationRows.map((row) => (
                          <TableRow key={row.label}>
                            <TableCell
                              className={
                                row.bold ? "text-sm font-semibold" : "text-sm"
                              }
                            >
                              {row.label}
                            </TableCell>
                            <TableCell
                              className={`text-right font-mono tabular-nums ${
                                row.bold ? "font-semibold" : ""
                              }`}
                            >
                              {formatNumber(row.value)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="prompts">
          <Card>
            <CardHeader>
              <CardTitle>ICP &amp; Qualification Prompts</CardTitle>
              <CardDescription>
                Auto-generated Company-Fit and Title-Fit prompts derived from
                your extracted ICP text.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {detail.prompts.length === 0 ? (
                <Empty className="border border-dashed py-12">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <SparklesIcon />
                    </EmptyMedia>
                    <EmptyTitle>Prompt generation activates in Phase 4</EmptyTitle>
                    <EmptyDescription>
                      {detail.icpExtractionStatus === "EXTRACTED"
                        ? `Extracted ${formatNumber(
                            icpSummary?.wordCount ?? 0
                          )} words from ${detail.icpFileName}. Editable Company-Fit and Title-Fit prompt generation runs in Phase 4.`
                        : "Upload a readable text-based ICP PDF to generate editable prompts."}
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <div className="flex flex-col gap-4">
                  {detail.prompts.map((prompt) => (
                    <div
                      key={prompt.id}
                      className="rounded-lg border border-border p-4"
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-sm font-semibold">
                          {prompt.type === "COMPANY_FIT"
                            ? "Company-Fit Prompt"
                            : "Title-Fit Prompt"}
                        </span>
                        <Badge variant="secondary">v{prompt.version}</Badge>
                      </div>
                      <pre className="whitespace-pre-wrap font-mono text-xs text-muted-foreground">
                        {prompt.promptText}
                      </pre>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="leads">
          <Card>
            <CardHeader>
              <CardTitle>Preprocessed Campaign Leads</CardTitle>
              <CardDescription>
                Inspect valid leads and dropped rows with exact preprocessing
                drop reasons.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <CampaignLeadsPreview campaignId={detail.id} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="activity">
          <Card>
            <CardHeader>
              <CardTitle>Campaign Activity &amp; Jobs</CardTitle>
              <CardDescription>
                Processing job history and campaign lifecycle events stored in
                PostgreSQL.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {detail.jobs.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Job ID</TableHead>
                        <TableHead>Stage</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Progress</TableHead>
                        <TableHead>Created</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {detail.jobs.map((job) => (
                        <TableRow key={job.id}>
                          <TableCell className="font-mono text-xs">
                            {job.id}
                          </TableCell>
                          <TableCell>
                            {job.currentStage.replaceAll("_", " ")}
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={job.status} />
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums">
                            {formatNumber(job.processedLeads)} /{" "}
                            {formatNumber(job.totalLeads)}
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {formatDateTime(job.createdAt)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}

              {detail.activity.length === 0 ? (
                <Empty className="border border-dashed py-10">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <ActivityIcon />
                    </EmptyMedia>
                    <EmptyTitle>No activity events</EmptyTitle>
                    <EmptyDescription>
                      Processing batch progress and status transitions will
                      appear here.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <div className="flex flex-col gap-3">
                  {detail.activity.map((event) => (
                    <div
                      key={event.id}
                      className="flex items-start justify-between gap-4 rounded-lg border border-border p-3.5"
                    >
                      <div className="flex items-start gap-3">
                        {event.kind === "CAMPAIGN_CREATED" ? (
                          <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                        ) : (
                          <LayersIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                        )}
                        <div className="flex flex-col gap-0.5">
                          <span className="text-sm font-medium">
                            {event.title}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {event.description}
                          </span>
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <StatusBadge status={event.status} />
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {formatDateTime(event.timestamp)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="errors">
          <Card>
            <CardHeader>
              <CardTitle>Import &amp; Processing Errors</CardTitle>
              <CardDescription>
                Malformed CSV rows and PDF extraction diagnostics logged without
                halting campaign import.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <CampaignErrorsList campaignId={detail.id} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <EditCampaignDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        campaign={detail}
        onSaved={reloadDetail}
      />

      <DeleteCampaignDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        campaign={detail}
        onDeleted={() => router.push("/campaigns")}
      />
    </div>
  );
}
