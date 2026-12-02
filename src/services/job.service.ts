import type { JobStatus, PipelineStage } from "@prisma/client";
import type { StructuredAiClient } from "@/lib/ai/client";
import { MAX_BATCH_SIZE, MIN_BATCH_SIZE } from "@/lib/constants";
import { prisma } from "@/lib/db";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "@/lib/errors";
import {
  enrichProcessingJobDto,
  getStaleTimeoutMs,
  isJobStale,
} from "@/lib/pipeline/job-progress";
import { computeCampaignMetrics } from "@/services/campaign.service";
import { runPostFitStep } from "@/services/post-fit.service";
import {
  generatePromptsForCampaign,
  runCompanyFitStep,
  runTitleFitStep,
} from "@/services/qualification.service";
import type { CampaignMetricsDto, ProcessingJobDto } from "@/types/campaign";

export { enrichProcessingJobDto, getStaleTimeoutMs, isJobStale };

const globalForWorkers = globalThis as unknown as {
  __roisterJobWorkers?: Map<string, Promise<void>>;
};

function getWorkersMap(): Map<string, Promise<void>> {
  if (!globalForWorkers.__roisterJobWorkers) {
    globalForWorkers.__roisterJobWorkers = new Map();
  }
  return globalForWorkers.__roisterJobWorkers;
}

export async function listCampaignJobs(campaignId: string): Promise<{
  campaignId: string;
  jobs: ProcessingJobDto[];
  latestJob: ProcessingJobDto | null;
  metrics: CampaignMetricsDto;
}> {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    select: {
      id: true,
      csvRowCount: true,
      processingJobs: {
        orderBy: { createdAt: "desc" },
        take: 15,
      },
    },
  });

  if (!campaign) {
    throw new NotFoundError("Campaign not found.");
  }

  const metrics = await computeCampaignMetrics(campaignId, campaign.csvRowCount);
  const nowMs = Date.now();
  const jobs = campaign.processingJobs.map((j) =>
    enrichProcessingJobDto(j, metrics, nowMs)
  );

  return {
    campaignId,
    jobs,
    latestJob: jobs[0] ?? null,
    metrics,
  };
}

export async function getCampaignJob(
  campaignId: string,
  jobId: string
): Promise<{ job: ProcessingJobDto; metrics: CampaignMetricsDto }> {
  const [job, campaign] = await Promise.all([
    prisma.processingJob.findFirst({
      where: { id: jobId, campaignId },
    }),
    prisma.campaign.findUnique({
      where: { id: campaignId },
      select: { id: true, csvRowCount: true },
    }),
  ]);

  if (!campaign || !job) {
    throw new NotFoundError("Processing job not found.");
  }

  const metrics = await computeCampaignMetrics(campaignId, campaign.csvRowCount);
  return {
    job: enrichProcessingJobDto(job, metrics),
    metrics,
  };
}

async function resolveInitialStageForJob(
  campaignId: string,
  hasPrompts: boolean,
  metrics: CampaignMetricsDto,
  retryErrors: boolean
): Promise<PipelineStage | null> {
  if (!hasPrompts) return "PROMPT_GENERATION";
  if (
    metrics.companyPendingCount > 0 ||
    (retryErrors && metrics.companyErrorCount > 0)
  ) {
    return "COMPANY_FIT";
  }
  if (
    metrics.titlePendingCount > 0 ||
    (retryErrors && metrics.titleErrorCount > 0)
  ) {
    return "TITLE_FIT";
  }
  if (metrics.postFitPendingCount > 0) {
    return "POST_FIT";
  }

  // Fallback safeguard: ensure campaign status isn't left unfinalized if only post-fit check is needed
  const remainingCount = await prisma.lead.count({
    where: {
      campaignId,
      preprocessingStatus: "VALID",
      qualificationResult: {
        is: { companyFit: "FIT", titleFit: "FIT", postFitStatus: "PENDING" },
      },
    },
  });
  return remainingCount > 0 ? "POST_FIT" : null;
}

