-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "CampaignStatus" AS ENUM ('DRAFT', 'READY', 'PROCESSING', 'PAUSED', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "PromptType" AS ENUM ('COMPANY_FIT', 'TITLE_FIT');

-- CreateEnum
CREATE TYPE "PreprocessingStatus" AS ENUM ('PENDING', 'VALID', 'DROPPED_BLANK_EMAIL', 'DROPPED_MALFORMED_EMAIL', 'DROPPED_DUPLICATE_EMAIL', 'PARSE_ERROR');

-- CreateEnum
CREATE TYPE "LeadFinalStatus" AS ENUM ('PENDING', 'DROPPED_PREPROCESSING', 'COMPANY_NO_FIT', 'TITLE_NO_FIT', 'DROPPED_POST_FIT', 'QUALIFIED');

-- CreateEnum
CREATE TYPE "FitStatus" AS ENUM ('PENDING', 'FIT', 'NO_FIT', 'ERROR');

-- CreateEnum
CREATE TYPE "TitleFitStatus" AS ENUM ('PENDING', 'SKIPPED', 'FIT', 'NO_FIT', 'ERROR');

-- CreateEnum
CREATE TYPE "PostFitStatus" AS ENUM ('PENDING', 'PASSED', 'DROPPED_PERSONAL_EMAIL', 'DROPPED_DOMAIN_MISMATCH');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('QUEUED', 'RUNNING', 'PAUSED', 'COMPLETED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PipelineStage" AS ENUM ('PREPROCESSING', 'PROMPT_GENERATION', 'COMPANY_FIT', 'TITLE_FIT', 'POST_FIT', 'FINALIZING');

-- CreateTable
CREATE TABLE "campaigns" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "CampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "csvFileName" TEXT,
    "csvRowCount" INTEGER NOT NULL DEFAULT 0,
    "icpFileName" TEXT,
    "icpRawText" TEXT,
    "icpSummaryJson" JSONB,
    "batchSize" INTEGER NOT NULL DEFAULT 150,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_prompts" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "type" "PromptType" NOT NULL,
    "promptText" TEXT NOT NULL,
    "generatedPromptText" TEXT NOT NULL,
    "isCustom" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "campaign_prompts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leads" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "rawJson" JSONB NOT NULL,
    "email" TEXT,
    "emailNormalized" TEXT,
    "firstName" TEXT,
    "lastName" TEXT,
    "fullName" TEXT,
    "cleanedFirstName" TEXT,
    "cleanedLastName" TEXT,
    "jobTitle" TEXT,
    "companyName" TEXT,
    "cleanedCompanyName" TEXT,
    "companyDomain" TEXT,
    "companyWebsite" TEXT,
    "companyDescription" TEXT,
    "industry" TEXT,
    "employeeCount" INTEGER,
    "employeeCountRaw" TEXT,
    "location" TEXT,
    "preprocessingStatus" "PreprocessingStatus" NOT NULL DEFAULT 'PENDING',
    "finalStatus" "LeadFinalStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qualification_results" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "companyKey" TEXT,
    "companyFit" "FitStatus" NOT NULL DEFAULT 'PENDING',
    "companyFitReason" TEXT,
    "companyFitModel" TEXT,
    "companyFitAt" TIMESTAMP(3),
    "titleFit" "TitleFitStatus" NOT NULL DEFAULT 'PENDING',
    "titleFitReason" TEXT,
    "titleFitModel" TEXT,
    "titleFitAt" TIMESTAMP(3),
    "postFitStatus" "PostFitStatus" NOT NULL DEFAULT 'PENDING',
    "postFitReason" TEXT,
    "emailDomain" TEXT,
    "normalizedCompanyDomain" TEXT,
    "qualified" BOOLEAN NOT NULL DEFAULT false,
    "qualifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "qualification_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "processing_jobs" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "status" "JobStatus" NOT NULL DEFAULT 'QUEUED',
    "currentStage" "PipelineStage" NOT NULL DEFAULT 'PREPROCESSING',
    "batchSize" INTEGER NOT NULL DEFAULT 150,
    "totalLeads" INTEGER NOT NULL DEFAULT 0,
    "processedLeads" INTEGER NOT NULL DEFAULT 0,
    "completedBatches" INTEGER NOT NULL DEFAULT 0,
    "lastLeadRow" INTEGER NOT NULL DEFAULT 0,
    "pauseRequested" BOOLEAN NOT NULL DEFAULT false,
    "heartbeatAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "processing_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "processing_errors" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "jobId" TEXT,
    "leadId" TEXT,
    "stage" TEXT NOT NULL,
    "rowNumber" INTEGER,
    "rawRow" JSONB,
    "errorCode" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "processing_errors_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "campaigns_status_createdAt_idx" ON "campaigns"("status", "createdAt");

-- CreateIndex
CREATE INDEX "campaigns_createdAt_idx" ON "campaigns"("createdAt");

-- CreateIndex
CREATE INDEX "campaign_prompts_campaignId_idx" ON "campaign_prompts"("campaignId");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_prompts_campaignId_type_key" ON "campaign_prompts"("campaignId", "type");

-- CreateIndex
CREATE INDEX "leads_campaignId_rowNumber_idx" ON "leads"("campaignId", "rowNumber");

-- CreateIndex
CREATE INDEX "leads_campaignId_emailNormalized_idx" ON "leads"("campaignId", "emailNormalized");

-- CreateIndex
CREATE INDEX "leads_campaignId_preprocessingStatus_idx" ON "leads"("campaignId", "preprocessingStatus");

-- CreateIndex
CREATE INDEX "leads_campaignId_finalStatus_idx" ON "leads"("campaignId", "finalStatus");

-- CreateIndex
CREATE UNIQUE INDEX "qualification_results_leadId_key" ON "qualification_results"("leadId");

-- CreateIndex
CREATE INDEX "qualification_results_campaignId_companyFit_idx" ON "qualification_results"("campaignId", "companyFit");

-- CreateIndex
CREATE INDEX "qualification_results_campaignId_titleFit_idx" ON "qualification_results"("campaignId", "titleFit");

-- CreateIndex
CREATE INDEX "qualification_results_campaignId_postFitStatus_idx" ON "qualification_results"("campaignId", "postFitStatus");

-- CreateIndex
CREATE INDEX "qualification_results_campaignId_qualified_idx" ON "qualification_results"("campaignId", "qualified");

-- CreateIndex
CREATE INDEX "qualification_results_campaignId_companyKey_idx" ON "qualification_results"("campaignId", "companyKey");

-- CreateIndex
CREATE INDEX "processing_jobs_campaignId_status_idx" ON "processing_jobs"("campaignId", "status");

-- CreateIndex
CREATE INDEX "processing_jobs_status_heartbeatAt_idx" ON "processing_jobs"("status", "heartbeatAt");

-- CreateIndex
CREATE INDEX "processing_errors_campaignId_stage_idx" ON "processing_errors"("campaignId", "stage");

-- CreateIndex
CREATE INDEX "processing_errors_jobId_idx" ON "processing_errors"("jobId");

-- AddForeignKey
ALTER TABLE "campaign_prompts" ADD CONSTRAINT "campaign_prompts_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qualification_results" ADD CONSTRAINT "qualification_results_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qualification_results" ADD CONSTRAINT "qualification_results_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "processing_jobs" ADD CONSTRAINT "processing_jobs_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "processing_errors" ADD CONSTRAINT "processing_errors_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "processing_errors" ADD CONSTRAINT "processing_errors_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "processing_jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "processing_errors" ADD CONSTRAINT "processing_errors_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

