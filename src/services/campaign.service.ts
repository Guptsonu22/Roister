import {
  CampaignStatus,
  IcpExtractionStatus,
  ImportStatus,
  Prisma,
} from "@prisma/client";
import { prisma } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";
import { formatNumber } from "@/lib/format";
import { enrichProcessingJobDto } from "@/lib/pipeline/job-progress";
import type {
  CreateCampaignInput,
  ListCampaignsQuery,
  UpdateCampaignInput,
} from "@/lib/validators/campaign";
import type {
  ActivityEventDto,
  CampaignDetailDto,
  CampaignListItemDto,
  CampaignMetricsDto,
  DashboardSummaryDto,
  PaginatedCampaignsDto,
} from "@/types/campaign";

type CampaignWithLeadCount = {
  id: string;
  name: string;
  segmentDescription: string | null;
  status: CampaignStatus;
  importStatus: ImportStatus;
  icpExtractionStatus: IcpExtractionStatus;
  csvFileName: string | null;
  csvFileSize: number | null;
  csvRowCount: number;
  icpFileName: string | null;
  icpFileSize: number | null;
  batchSize: number;
  createdAt: Date;
  updatedAt: Date;
  _count: { leads: number };
};

function resolveImportedCount(csvRowCount: number, dbLeadCount: number): number {
  return dbLeadCount > 0 ? dbLeadCount : csvRowCount;
}

function toCampaignListItem(
  campaign: CampaignWithLeadCount,
  qualifiedCount: number
): CampaignListItemDto {
  return {
    id: campaign.id,
    name: campaign.name,
    segmentDescription: campaign.segmentDescription,
    status: campaign.status,
    importStatus: campaign.importStatus,
    icpExtractionStatus: campaign.icpExtractionStatus,
    csvFileName: campaign.csvFileName,
    csvFileSize: campaign.csvFileSize,
    icpFileName: campaign.icpFileName,
    icpFileSize: campaign.icpFileSize,
    importedLeadCount: resolveImportedCount(
      campaign.csvRowCount,
      campaign._count.leads
    ),
    qualifiedLeadCount: qualifiedCount,
    batchSize: campaign.batchSize,
    createdAt: campaign.createdAt.toISOString(),
    updatedAt: campaign.updatedAt.toISOString(),
  };
}

async function getQualifiedCountsMap(
  campaignIds: string[]
): Promise<Map<string, number>> {
  if (campaignIds.length === 0) {
    return new Map();
  }

  const rows = await prisma.qualificationResult.groupBy({
    by: ["campaignId"],
    where: {
      campaignId: { in: campaignIds },
      qualified: true,
    },
    _count: { _all: true },
  });

  const map = new Map<string, number>();
  for (const row of rows) {
    map.set(row.campaignId, row._count._all);
  }
  return map;
}

function aggregateMetricsFromGroupedRows(params: {
  preprocessingRows: Array<{
    preprocessingStatus: string;
    _count: { _all: number };
  }>;
  companyFitRows: Array<{ companyFit: string; _count: { _all: number } }>;
  titleFitRows: Array<{ titleFit: string; _count: { _all: number } }>;
  postFitRows: Array<{ postFitStatus: string; _count: { _all: number } }>;
  finalQualifiedLeads: number;
  parseErrors: number;
  fallbackCsvRowCount?: number;
}): CampaignMetricsDto {
  let dbLeadTotal = 0;
  let blankEmailDrops = 0;
  let malformedEmailDrops = 0;
  let duplicateEmailDrops = 0;
  let remainingAfterPreprocessing = 0;

  for (const row of params.preprocessingRows) {
    const count = row._count._all;
    dbLeadTotal += count;
    switch (row.preprocessingStatus) {
      case "DROPPED_BLANK_EMAIL":
        blankEmailDrops = count;
        break;
      case "DROPPED_MALFORMED_EMAIL":
        malformedEmailDrops = count;
        break;
      case "DROPPED_DUPLICATE_EMAIL":
        duplicateEmailDrops = count;
        break;
      case "VALID":
        remainingAfterPreprocessing = count;
        break;
      default:
        break;
    }
  }

  let companyFitCount = 0;
  let companyNoFitCount = 0;
  let companyErrorCount = 0;
  for (const row of params.companyFitRows) {
    if (row.companyFit === "FIT") companyFitCount = row._count._all;
    if (row.companyFit === "NO_FIT") companyNoFitCount = row._count._all;
    if (row.companyFit === "ERROR") companyErrorCount = row._count._all;
  }

  let titleFitCount = 0;
  let titleNoFitCount = 0;
  let titleErrorCount = 0;
  for (const row of params.titleFitRows) {
    if (row.titleFit === "FIT") titleFitCount = row._count._all;
    if (row.titleFit === "NO_FIT") titleNoFitCount = row._count._all;
    if (row.titleFit === "ERROR") titleErrorCount = row._count._all;
  }

  let personalEmailDrops = 0;
  let domainMismatchDrops = 0;
  let postFitPassed = 0;
  for (const row of params.postFitRows) {
    if (row.postFitStatus === "PASSED") postFitPassed = row._count._all;
    if (row.postFitStatus === "DROPPED_PERSONAL_EMAIL")
      personalEmailDrops = row._count._all;
    if (row.postFitStatus === "DROPPED_DOMAIN_MISMATCH")
      domainMismatchDrops = row._count._all;
  }

  const companyPendingCount = Math.max(
    0,
    remainingAfterPreprocessing -
      companyFitCount -
      companyNoFitCount -
      companyErrorCount
  );
  const titlePendingCount = Math.max(
    0,
    companyFitCount - titleFitCount - titleNoFitCount - titleErrorCount
  );
  const postFitPendingCount = Math.max(
    0,
    titleFitCount - postFitPassed - personalEmailDrops - domainMismatchDrops
  );

  return {
    totalImported:
      dbLeadTotal > 0 ? dbLeadTotal : (params.fallbackCsvRowCount ?? 0),
    blankEmailDrops,
    malformedEmailDrops,
    duplicateEmailDrops,
    parseErrors: params.parseErrors,
    remainingAfterPreprocessing,
    companyFitCount,
    companyNoFitCount,
    companyErrorCount,
    companyPendingCount,
    titleFitCount,
    titleNoFitCount,
    titleErrorCount,
    titlePendingCount,
    postFitPendingCount,
    personalEmailDrops,
    domainMismatchDrops,
    finalQualifiedLeads: params.finalQualifiedLeads,
  };
}

