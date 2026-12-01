-- AlterTable
ALTER TABLE "processing_jobs"
ADD COLUMN "failedLeads" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "stageCompletedBatches" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "stageProcessedLeads" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "stageStartedAt" TIMESTAMP(3),
ADD COLUMN "cancelRequested" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "retryErrors" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "activeBatchLock" TEXT,
ADD COLUMN "lockedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "leads_campaignId_preprocessingStatus_rowNumber_idx" ON "leads"("campaignId", "preprocessingStatus", "rowNumber");

-- CreateIndex
CREATE INDEX "leads_campaignId_employeeCount_idx" ON "leads"("campaignId", "employeeCount");

-- CreateIndex
CREATE INDEX "leads_campaignId_industry_idx" ON "leads"("campaignId", "industry");

-- CreateIndex
CREATE INDEX "qualification_results_campaignId_companyFit_titleFit_postFitStatus_idx" ON "qualification_results"("campaignId", "companyFit", "titleFit", "postFitStatus");
