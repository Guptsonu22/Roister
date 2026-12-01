import { prisma } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";
import {
  formatCsvRow,
  formatQualifiedLeadCsvLine,
  QUALIFIED_CSV_HEADERS,
} from "@/lib/csv/export";
import {
  bulkPersistPostFitResults,
  type PostFitPersistRow,
} from "@/lib/pipeline/bulk-updates";
import { evaluateLeadPostFit } from "@/lib/pipeline/post-fit";
import { computeCampaignMetrics } from "@/services/campaign.service";
import type { CampaignMetricsDto } from "@/types/campaign";

export interface PostFitStepResultDto {
  campaignId: string;
  processedInBatch: number;
  qualifiedInBatch: number;
  personalEmailDropsInBatch: number;
  domainMismatchDropsInBatch: number;
  maxProcessedRowNumber: number;
  remainingPending: number;
  campaignStatus: string;
  metrics: CampaignMetricsDto;
}

export async function runPostFitStep(
  campaignId: string,
  options: { limit?: number; minRowNumber?: number } = {}
): Promise<PostFitStepResultDto> {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    select: {
      id: true,
      batchSize: true,
      csvRowCount: true,
      status: true,
    },
  });

  if (!campaign) {
    throw new NotFoundError("Campaign not found.");
  }

  // Safeguard: non-fit leads can never remain marked qualified
  await prisma.qualificationResult.updateMany({
    where: {
      campaignId,
      qualified: true,
      OR: [{ companyFit: "NO_FIT" }, { titleFit: "NO_FIT" }],
    },
    data: {
      qualified: false,
    },
  });

  const batchLimit = Math.min(250, Math.max(1, options.limit ?? campaign.batchSize));

  const queryPostFitBatch = (minRow: number) =>
    prisma.lead.findMany({
      where: {
        campaignId,
        preprocessingStatus: "VALID",
        ...(minRow > 0 ? { rowNumber: { gt: minRow } } : {}),
        qualificationResult: {
          is: {
            companyFit: "FIT",
            titleFit: "FIT",
            postFitStatus: "PENDING",
          },
        },
      },
      orderBy: { rowNumber: "asc" },
      take: batchLimit,
      select: {
        id: true,
        rowNumber: true,
        email: true,
        emailNormalized: true,
        firstName: true,
        lastName: true,
        fullName: true,
        companyName: true,
        companyDomain: true,
        companyWebsite: true,
        qualificationResult: {
          select: {
            companyFit: true,
            titleFit: true,
          },
        },
      },
    });

  let leadsToValidate = await queryPostFitBatch(options.minRowNumber ?? 0);
  if (leadsToValidate.length === 0 && (options.minRowNumber ?? 0) > 0) {
    leadsToValidate = await queryPostFitBatch(0);
  }

  let qualifiedInBatch = 0;
  let personalEmailDropsInBatch = 0;
  let domainMismatchDropsInBatch = 0;
  let maxProcessedRowNumber = options.minRowNumber ?? 0;
  const now = new Date();

  if (leadsToValidate.length > 0) {
    const persistRows: PostFitPersistRow[] = [];

    for (const lead of leadsToValidate) {
      if (lead.rowNumber > maxProcessedRowNumber) {
        maxProcessedRowNumber = lead.rowNumber;
      }

      const companyFit = lead.qualificationResult?.companyFit ?? "PENDING";
      const titleFit = lead.qualificationResult?.titleFit ?? "PENDING";
      const outcome = evaluateLeadPostFit({
        email: lead.email,
        emailNormalized: lead.emailNormalized,
        firstName: lead.firstName,
        lastName: lead.lastName,
        fullName: lead.fullName,
        companyName: lead.companyName,
        companyDomain: lead.companyDomain,
        companyWebsite: lead.companyWebsite,
        companyFit,
        titleFit,
      });

      if (outcome.qualified) qualifiedInBatch++;
      else if (outcome.postFitStatus === "DROPPED_PERSONAL_EMAIL")
        personalEmailDropsInBatch++;
      else if (outcome.postFitStatus === "DROPPED_DOMAIN_MISMATCH")
        domainMismatchDropsInBatch++;

      persistRows.push({
        leadId: lead.id,
        postFitStatus: outcome.postFitStatus,
        postFitReason: outcome.postFitReason,
        emailDomain: outcome.emailDomain,
        normalizedCompanyDomain: outcome.normalizedCompanyDomain,
        qualified: outcome.qualified,
        qualifiedAt: outcome.qualified ? now : null,
        cleanedFirstName: outcome.cleanedFirstName,
        cleanedLastName: outcome.cleanedLastName,
        cleanedCompanyName: outcome.cleanedCompanyName,
        finalStatus: outcome.finalStatus,
        dropReason: outcome.qualified ? null : outcome.postFitReason,
      });
    }

    await prisma.$transaction(
      async (tx) => {
        await bulkPersistPostFitResults(tx, persistRows, now);
      },
      { timeout: 30_000 }
    );
  }

  const metrics = await computeCampaignMetrics(campaignId, campaign.csvRowCount);

  let nextStatus = campaign.status;
  if (
    metrics.remainingAfterPreprocessing > 0 &&
    metrics.companyPendingCount === 0 &&
    metrics.titlePendingCount === 0 &&
    metrics.postFitPendingCount === 0 &&
    metrics.companyErrorCount === 0 &&
    metrics.titleErrorCount === 0
  ) {
    nextStatus = "COMPLETED";
    await prisma.campaign.update({
      where: { id: campaignId },
      data: { status: "COMPLETED" },
    });
  }

  return {
    campaignId,
    processedInBatch: leadsToValidate.length,
    qualifiedInBatch,
    personalEmailDropsInBatch,
    domainMismatchDropsInBatch,
    maxProcessedRowNumber,
    remainingPending: metrics.postFitPendingCount,
    campaignStatus: nextStatus,
    metrics,
  };
}

