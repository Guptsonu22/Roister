import type { PipelineStage, ProcessingJob } from "@prisma/client";
import type { CampaignMetricsDto, ProcessingJobDto } from "@/types/campaign";

export function getStaleTimeoutMs(): number {
  const raw = Number(process.env.STALE_JOB_TIMEOUT_SECONDS);
  const seconds = Number.isFinite(raw) ? Math.min(3600, Math.max(15, raw)) : 60;
  return seconds * 1000;
}

export function isWorkerActiveInProcess(jobId: string): boolean {
  const g = globalThis as unknown as {
    __roisterJobWorkers?: Map<string, Promise<void>>;
  };
  return Boolean(g.__roisterJobWorkers?.has(jobId));
}

export function isJobStale(
  job: Pick<ProcessingJob, "status" | "heartbeatAt" | "updatedAt">,
  nowMs = Date.now(),
  staleTimeoutMs = getStaleTimeoutMs()
): boolean {
  if (job.status !== "RUNNING") return false;
  const lastBeat = (job.heartbeatAt ?? job.updatedAt).getTime();
  return nowMs - lastBeat > staleTimeoutMs;
}

export function computePipelinePercentage(metrics: CampaignMetricsDto): number {
  const valid = metrics.remainingAfterPreprocessing;
  if (valid <= 0) return 0;

  const terminalCount =
    metrics.companyNoFitCount +
    metrics.titleNoFitCount +
    metrics.companyErrorCount +
    metrics.titleErrorCount +
    metrics.personalEmailDrops +
    metrics.domainMismatchDrops +
    metrics.finalQualifiedLeads;

  const inFlightScore =
    metrics.titlePendingCount * 0.4 + metrics.postFitPendingCount * 0.8;

  return Math.min(
    100,
    Math.max(0, Math.round(((terminalCount + inFlightScore) / valid) * 100))
  );
}

function getStagePendingCount(
  stage: PipelineStage,
  metrics: CampaignMetricsDto
): number {
  switch (stage) {
    case "COMPANY_FIT":
      return metrics.companyPendingCount;
    case "TITLE_FIT":
      return metrics.titlePendingCount;
    case "POST_FIT":
      return metrics.postFitPendingCount;
    default:
      return 0;
  }
}

export function enrichProcessingJobDto(
  job: ProcessingJob,
  metrics: CampaignMetricsDto,
  nowMs = Date.now()
): ProcessingJobDto {
  const stale = isJobStale(job, nowMs) && !isWorkerActiveInProcess(job.id);
  const failedLeads = Math.max(
    job.failedLeads,
    metrics.companyErrorCount + metrics.titleErrorCount
  );
  const pendingLeads =
    metrics.companyPendingCount +
    metrics.titlePendingCount +
    metrics.postFitPendingCount;

  const percentage =
    job.status === "COMPLETED" && pendingLeads === 0
      ? 100
      : computePipelinePercentage(metrics);

  // Strict reliable ETA: only when actively running, non-stale, and >= 2 batches
  // have completed in the active stage with meaningful throughput history.
  let estimatedSecondsRemaining: number | null = null;
  if (
    job.status === "RUNNING" &&
    !stale &&
    job.stageCompletedBatches >= 2 &&
    job.stageProcessedLeads >= 10 &&
    job.stageStartedAt
  ) {
    const stageRemaining = getStagePendingCount(job.currentStage, metrics);
    const elapsedMs = nowMs - job.stageStartedAt.getTime();
    if (stageRemaining > 0 && elapsedMs >= 2000) {
      const msPerLead = elapsedMs / job.stageProcessedLeads;
      estimatedSecondsRemaining = Math.max(
        1,
        Math.round((stageRemaining * msPerLead) / 1000)
      );
    }
  }

  return {
    id: job.id,
    campaignId: job.campaignId,
    status: job.status,
    currentStage: job.currentStage,
    batchSize: job.batchSize,
    totalLeads:
      job.totalLeads > 0 ? job.totalLeads : metrics.remainingAfterPreprocessing,
    processedLeads: job.processedLeads,
    failedLeads,
    pendingLeads,
    percentage,
    completedBatches: job.completedBatches,
    stageCompletedBatches: job.stageCompletedBatches,
    stageProcessedLeads: job.stageProcessedLeads,
    stageStartedAt: job.stageStartedAt?.toISOString() ?? null,
    lastLeadRow: job.lastLeadRow,
    pauseRequested: job.pauseRequested,
    cancelRequested: job.cancelRequested,
    retryErrors: job.retryErrors,
    isStale: stale,
    estimatedSecondsRemaining,
    heartbeatAt: job.heartbeatAt?.toISOString() ?? null,
    startedAt: job.startedAt?.toISOString() ?? null,
    completedAt: job.completedAt?.toISOString() ?? null,
    errorMessage: job.errorMessage,
    createdAt: job.createdAt.toISOString(),
  };
}
