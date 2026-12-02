import { Prisma, PromptType } from "@prisma/client";
import {
  AiClientError,
  createAiClientFromEnv,
  type StructuredAiClient,
} from "@/lib/ai/client";
import {
  buildCompanyFitBatchMessages,
  buildIcpPromptGenerationMessages,
  buildTitleFitBatchMessages,
  computeCompanyKey,
  type CompanyFitInputItem,
  type TitleFitInputItem,
} from "@/lib/ai/prompts";
import {
  batchFitResponseSchema,
  generatedPromptsResponseSchema,
} from "@/lib/ai/schemas";
import {
  bulkPersistCompanyFitResults,
  bulkPersistTitleFitResults,
  type CompanyFitPersistRow,
  type TitleFitPersistRow,
} from "@/lib/pipeline/bulk-updates";
import { prisma } from "@/lib/db";
import { BadRequestError, NotFoundError } from "@/lib/errors";
import { computeCampaignMetrics } from "@/services/campaign.service";
import type {
  CampaignMetricsDto,
  CampaignPromptDto,
  IcpBasicSummaryDto,
} from "@/types/campaign";

const COMPANY_LLM_CHUNK_SIZE = 10;
const TITLE_LLM_CHUNK_SIZE = 15;

export interface PromptsOverviewDto {
  campaignId: string;
  icpSummary: IcpBasicSummaryDto | null;
  prompts: CampaignPromptDto[];
}

export interface QualificationStepOptions {
  limit?: number;
  retryErrors?: boolean;
  jobId?: string;
  minRowNumber?: number;
  shouldAbort?: () => Promise<boolean>;
}

export interface QualificationStepResultDto {
  campaignId: string;
  stage: "COMPANY_FIT" | "TITLE_FIT";
  processedInBatch: number;
  cachedHits: number;
  apiCallsMade: number;
  fitCountInBatch: number;
  noFitCountInBatch: number;
  errorCountInBatch: number;
  maxProcessedRowNumber: number;
  aborted: boolean;
  remainingPending: number;
  model: string | null;
  promptVersion: number;
  metrics: CampaignMetricsDto;
}

async function runAbortablePool<T>(
  items: T[],
  concurrency: number,
  shouldAbort: (() => Promise<boolean>) | undefined,
  handler: (item: T) => Promise<void>
): Promise<boolean> {
  if (items.length === 0) return false;
  let nextIndex = 0;
  let aborted = false;
  const workerCount = Math.min(items.length, Math.max(1, concurrency));

  async function worker() {
    while (!aborted) {
      if (shouldAbort && (await shouldAbort())) {
        aborted = true;
        return;
      }
      const idx = nextIndex++;
      if (idx >= items.length) return;
      await handler(items[idx]!);
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return aborted;
}

function toPromptDto(prompt: {
  id: string;
  type: PromptType;
  promptText: string;
  generatedPromptText: string;
  isCustom: boolean;
  version: number;
  updatedAt: Date;
}): CampaignPromptDto {
  return {
    id: prompt.id,
    type: prompt.type,
    promptText: prompt.promptText,
    generatedPromptText: prompt.generatedPromptText,
    isCustom: prompt.isCustom,
    version: prompt.version,
    updatedAt: prompt.updatedAt.toISOString(),
  };
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function extractExtraCompanyMetadata(rawJson: unknown): Record<string, string> {
  if (!rawJson || typeof rawJson !== "object" || Array.isArray(rawJson)) {
    return {};
  }
  const obj = rawJson as Record<string, unknown>;
  const keys = [
    "Company Product and Services",
    "Company Industry Tags",
    "Company Type",
    "Company Annual Revenue",
    "Company Founding Year",
    "Company SEO Description",
  ];

  const extra: Record<string, string> = {};
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "string" && val.trim().length > 0) {
      extra[key] = val.trim().slice(0, 400);
    }
  }
  return extra;
}

function extractLeadTitleContext(rawJson: unknown): {
  seniority: string | null;
  department: string | null;
} {
  if (!rawJson || typeof rawJson !== "object" || Array.isArray(rawJson)) {
    return { seniority: null, department: null };
  }
  const obj = rawJson as Record<string, unknown>;
  const seniority =
    typeof obj.Seniority === "string" && obj.Seniority.trim()
      ? obj.Seniority.trim()
      : null;
  const department =
    typeof obj.Department === "string" && obj.Department.trim()
      ? obj.Department.trim()
      : null;
  return { seniority, department };
}

export async function getCampaignPrompts(
  campaignId: string
): Promise<PromptsOverviewDto> {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    select: {
      id: true,
      icpSummaryJson: true,
      prompts: { orderBy: { type: "asc" } },
    },
  });

  if (!campaign) {
    throw new NotFoundError("Campaign not found.");
  }

  return {
    campaignId: campaign.id,
    icpSummary:
      campaign.icpSummaryJson && typeof campaign.icpSummaryJson === "object"
        ? (campaign.icpSummaryJson as IcpBasicSummaryDto)
        : null,
    prompts: campaign.prompts.map(toPromptDto),
  };
}