export async function startCampaignJob(
  campaignId: string,
  options: {
    batchSize?: number;
    retryErrors?: boolean;
    background?: boolean;
  } = {},
  aiClientOverride?: StructuredAiClient
): Promise<{ job: ProcessingJobDto; metrics: CampaignMetricsDto }> {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    include: {
      prompts: { select: { id: true, type: true } },
      processingJobs: {
        where: { status: { in: ["RUNNING", "QUEUED"] } },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });

  if (!campaign) {
    throw new NotFoundError("Campaign not found.");
  }

  const activeExisting = campaign.processingJobs[0];
  if (activeExisting && !isJobStale(activeExisting)) {
    throw new ConflictError(
      "A background processing job is already running for this campaign. Pause, cancel, or wait for it to finish."
    );
  }

  if (activeExisting && isJobStale(activeExisting)) {
    // Supersede interrupted stale job cleanly when starting a fresh run or recovering
    await prisma.processingJob.update({
      where: { id: activeExisting.id },
      data: {
        status: "FAILED",
        activeBatchLock: null,
        lockedAt: null,
        errorMessage:
          "Superseded after worker heartbeat expired (interrupted job).",
      },
    });
  }

  const metrics = await computeCampaignMetrics(campaignId, campaign.csvRowCount);
  if (metrics.remainingAfterPreprocessing === 0) {
    throw new BadRequestError(
      "No valid preprocessed leads exist to process. Upload a leads CSV first."
    );
  }

  if (!campaign.icpRawText?.trim() && !campaign.segmentDescription?.trim()) {
    throw new BadRequestError(
      "Upload an ICP PDF or provide a Segment Description before starting processing."
    );
  }

  const retryErrors = options.retryErrors ?? false;
  const initialStage = await resolveInitialStageForJob(
    campaignId,
    campaign.prompts.length >= 2,
    metrics,
    retryErrors
  );

  if (!initialStage) {
    throw new ConflictError(
      metrics.companyErrorCount + metrics.titleErrorCount > 0
        ? "All pending leads have been processed, with failed records remaining. Enable Retry Errors to reprocess failed records."
        : "All leads in this campaign have already completed processing."
    );
  }

  const effectiveBatchSize = Math.min(
    MAX_BATCH_SIZE,
    Math.max(MIN_BATCH_SIZE, options.batchSize ?? campaign.batchSize)
  );
  const now = new Date();

  const [, job] = await prisma.$transaction([
    prisma.campaign.update({
      where: { id: campaignId },
      data:
        effectiveBatchSize !== campaign.batchSize
          ? { batchSize: effectiveBatchSize, status: "PROCESSING" }
          : { status: "PROCESSING" },
    }),
    prisma.processingJob.create({
      data: {
        campaignId,
        status: "RUNNING",
        currentStage: initialStage,
        batchSize: effectiveBatchSize,
        totalLeads: metrics.remainingAfterPreprocessing,
        processedLeads: 0,
        failedLeads: metrics.companyErrorCount + metrics.titleErrorCount,
        completedBatches: 0,
        stageCompletedBatches: 0,
        stageProcessedLeads: 0,
        stageStartedAt: now,
        lastLeadRow: 0,
        pauseRequested: false,
        cancelRequested: false,
        retryErrors,
        heartbeatAt: now,
        startedAt: now,
      },
    }),
  ]);

  if (options.background !== false && !process.env.VERCEL) {
    kickBackgroundRunner(job.id, aiClientOverride);
  }

  return {
    job: enrichProcessingJobDto(job, metrics),
    metrics,
  };
}

