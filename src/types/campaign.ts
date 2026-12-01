export type CampaignStatusDto =
  | "DRAFT"
  | "READY"
  | "PROCESSING"
  | "PAUSED"
  | "COMPLETED"
  | "FAILED";

export type JobStatusDto =
  | "QUEUED"
  | "RUNNING"
  | "PAUSED"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export type PipelineStageDto =
  | "PREPROCESSING"
  | "PROMPT_GENERATION"
  | "COMPANY_FIT"
  | "TITLE_FIT"
  | "POST_FIT"
  | "FINALIZING";

export interface CampaignMetricsDto {
  totalImported: number;
  blankEmailDrops: number;
  malformedEmailDrops: number;
  duplicateEmailDrops: number;
  parseErrors: number;
  remainingAfterPreprocessing: number;
  companyFitCount: number;
  companyNoFitCount: number;
  titleFitCount: number;
  titleNoFitCount: number;
  personalEmailDrops: number;
  domainMismatchDrops: number;
  finalQualifiedLeads: number;
}

export interface CampaignListItemDto {
  id: string;
  name: string;
  segmentDescription: string | null;
  status: CampaignStatusDto;
  csvFileName: string | null;
  csvFileSize: number | null;
  icpFileName: string | null;
  icpFileSize: number | null;
  importedLeadCount: number;
  qualifiedLeadCount: number;
  batchSize: number;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedCampaignsDto {
  items: CampaignListItemDto[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ActivityEventDto {
  id: string;
  campaignId: string;
  campaignName: string;
  kind: "CAMPAIGN_CREATED" | "JOB_EVENT" | "CAMPAIGN_UPDATED";
  title: string;
  description: string;
  status: CampaignStatusDto | JobStatusDto;
  timestamp: string;
}

export interface DashboardSummaryDto {
  stats: {
    totalCampaigns: number;
    totalImportedLeads: number;
    totalQualifiedLeads: number;
    processingCampaigns: number;
  };
  recentCampaigns: CampaignListItemDto[];
  activity: ActivityEventDto[];
}

export interface CampaignPromptDto {
  id: string;
  type: "COMPANY_FIT" | "TITLE_FIT";
  promptText: string;
  generatedPromptText: string;
  isCustom: boolean;
  version: number;
  updatedAt: string;
}

export interface ProcessingJobDto {
  id: string;
  status: JobStatusDto;
  currentStage: PipelineStageDto;
  batchSize: number;
  totalLeads: number;
  processedLeads: number;
  completedBatches: number;
  lastLeadRow: number;
  pauseRequested: boolean;
  heartbeatAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface CampaignDetailDto {
  id: string;
  name: string;
  segmentDescription: string | null;
  status: CampaignStatusDto;
  batchSize: number;
  csvFileName: string | null;
  csvFileSize: number | null;
  csvRowCount: number;
  icpFileName: string | null;
  icpFileSize: number | null;
  icpExtracted: boolean;
  createdAt: string;
  updatedAt: string;
  metrics: CampaignMetricsDto;
  prompts: CampaignPromptDto[];
  jobs: ProcessingJobDto[];
  errorCount: number;
  activity: ActivityEventDto[];
}