export async function computeCampaignMetrics(
  campaignId: string,
  fallbackCsvRowCount = 0
): Promise<CampaignMetricsDto> {
  const [
    preprocessingRows,
    companyFitRows,
    titleFitRows,
    postFitRows,
    finalQualifiedLeads,
    parseErrors,
  ] = await Promise.all([
    prisma.lead.groupBy({
      by: ["preprocessingStatus"],
      where: { campaignId },
      _count: { _all: true },
    }),
    prisma.qualificationResult.groupBy({
      by: ["companyFit"],
      where: { campaignId },
      _count: { _all: true },
    }),
    prisma.qualificationResult.groupBy({
      by: ["titleFit"],
      where: { campaignId },
      _count: { _all: true },
    }),
    prisma.qualificationResult.groupBy({
      by: ["postFitStatus"],
      where: { campaignId },
      _count: { _all: true },
    }),
    prisma.qualificationResult.count({
      where: { campaignId, qualified: true },
    }),
    prisma.processingError.count({
      where: { campaignId, stage: { in: ["IMPORT", "PREPROCESSING"] } },
    }),
  ]);

  return aggregateMetricsFromGroupedRows({
    preprocessingRows,
    companyFitRows,
    titleFitRows,
    postFitRows,
    finalQualifiedLeads,
    parseErrors,
    fallbackCsvRowCount,
  });
}

export async function computeGlobalPipelineMetrics(): Promise<CampaignMetricsDto> {
  const [
    preprocessingRows,
    companyFitRows,
    titleFitRows,
    postFitRows,
    finalQualifiedLeads,
    parseErrors,
  ] = await Promise.all([
    prisma.lead.groupBy({
      by: ["preprocessingStatus"],
      _count: { _all: true },
    }),
    prisma.qualificationResult.groupBy({
      by: ["companyFit"],
      _count: { _all: true },
    }),
    prisma.qualificationResult.groupBy({
      by: ["titleFit"],
      _count: { _all: true },
    }),
    prisma.qualificationResult.groupBy({
      by: ["postFitStatus"],
      _count: { _all: true },
    }),
    prisma.qualificationResult.count({
      where: { qualified: true },
    }),
    prisma.processingError.count({
      where: { stage: { in: ["IMPORT", "PREPROCESSING"] } },
    }),
  ]);

  return aggregateMetricsFromGroupedRows({
    preprocessingRows,
    companyFitRows,
    titleFitRows,
    postFitRows,
    finalQualifiedLeads,
    parseErrors,
  });
}

