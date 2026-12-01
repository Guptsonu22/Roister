-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "IcpExtractionStatus" AS ENUM ('NOT_STARTED', 'EXTRACTED', 'SCANNED_OR_EMPTY', 'FAILED');

-- AlterTable
ALTER TABLE "campaigns" ADD COLUMN     "csvHeadersJson" JSONB,
ADD COLUMN     "icpExtractionError" TEXT,
ADD COLUMN     "icpExtractionStatus" "IcpExtractionStatus" NOT NULL DEFAULT 'NOT_STARTED',
ADD COLUMN     "importSessionId" TEXT,
ADD COLUMN     "importStatus" "ImportStatus" NOT NULL DEFAULT 'NOT_STARTED';

-- AlterTable
ALTER TABLE "leads" ADD COLUMN     "dropReason" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "leads_campaignId_rowNumber_key" ON "leads"("campaignId", "rowNumber");
