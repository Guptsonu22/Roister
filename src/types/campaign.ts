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
  status: CampaignStatusDto;
  csvFileName: string | null;
  icpFileName: string | null;
  csvRowCount: number;
  qualifiedCount: number;
  batchSize: number;
  createdAt: string;
  updatedAt: string;
}