export async function controlCampaignJob(
  campaignId: string,
  jobId: string,
  control: {
    action: "pause" | "resume" | "cancel" | "recover" | "tick";
    batchSize?: number;
    retryErrors?: boolean;
    background?: boolean;
  },
  aiClientOverride?: StructuredAiClient
): Promise<{
  job: ProcessingJobDto;
  metrics: CampaignMetricsDto;
  batchExecuted?: boolean;
}> {
  const existing = await prisma.processingJob.findFirst({
    where: { id: jobId, campaignId },
  });

  if (!existing) {
    throw new NotFoundError("Processing job not found.");
  }

  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    select: { id: true, csvRowCount: true, batchSize: true },
  });
  if (!campaign) {
    throw new NotFoundError("Campaign not found.");
  }

  const now = new Date();
  const stale = isJobStale(existing, now.getTime());

  if (control.action === "pause") {
    if (existing.status === "COMPLETED" || existing.status === "CANCELLED") {
      throw new ConflictError(`Cannot pause a ${existing.status.toLowerCase()} job.`);
    }

    const noActiveWorker = !existing.activeBatchLock || stale;

    const updated = noActiveWorker
      ? (
          await prisma.$transaction([
            prisma.campaign.update({
              where: { id: campaignId },
              data: { status: "PAUSED" },
            }),
            prisma.processingJob.update({
              where: { id: jobId },
              data: {
                pauseRequested: true,
                status: "PAUSED",
                activeBatchLock: null,
                lockedAt: null,
              },
            }),
          ])
        )[1]
      : await prisma.processingJob.update({
          where: { id: jobId },
          data: { pauseRequested: true },
        });

    const metrics = await computeCampaignMetrics(campaignId, campaign.csvRowCount);
    return { job: enrichProcessingJobDto(updated, metrics), metrics };
  }

  if (control.action === "cancel") {
    if (existing.status === "COMPLETED" || existing.status === "CANCELLED") {
      throw new ConflictError(
        `Job is already ${existing.status.toLowerCase()}.`
      );
    }

    const metrics = await computeCampaignMetrics(campaignId, campaign.csvRowCount);
    const allFinished =
      metrics.remainingAfterPreprocessing > 0 &&
      metrics.companyPendingCount === 0 &&
      metrics.titlePendingCount === 0 &&
      metrics.postFitPendingCount === 0 &&
      metrics.companyErrorCount === 0 &&
      metrics.titleErrorCount === 0;

    const noActiveWorker = !existing.activeBatchLock || stale;

    const updated = noActiveWorker
      ? (
          await prisma.$transaction([
            prisma.campaign.update({
              where: { id: campaignId },
              data: { status: allFinished ? "COMPLETED" : "READY" },
            }),
            prisma.processingJob.update({
              where: { id: jobId },
              data: {
                cancelRequested: true,
                pauseRequested: false,
                status: "CANCELLED",
                completedAt: now,
                activeBatchLock: null,
                lockedAt: null,
              },
            }),
          ])
        )[1]
      : await prisma.processingJob.update({
          where: { id: jobId },
          data: {
            cancelRequested: true,
            pauseRequested: false,
          },
        });

    return { job: enrichProcessingJobDto(updated, metrics), metrics };
  }

  if (control.action === "resume" || control.action === "recover") {
    if (existing.status === "COMPLETED" || existing.status === "CANCELLED") {
      throw new ConflictError(
        `Cannot ${control.action} a ${existing.status.toLowerCase()} job.`
      );
    }

    if (
      control.action === "resume" &&
      existing.status === "RUNNING" &&
      !stale &&
      getWorkersMap().has(existing.id)
    ) {
      const metrics = await computeCampaignMetrics(campaignId, campaign.csvRowCount);
      return { job: enrichProcessingJobDto(existing, metrics), metrics };
    }

    const nextBatchSize =
      control.batchSize !== undefined
        ? Math.min(MAX_BATCH_SIZE, Math.max(MIN_BATCH_SIZE, control.batchSize))
        : existing.batchSize;
    const nextRetryErrors =
      control.retryErrors !== undefined
        ? control.retryErrors
        : existing.retryErrors;

    const [, updated] = await prisma.$transaction([
      prisma.campaign.update({
        where: { id: campaignId },
        data: { status: "PROCESSING", batchSize: nextBatchSize },
      }),
      prisma.processingJob.update({
        where: { id: jobId },
        data: {
          status: "RUNNING",
          batchSize: nextBatchSize,
          retryErrors: nextRetryErrors,
          pauseRequested: false,
          cancelRequested: false,
          activeBatchLock: null,
          lockedAt: null,
          heartbeatAt: now,
          errorMessage: null,
          completedAt: null,
          // Reset current stage throughput baseline on recovery/resume so ETA stays reliable
          stageStartedAt: now,
          stageCompletedBatches: 0,
          stageProcessedLeads: 0,
        },
      }),
    ]);

    if (control.background !== false && !process.env.VERCEL) {
      kickBackgroundRunner(updated.id, aiClientOverride);
    }

    const metrics = await computeCampaignMetrics(campaignId, campaign.csvRowCount);
    return { job: enrichProcessingJobDto(updated, metrics), metrics };
  }

  // action === "tick": execute next checkpoint batch synchronously (serverless-safe fallback)
  const tickResult = await processNextJobBatch(jobId, aiClientOverride);
  return {
    job: tickResult.job,
    metrics: tickResult.metrics,
    batchExecuted: tickResult.executed,
  };
}