export async function generatePromptsForCampaign(
  campaignId: string,
  options: { force?: boolean } = {},
  aiClientOverride?: StructuredAiClient
): Promise<PromptsOverviewDto> {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    include: { prompts: { orderBy: { type: "asc" } } },
  });

  if (!campaign) {
    throw new NotFoundError("Campaign not found.");
  }

  if (campaign.prompts.length >= 2 && !options.force) {
    return {
      campaignId: campaign.id,
      icpSummary:
        campaign.icpSummaryJson && typeof campaign.icpSummaryJson === "object"
          ? (campaign.icpSummaryJson as IcpBasicSummaryDto)
          : null,
      prompts: campaign.prompts.map(toPromptDto),
    };
  }

  const icpContextText = campaign.icpRawText?.trim() || "";
  if (!icpContextText && !campaign.segmentDescription?.trim()) {
    throw new BadRequestError(
      "Upload a readable ICP PDF or provide a Segment Description before generating prompts."
    );
  }

  const effectiveIcpText =
    icpContextText ||
    `Segment Description (no readable PDF text): ${campaign.segmentDescription}`;

  const aiClient = aiClientOverride ?? createAiClientFromEnv();
  const messages = buildIcpPromptGenerationMessages({
    campaignName: campaign.name,
    segmentDescription: campaign.segmentDescription,
    icpRawText: effectiveIcpText,
  });

  const aiRes = await aiClient.generateJson({
    systemInstruction: messages.systemInstruction,
    userPrompt: messages.userPrompt,
    schema: generatedPromptsResponseSchema,
    temperature: 0.2,
  });

  const existingSummary =
    campaign.icpSummaryJson && typeof campaign.icpSummaryJson === "object"
      ? (campaign.icpSummaryJson as Record<string, unknown>)
      : {};

  const mergedSummary: Record<string, unknown> = {
    ...existingSummary,
    ...aiRes.data.icpSummary,
  };

  await prisma.$transaction(async (tx) => {
    await tx.campaign.update({
      where: { id: campaignId },
      data: {
        icpSummaryJson: mergedSummary as Prisma.InputJsonValue,
      },
    });

    for (const entry of [
      {
        type: "COMPANY_FIT" as const,
        promptText: aiRes.data.companyFitPrompt,
      },
      {
        type: "TITLE_FIT" as const,
        promptText: aiRes.data.titleFitPrompt,
      },
    ]) {
      await tx.campaignPrompt.upsert({
        where: {
          campaignId_type: { campaignId, type: entry.type },
        },
        create: {
          campaignId,
          type: entry.type,
          promptText: entry.promptText,
          generatedPromptText: entry.promptText,
          isCustom: false,
          version: 1,
        },
        update: {
          promptText: entry.promptText,
          generatedPromptText: entry.promptText,
          isCustom: false,
          version: { increment: 1 },
        },
      });
    }
  }, { timeout: 30_000 });

  return getCampaignPrompts(campaignId);
}

