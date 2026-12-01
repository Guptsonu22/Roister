"use client";

import { useCallback, useEffect, useState } from "react";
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
  UsersIcon,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { formatBytes, formatDateTime, formatNumber } from "@/lib/format";
import type { CampaignDetailDto } from "@/types/campaign";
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
import { Skeleton } from "@/components/ui/skeleton";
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

export function CampaignDetailClient({
  campaignId,
}: {
  campaignId: string;
}) {
  const router = useRouter();

  const [detail, setDetail] = useState<CampaignDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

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

  const breakdownRows = [
    { label: "Total imported leads", value: detail.metrics.totalImported },
    { label: "Blank email drops", value: detail.metrics.blankEmailDrops },
    {
      label: "Malformed email drops",
      value: detail.metrics.malformedEmailDrops,
    },
    {
      label: "Duplicate email drops",
      value: detail.metrics.duplicateEmailDrops,
    },
    {
      label: "Remaining after preprocessing",
      value: detail.metrics.remainingAfterPreprocessing,
    },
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
          <Button
            variant="destructive"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2Icon data-icon="inline-start" />
            Delete
          </Button>
        </div>
      </div>

      {/* Top KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Imported Leads</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {formatNumber(detail.metrics.totalImported)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Detected rows in uploaded CSV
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
              Company + title + post-fit verified
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Batch Size</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {formatNumber(detail.batchSize)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Leads per processing checkpoint
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Processing Status</CardDescription>
            <CardTitle className="flex items-center gap-2 text-base">
              <StatusBadge status={latestJob ? latestJob.status : detail.status} />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              {latestJob
                ? `Stage: ${latestJob.currentStage.replaceAll("_", " ")}`
                : "Awaiting ingestion & AI pipeline"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="overview" className="flex flex-col gap-4">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="prompts">Prompts</TabsTrigger>
          <TabsTrigger value="leads">Leads</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="flex flex-col gap-6">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Uploaded File Information */}
            <Card>
              <CardHeader>
                <CardTitle>Uploaded File Information</CardTitle>
                <CardDescription>
                  Source prospect CSV and Ideal Customer Profile PDF metadata.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="flex items-start justify-between gap-3 rounded-lg border border-border p-3.5">
                  <div className="flex items-start gap-3 min-w-0">
                    <FileSpreadsheetIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">
                        {detail.csvFileName || "No CSV uploaded"}
                      </p>
                      <p className="font-mono text-xs text-muted-foreground">
                        Size: {formatBytes(detail.csvFileSize)} &middot;{" "}
                        {formatNumber(detail.csvRowCount)} rows
                      </p>
                    </div>
                  </div>
                  <Badge variant={detail.csvFileName ? "success" : "outline"}>
                    {detail.csvFileName ? "Attached" : "Missing"}
                  </Badge>
                </div>

                <div className="flex items-start justify-between gap-3 rounded-lg border border-border p-3.5">
                  <div className="flex items-start gap-3 min-w-0">
                    <FileTextIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">
                        {detail.icpFileName || "No ICP PDF uploaded"}
                      </p>
                      <p className="font-mono text-xs text-muted-foreground">
                        Size: {formatBytes(detail.icpFileSize)} &middot;{" "}
                        {detail.icpExtracted
                          ? "Text extracted"
                          : "Extraction pending"}
                      </p>
                    </div>
                  </div>
                  <Badge variant={detail.icpFileName ? "success" : "outline"}>
                    {detail.icpFileName ? "Attached" : "Missing"}
                  </Badge>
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

            {/* Processing Breakdown */}
            <Card>
              <CardHeader>
                <CardTitle>Processing Breakdown</CardTitle>
                <CardDescription>
                  Database-backed qualification counts for this campaign.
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
                      {breakdownRows.map((row) => (
                        <TableRow key={row.label}>
                          <TableCell className="text-sm">{row.label}</TableCell>
                          <TableCell className="text-right font-mono tabular-nums">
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
        </TabsContent>

        <TabsContent value="prompts">
          <Card>
            <CardHeader>
              <CardTitle>ICP &amp; Qualification Prompts</CardTitle>
              <CardDescription>
                Auto-generated Company-Fit and Title-Fit prompts derived from
                your uploaded ICP PDF.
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
                      {detail.icpFileName
                        ? `${detail.icpFileName} is attached. PDF extraction and editable Company-Fit / Title-Fit prompt generation will run in Phases 3–4.`
                        : "Attach an ICP PDF to generate editable Company-Fit and Title-Fit prompts."}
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
              <CardTitle>Campaign Leads</CardTitle>
              <CardDescription>
                Server-side paginated prospect list, AI fit verdicts, and CSV
                export.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Empty className="border border-dashed py-12">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <UsersIcon />
                  </EmptyMedia>
                  <EmptyTitle>
                    {detail.metrics.totalImported > 0
                      ? `${formatNumber(detail.metrics.totalImported)} CSV rows ready for ingestion`
                      : "No leads ingested yet"}
                  </EmptyTitle>
                  <EmptyDescription>
                    Streaming CSV row ingestion, preprocessing, AI fit scoring,
                    and qualified CSV export will activate in Phases 3–6.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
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