export async function createQualifiedCsvDownloadStream(
  campaignId: string
): Promise<{
  fileName: string;
  stream: ReadableStream<Uint8Array>;
}> {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    select: { id: true, name: true },
  });

  if (!campaign) {
    throw new NotFoundError("Campaign not found.");
  }

  const slug =
    campaign.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "campaign";

  const encoder = new TextEncoder();
  const BATCH_SIZE = 500;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        // UTF-8 BOM + CSV Header row
        controller.enqueue(
          encoder.encode(`\uFEFF${formatCsvRow([...QUALIFIED_CSV_HEADERS])}`)
        );

        let lastRowNumber = 0;

        while (true) {
          const rows = await prisma.lead.findMany({
            where: {
              campaignId,
              rowNumber: { gt: lastRowNumber },
              finalStatus: "QUALIFIED",
              qualificationResult: {
                is: {
                  companyFit: "FIT",
                  titleFit: "FIT",
                  postFitStatus: "PASSED",
                  qualified: true,
                },
              },
            },
            orderBy: { rowNumber: "asc" },
            take: BATCH_SIZE,
            select: {
              rowNumber: true,
              email: true,
              cleanedFirstName: true,
              cleanedLastName: true,
              firstName: true,
              lastName: true,
              fullName: true,
              jobTitle: true,
              cleanedCompanyName: true,
              companyName: true,
              companyDomain: true,
              industry: true,
              employeeCount: true,
              employeeCountRaw: true,
              location: true,
              qualificationResult: {
                select: {
                  normalizedCompanyDomain: true,
                  companyFitReason: true,
                  titleFitReason: true,
                },
              },
            },
          });

          if (rows.length === 0) break;

          let chunkText = "";
          for (const row of rows) {
            chunkText += formatQualifiedLeadCsvLine({
              email: row.email,
              cleanedFirstName: row.cleanedFirstName,
              cleanedLastName: row.cleanedLastName,
              firstName: row.firstName,
              lastName: row.lastName,
              fullName: row.fullName,
              jobTitle: row.jobTitle,
              cleanedCompanyName: row.cleanedCompanyName,
              companyName: row.companyName,
              normalizedCompanyDomain:
                row.qualificationResult?.normalizedCompanyDomain ?? null,
              companyDomain: row.companyDomain,
              industry: row.industry,
              employeeCount: row.employeeCount,
              employeeCountRaw: row.employeeCountRaw,
              location: row.location,
              companyFitReason: row.qualificationResult?.companyFitReason ?? null,
              titleFitReason: row.qualificationResult?.titleFitReason ?? null,
            });
            lastRowNumber = row.rowNumber;
          }

          controller.enqueue(encoder.encode(chunkText));
        }

        controller.close();
      } catch (err) {
        controller.error(err);
      }
    },
  });

  return {
    fileName: `${slug}-qualified-leads.csv`,
    stream,
  };
}
