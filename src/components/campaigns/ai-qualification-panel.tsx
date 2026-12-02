"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircleIcon,
  AlertTriangleIcon,
  Building2Icon,
  CheckCircle2Icon,
  ClockIcon,
  DownloadIcon,
  PauseIcon,
  PlayIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  ShieldCheckIcon,
  SquareIcon,
  UserCheckIcon,
  XCircleIcon,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { formatDurationSeconds, formatNumber } from "@/lib/format";
import { StatusBadge } from "@/components/campaigns/status-badge";
import type {
  CampaignMetricsDto,
  PipelineStageDto,
  ProcessingJobDto,
} from "@/types/campaign";
import type { PostFitStepResultDto } from "@/services/post-fit.service";
import type { QualificationStepResultDto } from "@/services/qualification.service";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";

const PIPELINE_STEPS: Array<{
  key: PipelineStageDto;
  label: string;
}> = [
  { key: "PREPROCESSING", label: "Preprocess" },
  { key: "PROMPT_GENERATION", label: "Prompts" },
  { key: "COMPANY_FIT", label: "Company Fit" },
  { key: "TITLE_FIT", label: "Title Fit" },
  { key: "POST_FIT", label: "Post-Fit" },
  { key: "FINALIZING", label: "Complete" },
];

const BATCH_SIZE_OPTIONS = [100, 150, 200, 250] as const;

function getStageLabel(stage: PipelineStageDto): string {
  switch (stage) {
    case "PREPROCESSING":
      return "Preprocessing";
    case "PROMPT_GENERATION":
      return "Prompt Generation";
    case "COMPANY_FIT":
      return "Company-Fit Scoring";
    case "TITLE_FIT":
      return "Title-Fit Scoring";
    case "POST_FIT":
      return "Post-Fit Validation";
    case "FINALIZING":
      return "Completed";
  }
}

function getEffectivePipelineStage(
  metrics: CampaignMetricsDto,
  hasPrompts: boolean,
  latestJob: ProcessingJobDto | null
): PipelineStageDto {
  if (latestJob && latestJob.status === "RUNNING") {
    return latestJob.currentStage;
  }
  if (metrics.remainingAfterPreprocessing === 0) return "PREPROCESSING";
  if (!hasPrompts) return "PROMPT_GENERATION";
  if (metrics.companyPendingCount > 0) return "COMPANY_FIT";
  if (metrics.titlePendingCount > 0) return "TITLE_FIT";
  if (metrics.postFitPendingCount > 0) return "POST_FIT";
  return "FINALIZING";
}