export async function processNextJobBatch(
  jobId: string,
  aiClientOverride?: StructuredAiClient
): Promise<{
  executed: boolean;
  continueLoop: boolean;
  job: ProcessingJobDto;
  metrics: CampaignMetricsDto;
}> {
  const staleTimeoutMs = getStaleTimeoutMs();
  const lockToken = crypto.randomUUID();
  const claimTime = new Date();
  const lockExpiry = new Date(claimTime.getTime() - staleTimeoutMs);

  // Atomic batch claim: prevents two workers from executing the same batch
  const claimResult = await prisma.processingJob.updateMany({
    where: {
      id: jobId,
      status: "RUNNING",
      pauseRequested: false,
      cancelRequested: false,
      OR: [{ activeBatchLock: null }, { lockedAt: { lt: lockExpiry } }],
    },
    data: {
      activeBatchLock: lockToken,
      lockedAt: claimTime,
      heartbeatAt: claimTime,
    },
  });

  const jobSnapshot = await prisma.processingJob.findUnique({
    where: { id: jobId },
  });

  if (!jobSnapshot) {
    throw new NotFoundError("Processing job not found.");
  }

  if (claimResult.count === 0) {
    const metrics = await computeCampaignMetrics(jobSnapshot.campaignId);
    // Finalize pause/cancel if requested while worker was idle or just finished
    if (
      jobSnapshot.status === "RUNNING" &&
      (jobSnapshot.cancelRequested || jobSnapshot.pauseRequested) &&
      (!jobSnapshot.activeBatchLock || isJobStale(jobSnapshot))
    ) {
      const nextStatus: JobStatus = jobSnapshot.cancelRequested
        ? "CANCELLED"
        : "PAUSED";
      const [, updated] = await prisma.$transaction([
        prisma.campaign.update({
          where: { id: jobSnapshot.campaignId },
          data: {
            status: jobSnapshot.cancelRequested ? "READY" : "PAUSED",
          },
        }),
        prisma.processingJob.update({
          where: { id: jobId },
          data: {
            status: nextStatus,
            completedAt: jobSnapshot.cancelRequested ? new Date() : null,
            activeBatchLock: null,
            lockedAt: null,
          },
        }),
      ]);
      return {
        executed: false,
        continueLoop: false,
        job: enrichProcessingJobDto(updated, metrics),
        metrics,
      };
    }

    return {
      executed: false,
      continueLoop: false,
      job: enrichProcessingJobDto(jobSnapshot, metrics),
      metrics,
    };
  }

  const heartbeatInterval = setInterval(() => {
    const beat = new Date();
    void prisma.processingJob
      .updateMany({
        where: { id: jobId, activeBatchLock: lockToken },
        data: { heartbeatAt: beat, lockedAt: beat },
      })
      .catch(() => {});
  }, 10_000);

  const shouldAbort = async (): Promise<boolean> => {
    const state = await prisma.processingJob.findUnique({
      where: { id: jobId },
      select: {
        status: true,
        pauseRequested: true,
        cancelRequested: true,
        activeBatchLock: true,
      },
    });
    return (
      !state ||
      state.status !== "RUNNING" ||
      state.pauseRequested ||
      state.cancelRequested ||
      state.activeBatchLock !== lockToken
    );
  };

  try {
    const campaign = await prisma.campaign.findUnique({
      where: { id: jobSnapshot.campaignId },
      include: { prompts: { select: { id: true, type: true } } },
    });

    if (!campaign) {
      throw new NotFoundError("Campaign not found.");
    }

    let metrics = await computeCampaignMetrics(
      campaign.id,
      campaign.csvRowCount
    );

    // Ensure prompts are generated first if missing
    if (campaign.prompts.length < 2) {
      await prisma.processingJob.updateMany({
        where: { id: jobId, activeBatchLock: lockToken },
        data: {
          currentStage: "PROMPT_GENERATION",
          heartbeatAt: new Date(),
        },
      });
      await generatePromptsForCampaign(
        campaign.id,
        { force: false },
        aiClientOverride
      );
      metrics = await computeCampaignMetrics(campaign.id, campaign.csvRowCount);
    }

    // Determine next active stage cleanly
    let activeStage: PipelineStage | null = null;
    let cursorRow = jobSnapshot.lastLeadRow;

    const retryErrors = jobSnapshot.retryErrors;

    // Check remaining Company Fit work
    let hasCompanyWork = metrics.companyPendingCount > 0;
    if (!hasCompanyWork && retryErrors && metrics.companyErrorCount > 0) {
      const minCursor =
        jobSnapshot.currentStage === "COMPANY_FIT" ? cursorRow : 0;
      const errLeft = await prisma.lead.count({
        where: {
          campaignId: campaign.id,
          preprocessingStatus: "VALID",
          ...(minCursor > 0 ? { rowNumber: { gt: minCursor } } : {}),
          qualificationResult: { is: { companyFit: "ERROR" } },
        },
      });
      hasCompanyWork = errLeft > 0;
    }

    if (hasCompanyWork) {
      activeStage = "COMPANY_FIT";
    } else {
      let hasTitleWork = metrics.titlePendingCount > 0;
      if (!hasTitleWork && retryErrors && metrics.titleErrorCount > 0) {
        const minCursor =
          jobSnapshot.currentStage === "TITLE_FIT" ? cursorRow : 0;
        const titleErrLeft = await prisma.lead.count({
          where: {
            campaignId: campaign.id,
            preprocessingStatus: "VALID",
            ...(minCursor > 0 ? { rowNumber: { gt: minCursor } } : {}),
            qualificationResult: {
              is: { companyFit: "FIT", titleFit: "ERROR" },
            },
          },
        });
        hasTitleWork = titleErrLeft > 0;
      }

      if (hasTitleWork) {
        activeStage = "TITLE_FIT";
      } else if (metrics.postFitPendingCount > 0) {
        activeStage = "POST_FIT";
      }
    }

    if (!activeStage) {
      const doneAt = new Date();
      const hasAnyErrors =
        metrics.companyErrorCount + metrics.titleErrorCount > 0;
      const allErroredOut =
        hasAnyErrors &&
        metrics.companyFitCount === 0 &&
        metrics.titleFitCount === 0 &&
        metrics.finalQualifiedLeads === 0 &&
        metrics.remainingAfterPreprocessing > 0;

      const finalJobStatus: JobStatus = allErroredOut ? "FAILED" : "COMPLETED";
      const finalCampaignStatus = allErroredOut
        ? "FAILED"
        : hasAnyErrors
          ? metrics.finalQualifiedLeads > 0
            ? "COMPLETED"
            : "READY"
          : "COMPLETED";

      const [, completedJob] = await prisma.$transaction([
        prisma.campaign.update({
          where: { id: campaign.id },
          data: { status: finalCampaignStatus },
        }),
        prisma.processingJob.update({
          where: { id: jobId },
          data: {
            status: finalJobStatus,
            currentStage: "FINALIZING",
            failedLeads: metrics.companyErrorCount + metrics.titleErrorCount,
            completedAt: doneAt,
            heartbeatAt: doneAt,
            activeBatchLock: null,
            lockedAt: null,
            errorMessage: allErroredOut
              ? "All lead evaluations failed due to AI provider errors."
              : hasAnyErrors
                ? `Completed with ${metrics.companyErrorCount + metrics.titleErrorCount} failed lead(s) requiring retry.`
                : null,
          },
        }),
      ]);

      return {
        executed: false,
        continueLoop: false,
        job: enrichProcessingJobDto(completedJob, metrics, doneAt.getTime()),
        metrics,
      };
    }

    // Reset per-stage throughput stats cleanly if transitioning stages
    const stageChanged = jobSnapshot.currentStage !== activeStage;
    const stageStartNow = new Date();
    if (stageChanged) {
      cursorRow = 0;
      await prisma.processingJob.updateMany({
        where: { id: jobId, activeBatchLock: lockToken },
        data: {
          currentStage: activeStage,
          stageStartedAt: stageStartNow,
          stageCompletedBatches: 0,
          stageProcessedLeads: 0,
          lastLeadRow: 0,
          heartbeatAt: stageStartNow,
        },
      });
    } else if (!jobSnapshot.stageStartedAt) {
      await prisma.processingJob.updateMany({
        where: { id: jobId, activeBatchLock: lockToken },
        data: {
          stageStartedAt: stageStartNow,
          heartbeatAt: stageStartNow,
        },
      });
    }

    let stepProcessed = 0;
    let nextCursorRow = cursorRow;

    if (activeStage === "COMPANY_FIT") {
      const res = await runCompanyFitStep(
        campaign.id,
        {
          limit: jobSnapshot.batchSize,
          retryErrors,
          jobId,
          minRowNumber: cursorRow,
          shouldAbort,
        },
        aiClientOverride
      );
      stepProcessed = res.processedInBatch;
      nextCursorRow = res.maxProcessedRowNumber;
      metrics = res.metrics;
    } else if (activeStage === "TITLE_FIT") {
      const res = await runTitleFitStep(
        campaign.id,
        {
          limit: jobSnapshot.batchSize,
          retryErrors,
          jobId,
          minRowNumber: cursorRow,
          shouldAbort,
        },
        aiClientOverride
      );
      stepProcessed = res.processedInBatch;
      nextCursorRow = res.maxProcessedRowNumber;
      metrics = res.metrics;
    } else if (activeStage === "POST_FIT") {
      const res = await runPostFitStep(campaign.id, {
        limit: jobSnapshot.batchSize,
        minRowNumber: cursorRow,
      });
      stepProcessed = res.processedInBatch;
      nextCursorRow = res.maxProcessedRowNumber;
      metrics = res.metrics;
    }

    // Re-read control flags & finalize checkpoint
    const latestFlags = await prisma.processingJob.findUnique({
      where: { id: jobId },
      select: { pauseRequested: true, cancelRequested: true },
    });

    const checkpointNow = new Date();
    const totalPendingRemaining =
      metrics.companyPendingCount +
      metrics.titlePendingCount +
      metrics.postFitPendingCount;
    const errorCountNow = metrics.companyErrorCount + metrics.titleErrorCount;

    let retryRemainingAfterCursor = 0;
    if (retryErrors && errorCountNow > 0) {
      if (activeStage === "COMPANY_FIT") {
        const [compErrRem, titleErrRem] = await Promise.all([
          prisma.lead.count({
            where: {
              campaignId: campaign.id,
              preprocessingStatus: "VALID",
              rowNumber: { gt: nextCursorRow },
              qualificationResult: { is: { companyFit: "ERROR" } },
            },
          }),
          prisma.lead.count({
            where: {
              campaignId: campaign.id,
              preprocessingStatus: "VALID",
              qualificationResult: {
                is: { companyFit: "FIT", titleFit: "ERROR" },
              },
            },
          }),
        ]);
        retryRemainingAfterCursor = compErrRem + titleErrRem;
      } else if (activeStage === "TITLE_FIT") {
        retryRemainingAfterCursor = await prisma.lead.count({
          where: {
            campaignId: campaign.id,
            preprocessingStatus: "VALID",
            rowNumber: { gt: nextCursorRow },
            qualificationResult: {
              is: { companyFit: "FIT", titleFit: "ERROR" },
            },
          },
        });
      }
    }

    const workRemaining = totalPendingRemaining + retryRemainingAfterCursor > 0;
    let nextStatus: JobStatus = "RUNNING";
    let nextCampaignStatus:
      | "PROCESSING"
      | "PAUSED"
      | "READY"
      | "COMPLETED"
      | "FAILED" = "PROCESSING";
    let finalStage: PipelineStage = activeStage;
    let completedAt: Date | null = null;
    let jobErrorMessage: string | null = null;

    if (latestFlags?.cancelRequested) {
      nextStatus = "CANCELLED";
      nextCampaignStatus =
        metrics.remainingAfterPreprocessing > 0 &&
        !workRemaining &&
        errorCountNow === 0
          ? "COMPLETED"
          : "READY";
      completedAt = checkpointNow;
    } else if (latestFlags?.pauseRequested) {
      nextStatus = "PAUSED";
      nextCampaignStatus = "PAUSED";
    } else if (!workRemaining) {
      const allErroredOut =
        errorCountNow > 0 &&
        metrics.companyFitCount === 0 &&
        metrics.titleFitCount === 0 &&
        metrics.finalQualifiedLeads === 0;
      nextStatus = allErroredOut ? "FAILED" : "COMPLETED";
      nextCampaignStatus = allErroredOut
        ? "FAILED"
        : errorCountNow > 0
          ? metrics.finalQualifiedLeads > 0
            ? "COMPLETED"
            : "READY"
          : "COMPLETED";
      finalStage = "FINALIZING";
      completedAt = checkpointNow;
      if (allErroredOut) {
        jobErrorMessage =
          "All lead evaluations failed due to AI provider errors.";
      } else if (errorCountNow > 0) {
        jobErrorMessage = `Completed with ${errorCountNow} failed lead(s) requiring retry.`;
      }
    }

    const prevStageCompleted = stageChanged
      ? 0
      : jobSnapshot.stageCompletedBatches;
    const prevStageProcessed = stageChanged
      ? 0
      : jobSnapshot.stageProcessedLeads;
    const terminalProcessedNow = Math.max(
      0,
      metrics.remainingAfterPreprocessing - totalPendingRemaining
    );

    const [, updatedJob] = await prisma.$transaction([
      prisma.campaign.update({
        where: { id: campaign.id },
        data: { status: nextCampaignStatus },
      }),
      prisma.processingJob.update({
        where: { id: jobId },
        data: {
          status: nextStatus,
          currentStage: finalStage,
          completedBatches: jobSnapshot.completedBatches + (stepProcessed > 0 ? 1 : 0),
          processedLeads: terminalProcessedNow,
          failedLeads: errorCountNow,
          stageCompletedBatches: prevStageCompleted + (stepProcessed > 0 ? 1 : 0),
          stageProcessedLeads: prevStageProcessed + stepProcessed,
          lastLeadRow: nextCursorRow,
          heartbeatAt: checkpointNow,
          completedAt,
          errorMessage: jobErrorMessage,
          activeBatchLock: null,
          lockedAt: null,
        },
      }),
    ]);

    return {
      executed: stepProcessed > 0,
      continueLoop: nextStatus === "RUNNING" && workRemaining,
      job: enrichProcessingJobDto(
        updatedJob,
        metrics,
        checkpointNow.getTime()
      ),
      metrics,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Background job batch failed.";
    await prisma
      .$transaction([
        prisma.processingJob.updateMany({
          where: { id: jobId, activeBatchLock: lockToken },
          data: {
            status: "FAILED",
            errorMessage: message,
            activeBatchLock: null,
            lockedAt: null,
            heartbeatAt: new Date(),
          },
        }),
        prisma.campaign.update({
          where: { id: jobSnapshot.campaignId },
          data: { status: "FAILED" },
        }),
      ])
      .catch(() => {});
    throw err;
  } finally {
    clearInterval(heartbeatInterval);
  }
}

export function kickBackgroundRunner(
  jobId: string,
  aiClientOverride?: StructuredAiClient
): void {
  const workers = getWorkersMap();
  if (workers.has(jobId)) return;

  const runner = (async () => {
    try {
      while (true) {
        const res = await processNextJobBatch(jobId, aiClientOverride);
        if (!res.continueLoop) break;
        // Brief event-loop yield between batches so status/pause queries stay responsive
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
    } catch {
      // Errors are persisted onto ProcessingJob by processNextJobBatch
    } finally {
      workers.delete(jobId);
    }
  })();

  workers.set(jobId, runner);
}

export async function waitForJobWorker(jobId: string): Promise<void> {
  const worker = getWorkersMap().get(jobId);
  if (worker) {
    await worker;
  }
}
