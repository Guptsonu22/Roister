"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ActivityIcon,
  AlertCircleIcon,
  ArrowRightIcon,
  CheckCircle2Icon,
  FolderKanbanIcon,
  Loader2Icon,
  PlusIcon,
  RefreshCwIcon,
  UsersIcon,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import {
  formatDate,
  formatDateTime,
  formatDurationSeconds,
  formatNumber,
} from "@/lib/format";
import type { DashboardSummaryDto } from "@/types/campaign";
import { PipelineBreakdownCard } from "@/components/campaigns/pipeline-breakdown-card";
import { StatusBadge } from "@/components/campaigns/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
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

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-28 w-full rounded-xl" />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-80 w-full rounded-xl lg:col-span-2" />
        <Skeleton className="h-80 w-full rounded-xl" />
      </div>
    </div>
  );
}

export function DashboardClient() {
  const [data, setData] = useState<DashboardSummaryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;

    apiFetch<DashboardSummaryDto>("/api/dashboard", { cache: "no-store" })
      .then((summary) => {
        if (!active) return;
        setData(summary);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load dashboard metrics."
        );
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshTick]);

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (error || !data) {
    return (
      <Alert variant="destructive">
        <AlertCircleIcon />
        <AlertTitle>Unable to load dashboard</AlertTitle>
        <AlertDescription className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span>
            {error ??
              "Check your PostgreSQL connection in Settings and try again."}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={retryLoad}>
              <RefreshCwIcon data-icon="inline-start" />
              Retry
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/settings">View System Status</Link>
            </Button>
          </div>
        </AlertDescription>
      </Alert>
    );
  }

  const { stats, pipelineMetrics, activeJobs, recentCampaigns, activity } = data;
  const qualificationRate =
    stats.totalImportedLeads > 0
      ? ((stats.totalQualifiedLeads / stats.totalImportedLeads) * 100).toFixed(
          1
        )
      : "0.0";

  return (
    <div className="flex flex-col gap-6">
      {/* KPI cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Campaigns</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {formatNumber(stats.totalCampaigns)}
            </CardTitle>
            <CardAction>
              <FolderKanbanIcon className="size-4 text-muted-foreground" />
            </CardAction>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Active and archived qualification lists
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Imported Leads</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {formatNumber(stats.totalImportedLeads)}
            </CardTitle>
            <CardAction>
              <UsersIcon className="size-4 text-muted-foreground" />
            </CardAction>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Total prospect rows across uploaded CSVs
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Qualified Leads</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {formatNumber(stats.totalQualifiedLeads)}
            </CardTitle>
            <CardAction>
              <CheckCircle2Icon className="size-4 text-muted-foreground" />
            </CardAction>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground tabular-nums">
              {qualificationRate}% overall qualification yield
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Processing Campaigns</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {formatNumber(stats.processingCampaigns)}
            </CardTitle>
            <CardAction>
              <Loader2Icon className="size-4 text-muted-foreground" />
            </CardAction>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Currently executing qualification batches
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Active & Resumable Background Jobs */}
      {activeJobs.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Active &amp; Resumable Background Jobs</CardTitle>
            <CardDescription>
              Persistent jobs currently running, paused, or ready for recovery.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2">
            {activeJobs.map((job) => (
              <div
                key={job.id}
                className="flex flex-col gap-2.5 rounded-lg border border-border p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`/campaigns/${job.campaignId}`}
                      className="block truncate text-sm font-medium hover:underline"
                    >
                      {job.campaignName}
                    </Link>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      Stage: {job.currentStage.replaceAll("_", " ")} &middot;{" "}
                      {formatNumber(job.completedBatches)} batches
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {job.isStale && <Badge variant="warning">Interrupted</Badge>}
                    <StatusBadge status={job.isStale ? "FAILED" : job.status} />
                  </div>
                </div>

                <Progress value={job.percentage} />

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                  <span>
                    {job.percentage}% &middot;{" "}
                    {formatNumber(job.processedLeads)} done &middot;{" "}
                    {formatNumber(job.pendingLeads)} pending
                    {job.failedLeads > 0
                      ? ` • ${formatNumber(job.failedLeads)} failed`
                      : ""}
                  </span>
                  <span>
                    {job.estimatedSecondsRemaining !== null
                      ? `ETA ${formatDurationSeconds(job.estimatedSecondsRemaining)}`
                      : job.isStale
                        ? "Needs recovery"
                        : "—"}
                  </span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Global Processing Funnel & 12-Metric Breakdown */}
      <PipelineBreakdownCard
        metrics={pipelineMetrics}
        title="Global Processing Pipeline & Funnel Breakdown"
        description="Aggregate conversion and exclusion metrics across all campaigns."
      />

      {/* Recent Campaigns + Activity Overview */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Recent Campaigns</CardTitle>
            <CardDescription>
              Latest lead qualification campaigns sorted by creation date.
            </CardDescription>
            <CardAction>
              <Button variant="outline" size="sm" asChild>
                <Link href="/campaigns">
                  View All
                  <ArrowRightIcon data-icon="inline-end" />
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            {recentCampaigns.length === 0 ? (
              <Empty className="border border-dashed py-10">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <FolderKanbanIcon />
                  </EmptyMedia>
                  <EmptyTitle>No campaigns yet</EmptyTitle>
                  <EmptyDescription>
                    Create your first campaign by uploading a leads CSV and an
                    Ideal Customer Profile (ICP) PDF.
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button asChild>
                    <Link href="/campaigns/new">
                      <PlusIcon data-icon="inline-start" />
                      Create Campaign
                    </Link>
                  </Button>
                </EmptyContent>
              </Empty>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Campaign</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Imported</TableHead>
                      <TableHead className="text-right">Qualified</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {recentCampaigns.map((campaign) => (
                      <TableRow key={campaign.id}>
                        <TableCell className="max-w-[220px]">
                          <Link
                            href={`/campaigns/${campaign.id}`}
                            className="block truncate font-medium hover:underline"
                          >
                            {campaign.name}
                          </Link>
                          {campaign.csvFileName && (
                            <span className="block truncate font-mono text-xs text-muted-foreground">
                              {campaign.csvFileName}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={campaign.status} />
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          {formatNumber(campaign.importedLeadCount)}
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          {formatNumber(campaign.qualifiedLeadCount)}
                        </TableCell>
                        <TableCell className="text-muted-foreground whitespace-nowrap">
                          {formatDate(campaign.createdAt)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="sm" asChild>
                            <Link href={`/campaigns/${campaign.id}`}>Open</Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Activity Overview</CardTitle>
            <CardDescription>
              Recent campaign creations and batch job events.
            </CardDescription>
            <CardAction>
              <ActivityIcon className="size-4 text-muted-foreground" />
            </CardAction>
          </CardHeader>
          <CardContent>
            {activity.length === 0 ? (
              <Empty className="border border-dashed py-10">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <ActivityIcon />
                  </EmptyMedia>
                  <EmptyTitle>No activity recorded</EmptyTitle>
                  <EmptyDescription>
                    Campaign milestones and batch job updates will appear here
                    automatically.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <div className="flex flex-col gap-4">
                {activity.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col gap-1.5 border-b border-border pb-3 last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/campaigns/${item.campaignId}`}
                        className="truncate text-sm font-medium hover:underline"
                      >
                        {item.campaignName}
                      </Link>
                      <StatusBadge status={item.status} />
                    </div>
                    <p className="text-xs font-medium text-foreground">
                      {item.title}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {item.description}
                    </p>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {formatDateTime(item.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