function buildCampaignActivity(
  campaigns: Array<{
    id: string;
    name: string;
    status: CampaignStatus;
    csvFileName: string | null;
    csvRowCount: number;
    icpFileName: string | null;
    createdAt: Date;
    updatedAt: Date;
  }>,
  jobs: Array<{
    id: string;
    campaignId: string;
    status:
      | "QUEUED"
      | "RUNNING"
      | "PAUSED"
      | "COMPLETED"
      | "FAILED"
      | "CANCELLED";
    currentStage: string;
    processedLeads: number;
    totalLeads: number;
    createdAt: Date;
    updatedAt: Date;
    campaign: { name: string };
  }>
): ActivityEventDto[] {
  const events: ActivityEventDto[] = [];

  for (const job of jobs) {
    events.push({
      id: `job-${job.id}`,
      campaignId: job.campaignId,
      campaignName: job.campaign.name,
      kind: "JOB_EVENT",
      title: `Processing job ${job.status.toLowerCase()}`,
      description: `Stage ${job.currentStage.replaceAll("_", " ")} (${formatNumber(job.processedLeads)} / ${formatNumber(job.totalLeads)} leads)`,
      status: job.status,
      timestamp: job.updatedAt.toISOString(),
    });
  }

  for (const c of campaigns) {
    const fileNote = c.csvFileName
      ? `${c.csvFileName} (${formatNumber(c.csvRowCount)} rows)`
      : "No CSV attached yet";
    events.push({
      id: `campaign-${c.id}`,
      campaignId: c.id,
      campaignName: c.name,
      kind: "CAMPAIGN_CREATED",
      title: `Campaign created (${c.status.toLowerCase()})`,
      description: `${fileNote}${c.icpFileName ? ` • ICP: ${c.icpFileName}` : ""}`,
      status: c.status,
      timestamp: c.createdAt.toISOString(),
    });
  }

  return events
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
    .slice(0, 10);
}

export async function getDashboardData(): Promise<DashboardSummaryDto> {
  const [
    totalCampaigns,
    processingCampaigns,
    totalQualifiedLeads,
    allCampaignLeadCounts,
    recentCampaignsRaw,
    recentJobsRaw,
    activeJobsRaw,
    pipelineMetrics,
  ] = await Promise.all([
    prisma.campaign.count(),
    prisma.campaign.count({ where: { status: "PROCESSING" } }),
    prisma.qualificationResult.count({ where: { qualified: true } }),
    prisma.campaign.findMany({
      select: {
        csvRowCount: true,
        _count: { select: { leads: true } },
      },
    }),
    prisma.campaign.findMany({
      orderBy: { createdAt: "desc" },
      take: 5,
      include: { _count: { select: { leads: true } } },
    }),
    prisma.processingJob.findMany({
      orderBy: { updatedAt: "desc" },
      take: 8,
      include: { campaign: { select: { name: true } } },
    }),
    prisma.processingJob.findMany({
      where: { status: { in: ["RUNNING", "PAUSED", "QUEUED"] } },
      orderBy: { updatedAt: "desc" },
      take: 6,
      include: { campaign: { select: { name: true, csvRowCount: true } } },
    }),
    computeGlobalPipelineMetrics(),
  ]);

  const totalImportedLeads = allCampaignLeadCounts.reduce(
    (sum, item) => sum + resolveImportedCount(item.csvRowCount, item._count.leads),
    0
  );

  const qualifiedMap = await getQualifiedCountsMap(
    recentCampaignsRaw.map((c) => c.id)
  );

  const recentCampaigns = recentCampaignsRaw.map((c) =>
    toCampaignListItem(c, qualifiedMap.get(c.id) ?? 0)
  );

  const activeJobs = await Promise.all(
    activeJobsRaw.map(async (job) => {
      const m = await computeCampaignMetrics(
        job.campaignId,
        job.campaign.csvRowCount
      );
      return {
        ...enrichProcessingJobDto(job, m),
        campaignName: job.campaign.name,
      };
    })
  );

  const activity = buildCampaignActivity(recentCampaignsRaw, recentJobsRaw);

  return {
    stats: {
      totalCampaigns,
      totalImportedLeads,
      totalQualifiedLeads,
      processingCampaigns,
    },
    pipelineMetrics,
    activeJobs,
    recentCampaigns,
    activity,
  };
}