export async function saveCampaignPrompt(
  campaignId: string,
  input: { type: "COMPANY_FIT" | "TITLE_FIT"; promptText: string }
): Promise<CampaignPromptDto> {
  const existing = await prisma.campaignPrompt.findUnique({
    where: {
      campaignId_type: { campaignId, type: input.type },
    },
  });

  if (!existing) {
    const campaign = await prisma.campaign.findUnique({
      where: { id: campaignId },
      select: { id: true },
    });
    if (!campaign) {
      throw new NotFoundError("Campaign not found.");
    }

    const created = await prisma.campaignPrompt.create({
      data: {
        campaignId,
        type: input.type,
        promptText: input.promptText,
        generatedPromptText: input.promptText,
        isCustom: true,
        version: 1,
      },
    });
    return toPromptDto(created);
  }

  const updated = await prisma.campaignPrompt.update({
    where: { id: existing.id },
    data: {
      promptText: input.promptText,
      isCustom: input.promptText.trim() !== existing.generatedPromptText.trim(),
      version: { increment: 1 },
    },
  });

  return toPromptDto(updated);
}

export async function resetCampaignPrompt(
  campaignId: string,
  type: "COMPANY_FIT" | "TITLE_FIT"
): Promise<CampaignPromptDto> {
  const existing = await prisma.campaignPrompt.findUnique({
    where: {
      campaignId_type: { campaignId, type },
    },
  });

  if (!existing) {
    throw new NotFoundError("Prompt has not been generated yet.");
  }

  const updated = await prisma.campaignPrompt.update({
    where: { id: existing.id },
    data: {
      promptText: existing.generatedPromptText,
      isCustom: false,
      version: { increment: 1 },
    },
  });

  return toPromptDto(updated);
}

