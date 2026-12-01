import { describe, expect, it } from "vitest";
import {
  computePipelinePercentage,
  enrichProcessingJobDto,
  isJobStale,
} from "@/lib/pipeline/job-progress";
import {
  controlProcessingJobSchema,
  createProcessingJobSchema,
} from "@/lib/validators/jobs";
import type { CampaignMetricsDto } from "@/types/campaign";

function makeMetrics(
  overrides: Partial<CampaignMetricsDto> = {}
): CampaignMetricsDto {
  return {
    totalImported: 1000,
    blankEmailDrops: 0,
    malformedEmailDrops: 0,
    duplicateEmailDrops: 0,
    parseErrors: 0,
    remainingAfterPreprocessing: 1000,
    companyFitCount: 0,
    companyNoFitCount: 0,
    companyErrorCount: 0,
    companyPendingCount: 1000,
    titleFitCount: 0,
    titleNoFitCount: 0,
    titleErrorCount: 0,
    titlePendingCount: 0,
    postFitPendingCount: 0,
    personalEmailDrops: 0,
    domainMismatchDrops: 0,
    finalQualifiedLeads: 0,
    ...overrides,
  };
}

describe("Background Job Progress, Stale Detection & Reliable ETA", () => {
  it("computes monotonic pipeline percentage across stages", () => {
    expect(computePipelinePercentage(makeMetrics())).toBe(0);

    expect(
      computePipelinePercentage(
        makeMetrics({
          companyFitCount: 600,
          companyNoFitCount: 400,
          companyPendingCount: 0,
          titlePendingCount: 600,
        })
      )
    ).toBe(64);

    expect(
      computePipelinePercentage(
        makeMetrics({
          companyFitCount: 600,
          companyNoFitCount: 400,
          companyPendingCount: 0,
          titleFitCount: 300,
          titleNoFitCount: 300,
          titlePendingCount: 0,
          postFitPendingCount: 300,
        })
      )
    ).toBe(94);

    expect(
      computePipelinePercentage(
        makeMetrics({
          companyFitCount: 600,
          companyNoFitCount: 400,
          companyPendingCount: 0,
          titleFitCount: 300,
          titleNoFitCount: 300,
          titlePendingCount: 0,
          postFitPendingCount: 0,
          personalEmailDrops: 40,
          domainMismatchDrops: 60,
          finalQualifiedLeads: 200,
        })
      )
    ).toBe(100);
  });

  it("detects stale RUNNING jobs accurately while ignoring paused/completed jobs", () => {
    const now = Date.now();
    expect(
      isJobStale(
        {
          status: "RUNNING",
          heartbeatAt: new Date(now - 90_000),
          updatedAt: new Date(now - 90_000),
        },
        now,
        60_000
      )
    ).toBe(true);

    expect(
      isJobStale(
        {
          status: "RUNNING",
          heartbeatAt: new Date(now - 10_000),
          updatedAt: new Date(now - 10_000),
        },
        now,
        60_000
      )
    ).toBe(false);

    expect(
      isJobStale(
        {
          status: "PAUSED",
          heartbeatAt: new Date(now - 300_000),
          updatedAt: new Date(now - 300_000),
        },
        now,
        60_000
      )
    ).toBe(false);
  });

  it("calculates ETA strictly when sufficient batch history exists", () => {
    const now = Date.now();
    const baseJob = {
      id: "job_1",
      campaignId: "camp_1",
      status: "RUNNING" as const,
      currentStage: "COMPANY_FIT" as const,
      batchSize: 150,
      totalLeads: 1000,
      processedLeads: 300,
      failedLeads: 0,
      completedBatches: 2,
      stageCompletedBatches: 2,
      stageProcessedLeads: 300,
      stageStartedAt: new Date(now - 30_000), // 300 leads in 30s = 100ms/lead
      lastLeadRow: 300,
      pauseRequested: false,
      cancelRequested: false,
      retryErrors: false,
      activeBatchLock: null,
      lockedAt: null,
      heartbeatAt: new Date(now - 5_000),
      startedAt: new Date(now - 30_000),
      completedAt: null,
      errorMessage: null,
      createdAt: new Date(now - 30_000),
      updatedAt: new Date(now - 5_000),
    };

    const metrics = makeMetrics({
      companyFitCount: 200,
      companyNoFitCount: 100,
      companyPendingCount: 700,
      titlePendingCount: 200,
    });

    // Reliable ETA: 700 remaining * 100ms = 70s
    const richDto = enrichProcessingJobDto(baseJob, metrics, now);
    expect(richDto.estimatedSecondsRemaining).toBe(70);
    expect(richDto.isStale).toBe(false);

    // Insufficient batches (< 2 completed batches in active stage) -> null ETA
    const warmupDto = enrichProcessingJobDto(
      { ...baseJob, stageCompletedBatches: 1, stageProcessedLeads: 150 },
      metrics,
      now
    );
    expect(warmupDto.estimatedSecondsRemaining).toBeNull();

    // Paused or stale job -> null ETA
    const pausedDto = enrichProcessingJobDto(
      { ...baseJob, status: "PAUSED" },
      metrics,
      now
    );
    expect(pausedDto.estimatedSecondsRemaining).toBeNull();

    const staleDto = enrichProcessingJobDto(
      { ...baseJob, heartbeatAt: new Date(now - 120_000) },
      metrics,
      now
    );
    expect(staleDto.isStale).toBe(true);
    expect(staleDto.estimatedSecondsRemaining).toBeNull();
  });

  it("validates job creation and control payloads via Zod", () => {
    expect(createProcessingJobSchema.parse({ batchSize: 200 })).toEqual({
      batchSize: 200,
      retryErrors: false,
    });
    expect(() =>
      createProcessingJobSchema.parse({ batchSize: 10 })
    ).toThrow();

    expect(
      controlProcessingJobSchema.parse({ action: "recover", retryErrors: true })
    ).toEqual({
      action: "recover",
      retryErrors: true,
    });
    expect(() =>
      controlProcessingJobSchema.parse({ action: "invalid" })
    ).toThrow();
  });
});
