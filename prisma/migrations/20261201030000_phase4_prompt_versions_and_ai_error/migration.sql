-- AlterEnum
ALTER TYPE "LeadFinalStatus" ADD VALUE 'ERROR';

-- AlterTable
ALTER TABLE "qualification_results" ADD COLUMN     "companyFitPromptVersion" INTEGER,
ADD COLUMN     "titleFitPromptVersion" INTEGER;