export async function runCompanyFitStep(
  campaignId: string,
  options: QualificationStepOptions = {},
  aiClientOverride?: StructuredAiClient
): Promise<QualificationStepResultDto> {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    include: {
      prompts: true,
    },
  });

  if (!campaign) {
    throw new NotFoundError("Campaign not found.");
  }

  let companyPrompt = campaign.prompts.find((p) => p.type === "COMPANY_FIT");
  if (!companyPrompt) {
    const generated = await generatePromptsForCampaign(
      campaignId,
      { force: false },
      aiClientOverride
    );
    const createdPrompt = generated.prompts.find(
      (p) => p.type === "COMPANY_FIT"
    );
    if (!createdPrompt) {
      throw new BadRequestError("Company-Fit prompt could not be prepared.");
    }
    companyPrompt = {
      id: createdPrompt.id,
      campaignId,
      type: "COMPANY_FIT",
      promptText: createdPrompt.promptText,
      generatedPromptText: createdPrompt.generatedPromptText,
      isCustom: createdPrompt.isCustom,
      version: createdPrompt.version,
      createdAt: new Date(),
      updatedAt: new Date(createdPrompt.updatedAt),
    };
  }

  const batchLimit = Math.min(250, Math.max(1, options.limit ?? campaign.batchSize));
  const targetFitStatuses = options.retryErrors
    ? (["PENDING", "ERROR"] as const)
    : (["PENDING"] as const);
  const startMinRow = options.minRowNumber ?? 0;

  const queryBatch = (minRow: number) =>
    prisma.lead.findMany({
      where: {
        campaignId,
        preprocessingStatus: "VALID",
        ...(minRow > 0 ? { rowNumber: { gt: minRow } } : {}),
        OR: [
          { qualificationResult: { is: null } },
          {
            qualificationResult: {
              is: { companyFit: { in: [...targetFitStatuses] } },
            },
          },
        ],
      },
      orderBy: { rowNumber: "asc" },
      take: batchLimit,
      select: {
        id: true,
        rowNumber: true,
        companyName: true,
        companyDomain: true,
        companyWebsite: true,
        industry: true,
        employeeCount: true,
        employeeCountRaw: true,
        location: true,
        companyDescription: true,
        rawJson: true,
      },
    });

  let leadsToProcess = await queryBatch(startMinRow);
  if (leadsToProcess.length === 0 && !options.retryErrors && startMinRow > 0) {
    leadsToProcess = await queryBatch(0);
  }

  if (leadsToProcess.length === 0) {
    const metrics = await computeCampaignMetrics(campaignId, campaign.csvRowCount);
    return {
      campaignId,
      stage: "COMPANY_FIT",
      processedInBatch: 0,
      cachedHits: 0,
      apiCallsMade: 0,
      fitCountInBatch: 0,
      noFitCountInBatch: 0,
      errorCountInBatch: 0,
      maxProcessedRowNumber: options.minRowNumber ?? 0,
      aborted: false,
      remainingPending: metrics.companyPendingCount,
      model: null,
      promptVersion: companyPrompt.version,
      metrics,
    };
  }

  // Ensure QualificationResult rows exist before batch updates
  await prisma.qualificationResult.createMany({
    data: leadsToProcess.map((lead) => ({
      campaignId,
      leadId: lead.id,
    })),
    skipDuplicates: true,
  });

  const leadCompanyKeys = new Map<string, string>();
  const uniqueKeyList = new Set<string>();
  const companyRepresentativeByKey = new Map<string, CompanyFitInputItem>();

  for (const lead of leadsToProcess) {
    const key = computeCompanyKey({
      companyName: lead.companyName,
      companyDomain: lead.companyDomain,
      industry: lead.industry,
      employeeCount: lead.employeeCount,
      employeeCountRaw: lead.employeeCountRaw,
      location: lead.location,
      companyDescription: lead.companyDescription,
    });
    leadCompanyKeys.set(lead.id, key);
    uniqueKeyList.add(key);

    if (!companyRepresentativeByKey.has(key)) {
      companyRepresentativeByKey.set(key, {
        id: key,
        companyName: lead.companyName,
        companyDomain: lead.companyDomain,
        companyWebsite: lead.companyWebsite,
        industry: lead.industry,
        employeeCount: lead.employeeCount,
        employeeCountRaw: lead.employeeCountRaw,
        location: lead.location,
        companyDescription: lead.companyDescription,
        extraMetadata: extractExtraCompanyMetadata(lead.rawJson),
      });
    }
  }

  // Reuse cached verdicts from the same campaign & prompt version to avoid redundant API calls
  const cachedResults = await prisma.qualificationResult.findMany({
    where: {
      campaignId,
      companyKey: { in: Array.from(uniqueKeyList) },
      companyFit: { in: ["FIT", "NO_FIT"] },
      companyFitPromptVersion: companyPrompt.version,
    },
    distinct: ["companyKey"],
    select: {
      companyKey: true,
      companyFit: true,
      companyFitReason: true,
      companyFitModel: true,
    },
  });

  type CompanyVerdict =
    | {
        status: "FIT" | "NO_FIT";
        reason: string;
        model: string;
      }
    | {
        status: "ERROR";
        reason: string;
        errorCode: string;
        model: string;
      };

  const verdictByKey = new Map<string, CompanyVerdict>();
  for (const cached of cachedResults) {
    if (
      cached.companyKey &&
      (cached.companyFit === "FIT" || cached.companyFit === "NO_FIT")
    ) {
      verdictByKey.set(cached.companyKey, {
        status: cached.companyFit,
        reason: cached.companyFitReason ?? "Matched cached company evaluation.",
        model: cached.companyFitModel ?? "cached",
      });
    }
  }

  const uncachedKeys = Array.from(uniqueKeyList).filter(
    (k) => !verdictByKey.has(k)
  );

  let cachedHits = 0;
  for (const lead of leadsToProcess) {
    const k = leadCompanyKeys.get(lead.id);
    if (k && verdictByKey.has(k)) {
      cachedHits++;
    }
  }

  let apiCallsMade = 0;
  let modelUsed: string | null = null;
  let aborted = false;

  if (uncachedKeys.length > 0) {
    const aiClient = aiClientOverride ?? createAiClientFromEnv();
    modelUsed = aiClient.model;
    const subBatches = chunkArray(
      uncachedKeys.map((k) => companyRepresentativeByKey.get(k)!),
      COMPANY_LLM_CHUNK_SIZE
    );

    aborted = await runAbortablePool(
      subBatches,
      aiClient.concurrency,
      options.shouldAbort,
      async (companyBatch) => {
        const messages = buildCompanyFitBatchMessages({
          companyFitPrompt: companyPrompt.promptText,
          segmentDescription: campaign.segmentDescription,
          companies: companyBatch,
        });

        try {
          apiCallsMade++;
          const aiRes = await aiClient.generateJson({
            systemInstruction: messages.systemInstruction,
            userPrompt: messages.userPrompt,
            schema: batchFitResponseSchema,
            temperature: 0.1,
          });

          const returnedById = new Map<string, (typeof aiRes.data.results)[number]>();
          const returnedByNormalizedId = new Map<
            string,
            (typeof aiRes.data.results)[number]
          >();
          for (const item of aiRes.data.results) {
            returnedById.set(item.id, item);
            returnedByNormalizedId.set(item.id.trim().toLowerCase(), item);
          }

          for (const company of companyBatch) {
            const match =
              returnedById.get(company.id) ??
              returnedByNormalizedId.get(company.id.trim().toLowerCase());
            if (!match) {
              verdictByKey.set(company.id, {
                status: "ERROR",
                errorCode: "AI_OMITTED_ITEM",
                reason:
                  "AI response omitted this company from structured results.",
                model: aiRes.model,
              });
            } else {
              verdictByKey.set(company.id, {
                status: match.classification === "fit" ? "FIT" : "NO_FIT",
                reason: match.reason,
                model: aiRes.model,
              });
            }
          }
        } catch (err) {
          const errorCode =
            err instanceof AiClientError ? err.code : "AI_COMPANY_FIT_ERROR";
          const errorMessage =
            err instanceof Error
              ? err.message
              : "Company-fit AI request failed.";

          for (const company of companyBatch) {
            verdictByKey.set(company.id, {
              status: "ERROR",
              errorCode,
              reason: errorMessage,
              model: aiClient.model,
            });
          }
        }
      }
    );
  }

  const now = new Date();
  let fitCountInBatch = 0;
  let noFitCountInBatch = 0;
  let errorCountInBatch = 0;
  let maxProcessedRowNumber = options.minRowNumber ?? 0;

  const persistRows: CompanyFitPersistRow[] = [];
  const errorLogRows: Prisma.ProcessingErrorCreateManyInput[] = [];
  let stoppedAtSkippedLead = false;

  for (const lead of leadsToProcess) {
    const companyKey = leadCompanyKeys.get(lead.id)!;
    const verdict = verdictByKey.get(companyKey);

    // If paused/cancelled mid-batch before starting this company's chunk, leave untouched for clean resume
    if (!verdict) {
      stoppedAtSkippedLead = true;
      continue;
    }

    if (!stoppedAtSkippedLead && lead.rowNumber > maxProcessedRowNumber) {
      maxProcessedRowNumber = lead.rowNumber;
    }

    if (verdict.status === "ERROR") {
      errorCountInBatch++;
      persistRows.push({
        leadId: lead.id,
        companyKey,
        companyFit: "ERROR",
        reason: verdict.reason,
        model: verdict.model ?? modelUsed,
        promptVersion: companyPrompt.version,
        finalStatus: "ERROR",
      });
      errorLogRows.push({
        campaignId,
        jobId: options.jobId ?? null,
        leadId: lead.id,
        rowNumber: lead.rowNumber,
        stage: "COMPANY_FIT",
        errorCode: verdict.errorCode,
        message: verdict.reason,
      });
    } else if (verdict.status === "NO_FIT") {
      noFitCountInBatch++;
      persistRows.push({
        leadId: lead.id,
        companyKey,
        companyFit: "NO_FIT",
        reason: verdict.reason,
        model: verdict.model,
        promptVersion: companyPrompt.version,
        finalStatus: "COMPANY_NO_FIT",
      });
    } else {
      fitCountInBatch++;
      persistRows.push({
        leadId: lead.id,
        companyKey,
        companyFit: "FIT",
        reason: verdict.reason,
        model: verdict.model,
        promptVersion: companyPrompt.version,
        finalStatus: "PENDING",
      });
    }
  }

  if (persistRows.length > 0 || errorLogRows.length > 0) {
    await prisma.$transaction(
      async (tx) => {
        await bulkPersistCompanyFitResults(tx, persistRows, now);
        if (errorLogRows.length > 0) {
          await tx.processingError.createMany({ data: errorLogRows });
        }
      },
      { timeout: 30_000 }
    );
  }

  const metrics = await computeCampaignMetrics(campaignId, campaign.csvRowCount);

  return {
    campaignId,
    stage: "COMPANY_FIT",
    processedInBatch: persistRows.length,
    cachedHits,
    apiCallsMade,
    fitCountInBatch,
    noFitCountInBatch,
    errorCountInBatch,
    maxProcessedRowNumber,
    aborted,
    remainingPending: metrics.companyPendingCount,
    model: modelUsed,
    promptVersion: companyPrompt.version,
    metrics,
  };
}

