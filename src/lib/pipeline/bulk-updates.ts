import { Prisma } from "@prisma/client";

export interface CompanyFitPersistRow {
  leadId: string;
  companyKey: string;
  companyFit: "FIT" | "NO_FIT" | "ERROR";
  reason: string;
  model: string | null;
  promptVersion: number;
  finalStatus: "PENDING" | "COMPANY_NO_FIT" | "ERROR";
}

export interface TitleFitPersistRow {
  leadId: string;
  titleFit: "FIT" | "NO_FIT" | "ERROR";
  reason: string;
  model: string | null;
  promptVersion: number;
  finalStatus: "PENDING" | "TITLE_NO_FIT" | "ERROR";
}

export interface PostFitPersistRow {
  leadId: string;
  postFitStatus:
    | "PASSED"
    | "DROPPED_PERSONAL_EMAIL"
    | "DROPPED_DOMAIN_MISMATCH";
  postFitReason: string;
  emailDomain: string | null;
  normalizedCompanyDomain: string | null;
  qualified: boolean;
  qualifiedAt: Date | null;
  cleanedFirstName: string | null;
  cleanedLastName: string | null;
  cleanedCompanyName: string | null;
  finalStatus: "QUALIFIED" | "DROPPED_POST_FIT";
  dropReason: string | null;
}

const SQL_CHUNK_SIZE = 250;

function chunkItems<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function bulkUpdateLeadFinalStatuses(
  tx: Prisma.TransactionClient,
  rows: Array<{ leadId: string; finalStatus: string }>,
  now: Date
): Promise<void> {
  for (const chunk of chunkItems(rows, SQL_CHUNK_SIZE)) {
    const values = Prisma.join(
      chunk.map(
        (r) =>
          Prisma.sql`(${r.leadId}::text, ${r.finalStatus}::"LeadFinalStatus")`
      )
    );
    await tx.$executeRaw`
      UPDATE "leads" AS l
      SET
        "finalStatus" = v."finalStatus",
        "updatedAt" = ${now}::timestamp(3)
      FROM (VALUES ${values}) AS v("leadId", "finalStatus")
      WHERE l."id" = v."leadId"
    `;
  }
}

/**
 * Persists a batch of Company-Fit classification results in two set-based
 * SQL statements inside an active transaction instead of N*2 round trips.
 */
export async function bulkPersistCompanyFitResults(
  tx: Prisma.TransactionClient,
  rows: CompanyFitPersistRow[],
  now: Date
): Promise<void> {
  if (rows.length === 0) return;

  for (const chunk of chunkItems(rows, SQL_CHUNK_SIZE)) {
    const values = Prisma.join(
      chunk.map(
        (r) =>
          Prisma.sql`(
            ${r.leadId}::text,
            ${r.companyKey}::text,
            ${r.companyFit}::"FitStatus",
            ${r.reason}::text,
            ${r.model}::text,
            ${r.promptVersion}::integer
          )`
      )
    );

    await tx.$executeRaw`
      UPDATE "qualification_results" AS qr
      SET
        "companyKey" = v."companyKey",
        "companyFit" = v."companyFit",
        "companyFitReason" = v."companyFitReason",
        "companyFitModel" = v."companyFitModel",
        "companyFitPromptVersion" = v."companyFitPromptVersion",
        "companyFitAt" = ${now}::timestamp(3),
        "titleFit" = CASE
          WHEN v."companyFit" = 'NO_FIT'::"FitStatus" THEN 'SKIPPED'::"TitleFitStatus"
          WHEN v."companyFit" = 'FIT'::"FitStatus" AND qr."titleFit" = 'SKIPPED'::"TitleFitStatus" THEN 'PENDING'::"TitleFitStatus"
          ELSE qr."titleFit"
        END,
        "updatedAt" = ${now}::timestamp(3)
      FROM (VALUES ${values}) AS v(
        "leadId",
        "companyKey",
        "companyFit",
        "companyFitReason",
        "companyFitModel",
        "companyFitPromptVersion"
      )
      WHERE qr."leadId" = v."leadId"
    `;
  }

  await bulkUpdateLeadFinalStatuses(tx, rows, now);
}