export function AiQualificationPanel({
  campaignId,
  hasPrompts,
  hasIcpContext,
  batchSize: initialBatchSize,
  metrics,
  latestJob,
  onOpenPrompts,
  onProgress,
}: {
  campaignId: string;
  hasPrompts: boolean;
  hasIcpContext: boolean;
  batchSize: number;
  metrics: CampaignMetricsDto;
  latestJob: ProcessingJobDto | null;
  onOpenPrompts?: () => void;
  onProgress: () => void;
}) {
  const [runningStage, setRunningStage] = useState<
    "COMPANY_FIT" | "TITLE_FIT" | "POST_FIT" | null
  >(null);
  const [jobMutating, setJobMutating] = useState(false);
  const [batchSizeOverride, setBatchSizeOverride] = useState<{
    base: number;
    value: string;
  } | null>(null);
  const selectedBatchSize =
    batchSizeOverride?.base === initialBatchSize
      ? batchSizeOverride.value
      : String(initialBatchSize);
  const [lastBatchNote, setLastBatchNote] = useState<string | null>(null);
  const stopRequestedRef = useRef(false);
  const onProgressRef = useRef(onProgress);
  useEffect(() => {
    onProgressRef.current = onProgress;
  }, [onProgress]);

  const validLeadCount = metrics.remainingAfterPreprocessing;
  const companyDoneCount =
    metrics.companyFitCount +
    metrics.companyNoFitCount +
    metrics.companyErrorCount;
  const companyPercent =
    validLeadCount > 0
      ? Math.min(100, Math.round((companyDoneCount / validLeadCount) * 100))
      : 0;

  const titleEligibleCount = metrics.companyFitCount;
  const titleDoneCount =
    metrics.titleFitCount + metrics.titleNoFitCount + metrics.titleErrorCount;
  const titlePercent =
    titleEligibleCount > 0
      ? Math.min(100, Math.round((titleDoneCount / titleEligibleCount) * 100))
      : 0;

  const postFitEligibleCount = metrics.titleFitCount;
  const postFitDoneCount =
    metrics.finalQualifiedLeads +
    metrics.personalEmailDrops +
    metrics.domainMismatchDrops;
  const postFitPercent =
    postFitEligibleCount > 0
      ? Math.min(
          100,
          Math.round((postFitDoneCount / postFitEligibleCount) * 100)
        )
      : 0;

  const totalPendingLeads =
    metrics.companyPendingCount +
    metrics.titlePendingCount +
    metrics.postFitPendingCount;
  const totalFailedLeads = metrics.companyErrorCount + metrics.titleErrorCount;
  const totalCompletedTerminal =
    metrics.companyNoFitCount +
    metrics.titleNoFitCount +
    metrics.personalEmailDrops +
    metrics.domainMismatchDrops +
    metrics.finalQualifiedLeads;

  const isBgRunning =
    latestJob?.status === "RUNNING" && !latestJob.isStale;
  const isBgPaused = latestJob?.status === "PAUSED";
  const isBgInterrupted =
    Boolean(latestJob?.isStale) ||
    (latestJob?.status === "FAILED" && totalPendingLeads > 0);
  const isAnyActive = isBgRunning || runningStage !== null;

  const currentStage = getEffectivePipelineStage(
    metrics,
    hasPrompts,
    latestJob
  );
  const activeStepIndex = PIPELINE_STEPS.findIndex(
    (s) => s.key === currentStage
  );
  const pipelineDonePercent =
    latestJob?.percentage ??
    (validLeadCount === 0
      ? 0
      : totalPendingLeads === 0 && totalFailedLeads === 0
        ? 100
        : Math.min(
            99,
            Math.round((totalCompletedTerminal / validLeadCount) * 100)
          ));

  // Dual-mode progress driver:
  // - On long-lived Node/Render workers, polls live state every 1.6s (atomic lock skips tick work)
  // - On Vercel Serverless (where in-memory background loops freeze after HTTP response), drives checkpointed batches safely under DB lock
  const activeRunningJobId = isBgRunning ? latestJob?.id ?? null : null;
  useEffect(() => {
    if (!activeRunningJobId) return;
    let active = true;

    async function driveOrPoll() {
      while (active) {
        try {
          const res = await apiFetch<{
            job: ProcessingJobDto;
            batchExecuted?: boolean;
          }>(`/api/campaigns/${campaignId}/jobs/${activeRunningJobId}`, {
            method: "PATCH",
            body: JSON.stringify({ action: "tick" }),
          });
          if (!active) break;
          onProgressRef.current();

          if (res.job.status !== "RUNNING" || res.job.isStale) {
            break;
          }

          await new Promise((r) =>
            setTimeout(r, res.batchExecuted ? 120 : 1600)
          );
        } catch {
          if (!active) break;
          onProgressRef.current();
          await new Promise((r) => setTimeout(r, 2500));
        }
      }
    }

    void driveOrPoll();
    return () => {
      active = false;
    };
  }, [activeRunningJobId, campaignId]);

  async function handleStartJob(retryErrors = false) {
    setJobMutating(true);
    try {
      const parsedBatch = Number(selectedBatchSize) || initialBatchSize;
      await apiFetch<{ job: ProcessingJobDto }>(
        `/api/campaigns/${campaignId}/jobs`,
        {
          method: "POST",
          body: JSON.stringify({
            batchSize: parsedBatch,
            retryErrors,
          }),
        }
      );
      toast.success(
        retryErrors
          ? "Background retry job started for failed records."
          : "Background qualification job started."
      );
      onProgress();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Unable to start background job."
      );
    } finally {
      setJobMutating(false);
    }
  }

  async function handleControlJob(
    action: "pause" | "resume" | "cancel" | "recover",
    retryErrors?: boolean
  ) {
    if (!latestJob) return;
    setJobMutating(true);
    try {
      const parsedBatch = Number(selectedBatchSize) || latestJob.batchSize;
      await apiFetch<{ job: ProcessingJobDto }>(
        `/api/campaigns/${campaignId}/jobs/${latestJob.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            action,
            batchSize: parsedBatch,
            ...(retryErrors !== undefined ? { retryErrors } : {}),
          }),
        }
      );

      const actionLabel =
        action === "pause"
          ? "Pause requested — job will checkpoint and pause cleanly."
          : action === "resume"
            ? "Job resumed from last checkpoint."
            : action === "recover"
              ? "Interrupted job recovered from last completed batch."
              : "Job cancelled cleanly; intermediate results preserved.";
      toast.success(actionLabel);
      onProgress();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : `Unable to ${action} job.`
      );
    } finally {
      setJobMutating(false);
    }
  }

  async function runStageLoop(
    stage: "COMPANY_FIT" | "TITLE_FIT",
    retryErrors = false
  ) {
    stopRequestedRef.current = false;
    setRunningStage(stage);
    setLastBatchNote(null);

    try {
      let keepGoing = true;
      let retryPass = retryErrors;

      while (keepGoing && !stopRequestedRef.current) {
        const res = await apiFetch<QualificationStepResultDto>(
          `/api/campaigns/${campaignId}/qualify`,
          {
            method: "POST",
            body: JSON.stringify({
              stage,
              limit: Number(selectedBatchSize) || initialBatchSize,
              retryErrors: retryPass,
            }),
          }
        );

        retryPass = false;
        onProgress();

        if (res.processedInBatch === 0) {
          keepGoing = false;
          break;
        }

        setLastBatchNote(
          `${stage === "COMPANY_FIT" ? "Company Fit" : "Title Fit"}: ${res.fitCountInBatch} fit, ${res.noFitCountInBatch} no-fit, ${res.errorCountInBatch} errors (${res.cachedHits} cached, ${res.apiCallsMade} API calls).`
        );

        if (res.remainingPending === 0) {
          keepGoing = false;
        }
      }

      if (stopRequestedRef.current) {
        toast.info("Stopped after current batch completed.");
      } else {
        toast.success(
          stage === "COMPANY_FIT"
            ? "Company-Fit classification complete."
            : "Title-Fit classification complete."
        );
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "AI qualification step failed."
      );
    } finally {
      setRunningStage(null);
    }
  }

  async function runPostFitLoop() {
    stopRequestedRef.current = false;
    setRunningStage("POST_FIT");
    setLastBatchNote(null);

    try {
      let keepGoing = true;
      while (keepGoing && !stopRequestedRef.current) {
        const res = await apiFetch<PostFitStepResultDto>(
          `/api/campaigns/${campaignId}/post-fit`,
          {
            method: "POST",
            body: JSON.stringify({
              limit: Number(selectedBatchSize) || initialBatchSize,
            }),
          }
        );

        onProgress();

        if (res.processedInBatch === 0 || res.remainingPending === 0) {
          keepGoing = false;
        }

        setLastBatchNote(
          `Post-Fit checks: ${res.qualifiedInBatch} qualified, ${res.personalEmailDropsInBatch} personal email drops, ${res.domainMismatchDropsInBatch} domain mismatch drops.`
        );
      }

      if (stopRequestedRef.current) {
        toast.info("Stopped after current post-fit batch completed.");
      } else {
        toast.success("Post-fit validation & data cleaning complete.");
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Post-fit validation failed."
      );
    } finally {
      setRunningStage(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Persistent Background Pipeline Control Center */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-base">
              Background Qualification Pipeline
            </CardTitle>
            {latestJob && (
              <StatusBadge
                status={latestJob.isStale ? "FAILED" : latestJob.status}
              />
            )}
            <Badge variant="outline" className="font-mono text-xs">
              Stage: {getStageLabel(currentStage)}
            </Badge>
          </div>
          <CardDescription>
            Automated batch orchestration across prompt check, Company Fit,
            Title Fit, and Post-Fit data hygiene with atomic checkpoints and
            crash recovery.
          </CardDescription>
          <CardAction>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={selectedBatchSize}
                onValueChange={(value) =>
                  setBatchSizeOverride({ base: initialBatchSize, value })
                }
                disabled={jobMutating || isBgRunning}
              >
                <SelectTrigger
                  className="h-8 w-36 text-xs"
                  aria-label="Job batch size"
                >
                  <SelectValue placeholder="Batch Size" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {BATCH_SIZE_OPTIONS.map((size) => (
                      <SelectItem key={size} value={String(size)}>
                        Batch: {size} leads
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>

              {isBgRunning && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={jobMutating || latestJob?.pauseRequested}
                    onClick={() => void handleControlJob("pause")}
                  >
                    <PauseIcon data-icon="inline-start" />
                    {latestJob?.pauseRequested ? "Pausing..." : "Pause"}
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={jobMutating}
                    onClick={() => void handleControlJob("cancel")}
                  >
                    <XCircleIcon data-icon="inline-start" />
                    Cancel
                  </Button>
                </>
              )}

              {isBgPaused && (
                <>
                  <Button
                    size="sm"
                    disabled={jobMutating}
                    onClick={() => void handleControlJob("resume")}
                  >
                    <PlayIcon data-icon="inline-start" />
                    Resume Job
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={jobMutating}
                    onClick={() => void handleControlJob("cancel")}
                  >
                    <XCircleIcon data-icon="inline-start" />
                    Cancel
                  </Button>
                </>
              )}

              {isBgInterrupted && latestJob && (
                <>
                  <Button
                    size="sm"
                    disabled={jobMutating}
                    onClick={() => void handleControlJob("recover")}
                  >
                    <RotateCcwIcon data-icon="inline-start" />
                    Recover Interrupted Job
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={jobMutating}
                    onClick={() => void handleControlJob("cancel")}
                  >
                    Cancel
                  </Button>
                </>
              )}

              {!isBgRunning && !isBgPaused && !isBgInterrupted && (
                <>
                  {totalFailedLeads > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={jobMutating || runningStage !== null}
                      onClick={() => void handleStartJob(true)}
                    >
                      <RefreshCwIcon data-icon="inline-start" />
                      Retry Failed ({formatNumber(totalFailedLeads)})
                    </Button>
                  )}
                  <Button
                    size="sm"
                    disabled={
                      jobMutating ||
                      runningStage !== null ||
                      validLeadCount === 0 ||
                      !hasIcpContext ||
                      totalPendingLeads === 0
                    }
                    onClick={() => void handleStartJob(false)}
                  >
                    <PlayIcon data-icon="inline-start" />
                    {totalPendingLeads === 0 && validLeadCount > 0
                      ? "Pipeline Complete"
                      : "Start Full Pipeline"}
                  </Button>
                </>
              )}
            </div>
          </CardAction>
        </CardHeader>

        <CardContent className="flex flex-col gap-5">
          {isBgInterrupted && (
            <Alert className="border-amber-200 bg-amber-50/70 text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              <AlertTriangleIcon className="text-amber-600" />
              <AlertTitle>Interrupted Background Job Detected</AlertTitle>
              <AlertDescription className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  The worker heartbeat stopped after batch{" "}
                  {latestJob?.completedBatches ?? 0} (row #
                  {formatNumber(latestJob?.lastLeadRow ?? 0)}). Committed
                  classifications are preserved — recover safely without
                  duplicate API calls.
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={jobMutating}
                  onClick={() => void handleControlJob("recover")}
                >
                  <RotateCcwIcon data-icon="inline-start" />
                  Recover Now
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {/* Stage Stepper */}
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {PIPELINE_STEPS.map((step, index) => {
              const isDone =
                index < activeStepIndex ||
                (currentStage === "FINALIZING" && totalPendingLeads === 0);
              const isCurrent = index === activeStepIndex && !isDone;
              return (
                <div
                  key={step.key}
                  className={`flex items-center gap-2 rounded-md border px-2.5 py-2 text-xs ${
                    isCurrent
                      ? "border-primary bg-primary/5 font-medium text-foreground"
                      : isDone
                        ? "border-emerald-200 bg-emerald-50/60 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300"
                        : "border-border text-muted-foreground"
                  }`}
                >
                  {isDone ? (
                    <CheckCircle2Icon className="size-3.5 shrink-0 text-emerald-600" />
                  ) : isCurrent && isBgRunning ? (
                    <Spinner className="size-3.5 shrink-0" />
                  ) : (
                    <span className="flex size-4 shrink-0 items-center justify-center rounded-full border border-current text-[10px] tabular-nums">
                      {index + 1}
                    </span>
                  )}
                  <span className="truncate">{step.label}</span>
                </div>
              );
            })}
          </div>

          {/* Live Progress Bar & Metrics */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">
                {isBgRunning ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                    <Spinner className="size-3" />
                    Running batch #
                    {(latestJob?.completedBatches ?? 0) + 1} (
                    {getStageLabel(currentStage)})...
                  </span>
                ) : totalPendingLeads === 0 && validLeadCount > 0 ? (
                  "All valid leads finished qualification pipeline."
                ) : (
                  `Ready across ${formatNumber(validLeadCount)} valid leads`
                )}
              </span>
              <span className="font-mono font-semibold tabular-nums">
                {pipelineDonePercent}%
              </span>
            </div>
            <Progress value={pipelineDonePercent} />
          </div>

          {/* Job Telemetry Readout */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-md border border-border p-2.5">
              <span className="block text-[11px] text-muted-foreground">
                Completed Records
              </span>
              <span className="font-mono text-base font-semibold tabular-nums">
                {formatNumber(
                  latestJob
                    ? Math.max(latestJob.processedLeads, totalCompletedTerminal)
                    : totalCompletedTerminal
                )}
              </span>
            </div>

            <div className="rounded-md border border-border p-2.5">
              <span className="block text-[11px] text-muted-foreground">
                Pending Records
              </span>
              <span className="font-mono text-base font-semibold tabular-nums">
                {formatNumber(totalPendingLeads)}
              </span>
            </div>

            <div className="rounded-md border border-border p-2.5">
              <span className="block text-[11px] text-muted-foreground">
                Failed Records
              </span>
              <span
                className={`font-mono text-base font-semibold tabular-nums ${
                  totalFailedLeads > 0 ? "text-amber-700" : ""
                }`}
              >
                {formatNumber(totalFailedLeads)}
              </span>
            </div>

            <div className="rounded-md border border-border p-2.5">
              <span className="block text-[11px] text-muted-foreground">
                Completed Batches
              </span>
              <span className="font-mono text-base font-semibold tabular-nums">
                {formatNumber(latestJob?.completedBatches ?? 0)}
              </span>
            </div>

            <div className="rounded-md border border-border p-2.5">
              <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <ClockIcon className="size-3" />
                Est. Completion
              </span>
              <span className="font-mono text-sm font-medium tabular-nums">
                {latestJob?.estimatedSecondsRemaining !== null &&
                latestJob?.estimatedSecondsRemaining !== undefined
                  ? formatDurationSeconds(latestJob.estimatedSecondsRemaining)
                  : isBgRunning
                    ? "Measuring..."
                    : "—"}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Individual Stage Execution & Telemetry Cards */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Company Fit Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2Icon className="size-4 text-muted-foreground" />
              <span>1. Company-Fit Classification</span>
            </CardTitle>
            <CardDescription>
              Evaluates company description, industry, size, and location
              against your saved Company-Fit prompt.
            </CardDescription>
            <CardAction>
              {runningStage === "COMPANY_FIT" ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    stopRequestedRef.current = true;
                  }}
                >
                  <SquareIcon data-icon="inline-start" />
                  Stop
                </Button>
              ) : (
                <div className="flex items-center gap-1.5">
                  {metrics.companyErrorCount > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isAnyActive}
                      onClick={() => void runStageLoop("COMPANY_FIT", true)}
                    >
                      <RefreshCwIcon data-icon="inline-start" />
                      Retry Errors
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={
                      isAnyActive ||
                      validLeadCount === 0 ||
                      metrics.companyPendingCount === 0 ||
                      !hasPrompts
                    }
                    onClick={() => void runStageLoop("COMPANY_FIT", false)}
                  >
                    <PlayIcon data-icon="inline-start" />
                    {metrics.companyPendingCount === 0 && validLeadCount > 0
                      ? "Completed"
                      : "Step Stage"}
                  </Button>
                </div>
              )}
            </CardAction>
          </CardHeader>

          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">
                  {runningStage === "COMPANY_FIT" ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                      <Spinner className="size-3" />
                      Classifying companies...
                    </span>
                  ) : (
                    `Evaluated ${formatNumber(companyDoneCount)} of ${formatNumber(
                      validLeadCount
                    )} valid leads`
                  )}
                </span>
                <span className="font-mono font-medium tabular-nums">
                  {companyPercent}%
                </span>
              </div>
              <Progress value={companyPercent} />
            </div>

            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-md border border-border p-2">
                <span className="block font-mono text-lg font-semibold tabular-nums">
                  {formatNumber(metrics.companyFitCount)}
                </span>
                <Badge variant="success">Fit</Badge>
              </div>
              <div className="rounded-md border border-border p-2">
                <span className="block font-mono text-lg font-semibold tabular-nums">
                  {formatNumber(metrics.companyNoFitCount)}
                </span>
                <Badge variant="destructive">No Fit</Badge>
              </div>
              <div className="rounded-md border border-border p-2">
                <span className="block font-mono text-lg font-semibold tabular-nums">
                  {formatNumber(metrics.companyPendingCount)}
                </span>
                <Badge variant="outline">Pending</Badge>
              </div>
              <div className="rounded-md border border-border p-2">
                <span className="block font-mono text-lg font-semibold tabular-nums">
                  {formatNumber(metrics.companyErrorCount)}
                </span>
                <Badge
                  variant={metrics.companyErrorCount > 0 ? "warning" : "outline"}
                >
                  Errors
                </Badge>
              </div>
            </div>

            {!hasPrompts && validLeadCount > 0 && (
              <p className="text-xs text-muted-foreground">
                Prompts will be auto-generated on start, or{" "}
                <button
                  type="button"
                  onClick={onOpenPrompts}
                  className="font-medium text-foreground underline underline-offset-4"
                >
                  customize prompts first
                </button>
                .
              </p>
            )}
          </CardContent>
        </Card>

        {/* Title Fit Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserCheckIcon className="size-4 text-muted-foreground" />
              <span>2. Title-Fit Classification</span>
            </CardTitle>
            <CardDescription>
              Evaluates ONLY leads belonging to companies marked{" "}
              <code className="text-xs">fit</code> against your Title-Fit prompt.
            </CardDescription>
            <CardAction>
              {runningStage === "TITLE_FIT" ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    stopRequestedRef.current = true;
                  }}
                >
                  <SquareIcon data-icon="inline-start" />
                  Stop
                </Button>
              ) : (
                <div className="flex items-center gap-1.5">
                  {metrics.titleErrorCount > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isAnyActive}
                      onClick={() => void runStageLoop("TITLE_FIT", true)}
                    >
                      <RefreshCwIcon data-icon="inline-start" />
                      Retry Errors
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={
                      isAnyActive ||
                      titleEligibleCount === 0 ||
                      metrics.titlePendingCount === 0 ||
                      !hasPrompts
                    }
                    onClick={() => void runStageLoop("TITLE_FIT", false)}
                  >
                    <PlayIcon data-icon="inline-start" />
                    {metrics.titlePendingCount === 0 && titleEligibleCount > 0
                      ? "Completed"
                      : "Step Stage"}
                  </Button>
                </div>
              )}
            </CardAction>
          </CardHeader>

          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">
                  {runningStage === "TITLE_FIT" ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                      <Spinner className="size-3" />
                      Classifying job titles...
                    </span>
                  ) : (
                    `Processed ${formatNumber(titleDoneCount)} of ${formatNumber(
                      titleEligibleCount
                    )} company-fit leads`
                  )}
                </span>
                <span className="font-mono font-medium tabular-nums">
                  {titlePercent}%
                </span>
              </div>
              <Progress value={titlePercent} />
            </div>

            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-md border border-border p-2">
                <span className="block font-mono text-lg font-semibold tabular-nums">
                  {formatNumber(metrics.titleFitCount)}
                </span>
                <Badge variant="success">Fit</Badge>
              </div>
              <div className="rounded-md border border-border p-2">
                <span className="block font-mono text-lg font-semibold tabular-nums">
                  {formatNumber(metrics.titleNoFitCount)}
                </span>
                <Badge variant="destructive">No Fit</Badge>
              </div>
              <div className="rounded-md border border-border p-2">
                <span className="block font-mono text-lg font-semibold tabular-nums">
                  {formatNumber(metrics.titlePendingCount)}
                </span>
                <Badge variant="outline">Pending</Badge>
              </div>
              <div className="rounded-md border border-border p-2">
                <span className="block font-mono text-lg font-semibold tabular-nums">
                  {formatNumber(metrics.titleErrorCount)}
                </span>
                <Badge
                  variant={metrics.titleErrorCount > 0 ? "warning" : "outline"}
                >
                  Errors
                </Badge>
              </div>
            </div>

            {(metrics.companyErrorCount > 0 || metrics.titleErrorCount > 0) && (
              <div className="flex items-center gap-2 text-xs text-amber-700">
                <AlertCircleIcon className="size-3.5 shrink-0" />
                <span>
                  Failed AI evaluations are marked as Error (never no_fit) and
                  can be retried.
                </span>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Stage 3: Post-Fit Validation & Final Qualification */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheckIcon className="size-4 text-muted-foreground" />
            <span>3. Post-Fit Validation &amp; Final Cleaning</span>
          </CardTitle>
          <CardDescription>
            Applies personal email exclusion (with company-domain exception),
            email domain matching, person name cleaning, and company name
            cleaning.
          </CardDescription>
          <CardAction>
            <div className="flex flex-wrap items-center gap-2">
              {metrics.finalQualifiedLeads > 0 && (
                <>
                  <Button variant="outline" size="sm" asChild>
                    <Link href={`/campaigns/${campaignId}/qualified`}>
                      View Qualified Leads
                    </Link>
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <a href={`/api/campaigns/${campaignId}/export`}>
                      <DownloadIcon data-icon="inline-start" />
                      Export CSV
                    </a>
                  </Button>
                </>
              )}

              {runningStage === "POST_FIT" ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    stopRequestedRef.current = true;
                  }}
                >
                  <SquareIcon data-icon="inline-start" />
                  Stop
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={
                    isAnyActive ||
                    postFitEligibleCount === 0 ||
                    metrics.postFitPendingCount === 0
                  }
                  onClick={() => void runPostFitLoop()}
                >
                  <PlayIcon data-icon="inline-start" />
                  {metrics.postFitPendingCount === 0 && postFitEligibleCount > 0
                    ? "Completed"
                    : "Step Post-Fit"}
                </Button>
              )}
            </div>
          </CardAction>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">
                {runningStage === "POST_FIT" ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                    <Spinner className="size-3" />
                    Validating domains &amp; cleaning records...
                  </span>
                ) : (
                  `Validated ${formatNumber(postFitDoneCount)} of ${formatNumber(
                    postFitEligibleCount
                  )} company + title fit leads`
                )}
              </span>
              <span className="font-mono font-medium tabular-nums">
                {postFitPercent}%
              </span>
            </div>
            <Progress value={postFitPercent} />
          </div>

          <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
            <div className="rounded-md border border-border p-2.5">
              <span className="block font-mono text-lg font-semibold tabular-nums">
                {formatNumber(metrics.finalQualifiedLeads)}
              </span>
              <Badge variant="success">Final Qualified</Badge>
            </div>
            <div className="rounded-md border border-border p-2.5">
              <span className="block font-mono text-lg font-semibold tabular-nums">
                {formatNumber(metrics.personalEmailDrops)}
              </span>
              <Badge variant="warning">Personal Email Drops</Badge>
            </div>
            <div className="rounded-md border border-border p-2.5">
              <span className="block font-mono text-lg font-semibold tabular-nums">
                {formatNumber(metrics.domainMismatchDrops)}
              </span>
              <Badge variant="destructive">Domain Mismatch</Badge>
            </div>
            <div className="rounded-md border border-border p-2.5">
              <span className="block font-mono text-lg font-semibold tabular-nums">
                {formatNumber(metrics.postFitPendingCount)}
              </span>
              <Badge variant="outline">Pending Post-Fit</Badge>
            </div>
          </div>

          {lastBatchNote && (
            <p className="text-xs text-muted-foreground">{lastBatchNote}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