export async function runTitleFitStep(
  campaignId: string,
  options: QualificationStepOptions = {},
  aiClientOverride?: StructuredAiClient
): Promise<QualificationStepResultDto> {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    include: { prompts: true },
  });

  if (!campaign) {
    throw new NotFoundError("Campaign not found.");
  }

  let titlePrompt = campaign.prompts.find((p) => p.type === "TITLE_FIT");
  if (!titlePrompt) {
    const generated = await generatePromptsForCampaign(
      campaignId,
      { force: false },
      aiClientOverride
    );
    const createdPrompt = generated.prompts.find((p) => p.type === "TITLE_FIT");
    if (!createdPrompt) {
      throw new BadRequestError("Title-Fit prompt could not be prepared.");
    }
    titlePrompt = {
      id: createdPrompt.id,
      campaignId,
      type: "TITLE_FIT",
      promptText: createdPrompt.promptText,
      generatedPromptText: createdPrompt.generatedPromptText,
      isCustom: createdPrompt.isCustom,
      version: createdPrompt.version,
      createdAt: new Date(),
      updatedAt: new Date(createdPrompt.updatedAt),
    };
  }

  const batchLimit = Math.min(250, Math.max(1, options.limit ?? campaign.batchSize));
  const targetTitleStatuses = options.retryErrors
    ? (["PENDING", "ERROR"] as const)
    : (["PENDING"] as const);
  const startMinRow = options.minRowNumber ?? 0;

  // Strictly process ONLY leads whose companyFit === "FIT"
  const queryTitleBatch = (minRow: number) =>
    prisma.lead.findMany({
      where: {
        campaignId,
        preprocessingStatus: "VALID",
        ...(minRow > 0 ? { rowNumber: { gt: minRow } } : {}),
        qualificationResult: {
          is: {
            companyFit: "FIT",
            titleFit: { in: [...targetTitleStatuses] },
          },
        },
      },
      orderBy: { rowNumber: "asc" },
      take: batchLimit,
      select: {
        id: true,
        rowNumber: true,
        jobTitle: true,
        companyName: true,
        industry: true,
        rawJson: true,
      },
    });

  let leadsToProcess = await queryTitleBatch(startMinRow);
  if (leadsToProcess.length === 0 && !options.retryErrors && startMinRow > 0) {
    leadsToProcess = await queryTitleBatch(0);
  }

  if (leadsToProcess.length === 0) {
    const metrics = await computeCampaignMetrics(campaignId, campaign.csvRowCount);
    return {
      campaignId,
      stage: "TITLE_FIT",
      processedInBatch: 0,
      cachedHits: 0,
      apiCallsMade: 0,
      fitCountInBatch: 0,
      noFitCountInBatch: 0,
      errorCountInBatch: 0,
      maxProcessedRowNumber: options.minRowNumber ?? 0,
      aborted: false,
      remainingPending: metrics.titlePendingCount,
      model: null,
      promptVersion: titlePrompt.version,
      metrics,
    };
  }

  type TitleVerdict =
    | { status: "FIT" | "NO_FIT"; reason: string; model: string }
    | {
        status: "ERROR";
        reason: string;
        errorCode: string;
        model: string;
      };

  // Load distinct previously evaluated titles for this campaign & prompt version
  const previousTitleRows = await prisma.lead.findMany({
    where: {
      campaignId,
      jobTitle: { not: null },
      qualificationResult: {
        is: {
          titleFit: { in: ["FIT", "NO_FIT"] },
          titleFitPromptVersion: titlePrompt.version,
        },
      },
    },
    distinct: ["jobTitle"],
    select: {
      jobTitle: true,
      qualificationResult: {
        select: {
          titleFit: true,
          titleFitReason: true,
          titleFitModel: true,
        },
      },
    },
  });

  const verdictByTitleKey = new Map<string, TitleVerdict>();
  for (const prev of previousTitleRows) {
    const key = prev.jobTitle?.trim().toLowerCase();
    const qr = prev.qualificationResult;
    if (key && qr && (qr.titleFit === "FIT" || qr.titleFit === "NO_FIT")) {
      verdictByTitleKey.set(key, {
        status: qr.titleFit,
        reason: qr.titleFitReason ?? "Matched cached title evaluation.",
        model: qr.titleFitModel ?? "cached",
      });
    }
  }

  const leadTitleKeyMap = new Map<string, string>();
  const uniqueUncachedItems = new Map<string, TitleFitInputItem>();
  let cachedHits = 0;

  for (const lead of leadsToProcess) {
    const normalizedTitle = (lead.jobTitle ?? "").trim().toLowerCase();
    if (!normalizedTitle) {
      leadTitleKeyMap.set(lead.id, "__EMPTY_TITLE__");
      verdictByTitleKey.set("__EMPTY_TITLE__", {
        status: "NO_FIT",
        reason: "Job title is blank and cannot match target decision makers.",
        model: "deterministic-guard",
      });
      cachedHits++;
      continue;
    }

    leadTitleKeyMap.set(lead.id, normalizedTitle);
    if (verdictByTitleKey.has(normalizedTitle)) {
      cachedHits++;
      continue;
    }

    if (!uniqueUncachedItems.has(normalizedTitle)) {
      const ctx = extractLeadTitleContext(lead.rawJson);
      uniqueUncachedItems.set(normalizedTitle, {
        id: normalizedTitle,
        jobTitle: lead.jobTitle,
        companyName: lead.companyName,
        industry: lead.industry,
        seniority: ctx.seniority,
        department: ctx.department,
      });
    }
  }

  let apiCallsMade = 0;
  let modelUsed: string | null = null;
  let aborted = false;

  if (uniqueUncachedItems.size > 0) {
    const aiClient = aiClientOverride ?? createAiClientFromEnv();
    modelUsed = aiClient.model;
    const subBatches = chunkArray(
      Array.from(uniqueUncachedItems.values()),
      TITLE_LLM_CHUNK_SIZE
    );

    aborted = await runAbortablePool(
      subBatches,
      aiClient.concurrency,
      options.shouldAbort,
      async (titleBatch) => {
        const messages = buildTitleFitBatchMessages({
          titleFitPrompt: titlePrompt.promptText,
          segmentDescription: campaign.segmentDescription,
          titles: titleBatch,
        });

        try {
          apiCallsMade++;
          const aiRes = await aiClient.generateJson({
            systemInstruction: messages.systemInstruction,
            userPrompt: messages.userPrompt,
            schema: batchFitResponseSchema,
            temperature: 0.1,
          });

          const returnedById = new Map<string, (typeof aiRes.data.results)[number]>();
          const returnedByNormalizedId = new Map<
            string,
            (typeof aiRes.data.results)[number]
          >();
          for (const item of aiRes.data.results) {
            returnedById.set(item.id, item);
            returnedByNormalizedId.set(item.id.trim().toLowerCase(), item);
          }

          for (const titleItem of titleBatch) {
            const match =
              returnedById.get(titleItem.id) ??
              returnedByNormalizedId.get(titleItem.id.trim().toLowerCase());
            if (!match) {
              verdictByTitleKey.set(titleItem.id, {
                status: "ERROR",
                errorCode: "AI_OMITTED_ITEM",
                reason:
                  "AI response omitted this job title from structured results.",
                model: aiRes.model,
              });
            } else {
              verdictByTitleKey.set(titleItem.id, {
                status: match.classification === "fit" ? "FIT" : "NO_FIT",
                reason: match.reason,
                model: aiRes.model,
              });
            }
          }
        } catch (err) {
          const errorCode =
            err instanceof AiClientError ? err.code : "AI_TITLE_FIT_ERROR";
          const errorMessage =
            err instanceof Error
              ? err.message
              : "Title-fit AI request failed.";

          for (const titleItem of titleBatch) {
            verdictByTitleKey.set(titleItem.id, {
              status: "ERROR",
              errorCode,
              reason: errorMessage,
              model: aiClient.model,
            });
          }
        }
      }
    );
  }

  const now = new Date();
  let fitCountInBatch = 0;
  let noFitCountInBatch = 0;
  let errorCountInBatch = 0;
  let maxProcessedRowNumber = options.minRowNumber ?? 0;

  const persistRows: TitleFitPersistRow[] = [];
  const errorLogRows: Prisma.ProcessingErrorCreateManyInput[] = [];
  let stoppedAtSkippedLead = false;

  for (const lead of leadsToProcess) {
    const titleKey = leadTitleKeyMap.get(lead.id)!;
    const verdict = verdictByTitleKey.get(titleKey);

    if (!verdict) {
      stoppedAtSkippedLead = true;
      continue;
    }

    if (!stoppedAtSkippedLead && lead.rowNumber > maxProcessedRowNumber) {
      maxProcessedRowNumber = lead.rowNumber;
    }

    if (verdict.status === "ERROR") {
      errorCountInBatch++;
      persistRows.push({
        leadId: lead.id,
        titleFit: "ERROR",
        reason: verdict.reason,
        model: verdict.model ?? modelUsed,
        promptVersion: titlePrompt.version,
        finalStatus: "ERROR",
      });

      errorLogRows.push({
        campaignId,
        jobId: options.jobId ?? null,
        leadId: lead.id,
        rowNumber: lead.rowNumber,
        stage: "TITLE_FIT",
        errorCode: verdict.errorCode,
        message: verdict.reason,
      });
    } else if (verdict.status === "NO_FIT") {
      noFitCountInBatch++;
      persistRows.push({
        leadId: lead.id,
        titleFit: "NO_FIT",
        reason: verdict.reason,
        model: verdict.model,
        promptVersion: titlePrompt.version,
        finalStatus: "TITLE_NO_FIT",
      });
    } else {
      fitCountInBatch++;
      persistRows.push({
        leadId: lead.id,
        titleFit: "FIT",
        reason: verdict.reason,
        model: verdict.model,
        promptVersion: titlePrompt.version,
        finalStatus: "PENDING",
      });
    }
  }

  if (persistRows.length > 0 || errorLogRows.length > 0) {
    await prisma.$transaction(
      async (tx) => {
        await bulkPersistTitleFitResults(tx, persistRows, now);
        if (errorLogRows.length > 0) {
          await tx.processingError.createMany({ data: errorLogRows });
        }
      },
      { timeout: 30_000 }
    );
  }

  const metrics = await computeCampaignMetrics(campaignId, campaign.csvRowCount);

  return {
    campaignId,
    stage: "TITLE_FIT",
    processedInBatch: persistRows.length,
    cachedHits,
    apiCallsMade,
    fitCountInBatch,
    noFitCountInBatch,
    errorCountInBatch,
    maxProcessedRowNumber,
    aborted,
    remainingPending: metrics.titlePendingCount,
    model: modelUsed,
    promptVersion: titlePrompt.version,
    metrics,
  };
}