/**
 * Persists a batch of Title-Fit classification results cleanly in bulk.
 */
export async function bulkPersistTitleFitResults(
  tx: Prisma.TransactionClient,
  rows: TitleFitPersistRow[],
  now: Date
): Promise<void> {
  if (rows.length === 0) return;

  for (const chunk of chunkItems(rows, SQL_CHUNK_SIZE)) {
    const values = Prisma.join(
      chunk.map(
        (r) =>
          Prisma.sql`(
            ${r.leadId}::text,
            ${r.titleFit}::"TitleFitStatus",
            ${r.reason}::text,
            ${r.model}::text,
            ${r.promptVersion}::integer
          )`
      )
    );

    await tx.$executeRaw`
      UPDATE "qualification_results" AS qr
      SET
        "titleFit" = v."titleFit",
        "titleFitReason" = v."titleFitReason",
        "titleFitModel" = v."titleFitModel",
        "titleFitPromptVersion" = v."titleFitPromptVersion",
        "titleFitAt" = ${now}::timestamp(3),
        "updatedAt" = ${now}::timestamp(3)
      FROM (VALUES ${values}) AS v(
        "leadId",
        "titleFit",
        "titleFitReason",
        "titleFitModel",
        "titleFitPromptVersion"
      )
      WHERE qr."leadId" = v."leadId"
    `;
  }

  await bulkUpdateLeadFinalStatuses(tx, rows, now);
}

/**
 * Persists a batch of post-fit domain checks, cleaned names, and final status
 * in set-based SQL updates.
 */
export async function bulkPersistPostFitResults(
  tx: Prisma.TransactionClient,
  rows: PostFitPersistRow[],
  now: Date
): Promise<void> {
  if (rows.length === 0) return;

  for (const chunk of chunkItems(rows, SQL_CHUNK_SIZE)) {
    const qualValues = Prisma.join(
      chunk.map(
        (r) =>
          Prisma.sql`(
            ${r.leadId}::text,
            ${r.postFitStatus}::"PostFitStatus",
            ${r.postFitReason}::text,
            ${r.emailDomain}::text,
            ${r.normalizedCompanyDomain}::text,
            ${r.qualified}::boolean,
            ${r.qualifiedAt}::timestamp(3)
          )`
      )
    );

    await tx.$executeRaw`
      UPDATE "qualification_results" AS qr
      SET
        "postFitStatus" = v."postFitStatus",
        "postFitReason" = v."postFitReason",
        "emailDomain" = v."emailDomain",
        "normalizedCompanyDomain" = v."normalizedCompanyDomain",
        "qualified" = v."qualified",
        "qualifiedAt" = v."qualifiedAt",
        "updatedAt" = ${now}::timestamp(3)
      FROM (VALUES ${qualValues}) AS v(
        "leadId",
        "postFitStatus",
        "postFitReason",
        "emailDomain",
        "normalizedCompanyDomain",
        "qualified",
        "qualifiedAt"
      )
      WHERE qr."leadId" = v."leadId"
    `;

    const leadValues = Prisma.join(
      chunk.map(
        (r) =>
          Prisma.sql`(
            ${r.leadId}::text,
            ${r.cleanedFirstName}::text,
            ${r.cleanedLastName}::text,
            ${r.cleanedCompanyName}::text,
            ${r.finalStatus}::"LeadFinalStatus",
            ${r.dropReason}::text
          )`
      )
    );

    await tx.$executeRaw`
      UPDATE "leads" AS l
      SET
        "cleanedFirstName" = v."cleanedFirstName",
        "cleanedLastName" = v."cleanedLastName",
        "cleanedCompanyName" = v."cleanedCompanyName",
        "finalStatus" = v."finalStatus",
        "dropReason" = v."dropReason",
        "updatedAt" = ${now}::timestamp(3)
      FROM (VALUES ${leadValues}) AS v(
        "leadId",
        "cleanedFirstName",
        "cleanedLastName",
        "cleanedCompanyName",
        "finalStatus",
        "dropReason"
      )
      WHERE l."id" = v."leadId"
    `;
  }
}