export async function listCampaigns(
  query: ListCampaignsQuery
): Promise<PaginatedCampaignsDto> {
  const where: Prisma.CampaignWhereInput = {};

  if (query.status !== "ALL") {
    where.status = query.status;
  }

  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: "insensitive" } },
      { segmentDescription: { contains: query.search, mode: "insensitive" } },
      { csvFileName: { contains: query.search, mode: "insensitive" } },
    ];
  }

  const orderBy: Prisma.CampaignOrderByWithRelationInput =
    query.sort === "oldest"
      ? { createdAt: "asc" }
      : query.sort === "name"
        ? { name: "asc" }
        : { createdAt: "desc" };

  const skip = (query.page - 1) * query.pageSize;

  const [total, rows] = await Promise.all([
    prisma.campaign.count({ where }),
    prisma.campaign.findMany({
      where,
      orderBy,
      skip,
      take: query.pageSize,
      include: { _count: { select: { leads: true } } },
    }),
  ]);

  const qualifiedMap = await getQualifiedCountsMap(rows.map((r) => r.id));

  return {
    items: rows.map((row) =>
      toCampaignListItem(row, qualifiedMap.get(row.id) ?? 0)
    ),
    total,
    page: query.page,
    pageSize: query.pageSize,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

export async function getCampaignDetail(
  id: string
): Promise<CampaignDetailDto> {
  const campaign = await prisma.campaign.findUnique({
    where: { id },
    include: {
      prompts: {
        orderBy: { type: "asc" },
      },
      processingJobs: {
        orderBy: { createdAt: "desc" },
        take: 10,
      },
      _count: {
        select: {
          processingErrors: true,
        },
      },
    },
  });

  if (!campaign) {
    throw new NotFoundError("Campaign not found.");
  }

  const metrics = await computeCampaignMetrics(campaign.id, campaign.csvRowCount);

  const activity = buildCampaignActivity(
    [campaign],
    campaign.processingJobs.map((job) => ({
      ...job,
      campaign: { name: campaign.name },
    }))
  );

  return {
    id: campaign.id,
    name: campaign.name,
    segmentDescription: campaign.segmentDescription,
    status: campaign.status,
    importStatus: campaign.importStatus,
    icpExtractionStatus: campaign.icpExtractionStatus,
    icpExtractionError: campaign.icpExtractionError,
    icpRawText: campaign.icpRawText,
    icpSummaryJson:
      campaign.icpSummaryJson && typeof campaign.icpSummaryJson === "object"
        ? (campaign.icpSummaryJson as Record<string, unknown>)
        : null,
    csvHeaders: Array.isArray(campaign.csvHeadersJson)
      ? (campaign.csvHeadersJson as string[])
      : [],
    batchSize: campaign.batchSize,
    csvFileName: campaign.csvFileName,
    csvFileSize: campaign.csvFileSize,
    csvRowCount: campaign.csvRowCount,
    icpFileName: campaign.icpFileName,
    icpFileSize: campaign.icpFileSize,
    icpExtracted: campaign.icpExtractionStatus === "EXTRACTED",
    createdAt: campaign.createdAt.toISOString(),
    updatedAt: campaign.updatedAt.toISOString(),
    metrics,
    prompts: campaign.prompts.map((p) => ({
      id: p.id,
      type: p.type,
      promptText: p.promptText,
      generatedPromptText: p.generatedPromptText,
      isCustom: p.isCustom,
      version: p.version,
      updatedAt: p.updatedAt.toISOString(),
    })),
    jobs: campaign.processingJobs.map((j) =>
      enrichProcessingJobDto(j, metrics)
    ),
    errorCount: campaign._count.processingErrors,
    activity,
  };
}

export async function createCampaign(
  input: CreateCampaignInput
): Promise<CampaignListItemDto> {
  const created = await prisma.campaign.create({
    data: {
      name: input.name,
      segmentDescription: input.segmentDescription?.trim() || null,
      batchSize: input.batchSize,
      status: "DRAFT",
      csvFileName: input.csvFileName ?? null,
      csvFileSize: input.csvFileSize ?? null,
      csvRowCount: input.csvRowCount ?? 0,
      icpFileName: input.icpFileName ?? null,
      icpFileSize: input.icpFileSize ?? null,
    },
    include: { _count: { select: { leads: true } } },
  });

  return toCampaignListItem(created, 0);
}

export async function updateCampaign(
  id: string,
  input: UpdateCampaignInput
): Promise<CampaignListItemDto> {
  const existing = await prisma.campaign.findUnique({ where: { id } });
  if (!existing) {
    throw new NotFoundError("Campaign not found.");
  }

  const updated = await prisma.campaign.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.segmentDescription !== undefined
        ? { segmentDescription: input.segmentDescription?.trim() || null }
        : {}),
      ...(input.batchSize !== undefined ? { batchSize: input.batchSize } : {}),
    },
    include: { _count: { select: { leads: true } } },
  });

  const qualifiedCount = await prisma.qualificationResult.count({
    where: { campaignId: id, qualified: true },
  });

  return toCampaignListItem(updated, qualifiedCount);
}

export async function deleteCampaign(id: string): Promise<{ id: string }> {
  const existing = await prisma.campaign.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!existing) {
    throw new NotFoundError("Campaign not found.");
  }

  await prisma.campaign.delete({ where: { id } });
  return { id };
}
