export type CampaignStatusDto =
  | "DRAFT"
  | "READY"
  | "PROCESSING"
  | "PAUSED"
  | "COMPLETED"
  | "FAILED";

export type ImportStatusDto =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "FAILED";

export type IcpExtractionStatusDto =
  | "NOT_STARTED"
  | "EXTRACTED"
  | "SCANNED_OR_EMPTY"
  | "FAILED";

export type PreprocessingStatusDto =
  | "PENDING"
  | "VALID"
  | "DROPPED_BLANK_EMAIL"
  | "DROPPED_MALFORMED_EMAIL"
  | "DROPPED_DUPLICATE_EMAIL"
  | "PARSE_ERROR";

export type LeadFinalStatusDto =
  | "PENDING"
  | "DROPPED_PREPROCESSING"
  | "COMPANY_NO_FIT"
  | "TITLE_NO_FIT"
  | "DROPPED_POST_FIT"
  | "QUALIFIED"
  | "ERROR";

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

export type FitStatusDto = "PENDING" | "FIT" | "NO_FIT" | "ERROR";

export type TitleFitStatusDto =
  | "PENDING"
  | "SKIPPED"
  | "FIT"
  | "NO_FIT"
  | "ERROR";

export type PostFitStatusDto =
  | "PENDING"
  | "PASSED"
  | "DROPPED_PERSONAL_EMAIL"
  | "DROPPED_DOMAIN_MISMATCH";

export interface IcpBasicSummaryDto {
  numPages?: number;
  wordCount?: number;
  charCount?: number;
  previewExcerpt?: string;
  organization?: string;
  overview?: string;
  targetIndustries?: string[];
  employeeSizeRange?: string;
  targetGeographies?: string[];
  primaryDecisionMakers?: string[];
  secondaryDecisionMakers?: string[];
  positiveSignals?: string[];
  disqualifyingSignals?: string[];
}

export interface CampaignMetricsDto {
  totalImported: number;
  blankEmailDrops: number;
  malformedEmailDrops: number;
  duplicateEmailDrops: number;
  parseErrors: number;
  remainingAfterPreprocessing: number;
  companyFitCount: number;
  companyNoFitCount: number;
  companyErrorCount: number;
  companyPendingCount: number;
  titleFitCount: number;
  titleNoFitCount: number;
  titleErrorCount: number;
  titlePendingCount: number;
  postFitPendingCount: number;
  personalEmailDrops: number;
  domainMismatchDrops: number;
  finalQualifiedLeads: number;
}

export interface CampaignListItemDto {
  id: string;
  name: string;
  segmentDescription: string | null;
  status: CampaignStatusDto;
  importStatus: ImportStatusDto;
  icpExtractionStatus: IcpExtractionStatusDto;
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
  pipelineMetrics: CampaignMetricsDto;
  activeJobs: Array<ProcessingJobDto & { campaignName: string }>;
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
  campaignId: string;
  status: JobStatusDto;
  currentStage: PipelineStageDto;
  batchSize: number;
  totalLeads: number;
  processedLeads: number;
  failedLeads: number;
  pendingLeads: number;
  percentage: number;
  completedBatches: number;
  stageCompletedBatches: number;
  stageProcessedLeads: number;
  stageStartedAt: string | null;
  lastLeadRow: number;
  pauseRequested: boolean;
  cancelRequested: boolean;
  retryErrors: boolean;
  isStale: boolean;
  estimatedSecondsRemaining: number | null;
  heartbeatAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface ProcessingErrorDto {
  id: string;
  stage: string;
  rowNumber: number | null;
  errorCode: string;
  message: string;
  rawRow: unknown;
  createdAt: string;
}

export interface PaginatedProcessingErrorsDto {
  items: ProcessingErrorDto[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface LeadPreviewItemDto {
  id: string;
  rowNumber: number;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  cleanedFirstName: string | null;
  cleanedLastName: string | null;
  jobTitle: string | null;
  companyName: string | null;
  cleanedCompanyName: string | null;
  companyDomain: string | null;
  industry: string | null;
  employeeCount: number | null;
  employeeCountRaw: string | null;
  location: string | null;
  preprocessingStatus: PreprocessingStatusDto;
  finalStatus: LeadFinalStatusDto;
  dropReason: string | null;
  qualificationResult: {
    companyFit: FitStatusDto;
    companyFitReason: string | null;
    companyFitModel: string | null;
    companyFitPromptVersion: number | null;
    titleFit: TitleFitStatusDto;
    titleFitReason: string | null;
    titleFitModel: string | null;
    titleFitPromptVersion: number | null;
    postFitStatus: PostFitStatusDto;
    postFitReason: string | null;
    emailDomain: string | null;
    normalizedCompanyDomain: string | null;
    qualified: boolean;
    qualifiedAt: string | null;
  } | null;
}

export interface PaginatedLeadsPreviewDto {
  items: LeadPreviewItemDto[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface CampaignDetailDto {
  id: string;
  name: string;
  segmentDescription: string | null;
  status: CampaignStatusDto;
  importStatus: ImportStatusDto;
  icpExtractionStatus: IcpExtractionStatusDto;
  icpExtractionError: string | null;
  icpRawText: string | null;
  icpSummaryJson: IcpBasicSummaryDto | Record<string, unknown> | null;
  csvHeaders: string[];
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
