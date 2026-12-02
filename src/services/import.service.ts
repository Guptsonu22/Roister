import { Readable } from "node:stream";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { BadRequestError, ConflictError, NotFoundError } from "@/lib/errors";
import {
  hasMappedEmailColumn,
  mapCsvRowToLeadFields,
  type MappedLeadFields,
} from "@/lib/csv/column-mapper";
import {
  streamParseCsvInBatches,
  type ParsedCsvBatchResult,
} from "@/lib/csv/ingest";
import { evaluateLeadPreprocessing } from "@/lib/pipeline/preprocess";
import { extractIcpFromPdfBuffer } from "@/lib/pdf/extract-icp";
import { computeCampaignMetrics } from "@/services/campaign.service";
import type {
  CampaignMetricsDto,
  FitStatusDto,
  IcpExtractionStatusDto,
  ImportStatusDto,
  LeadFinalStatusDto,
  PaginatedLeadsPreviewDto,
  PaginatedProcessingErrorsDto,
  PostFitStatusDto,
  PreprocessingStatusDto,
  TitleFitStatusDto,
} from "@/types/campaign";

export interface CsvChunkUploadInput {
  importSessionId: string;
  chunkIndex: number;
  isLastChunk: boolean;
  startRowNumber: number;
  csvFileName: string;
  csvFileSize: number;
  csvChunk: string;
  replace?: boolean;
}

export interface CsvImportResultDto {
  campaignId: string;
  importSessionId: string;
  importStatus: ImportStatusDto;
  csvHeaders: string[];
  chunkRowsProcessed: number;
  chunkParseErrors: number;
  metrics: CampaignMetricsDto;
}

export interface IcpUploadResultDto {
  campaignId: string;
  icpFileName: string;
  icpFileSize: number;
  icpExtractionStatus: IcpExtractionStatusDto;
  icpExtractionError: string | null;
  icpSummaryJson: Record<string, unknown> | null;
  icpRawTextPreview: string | null;
}

async function persistParsedBatch(
  tx: Prisma.TransactionClient,
  campaignId: string,
  batch: ParsedCsvBatchResult
): Promise<{ insertedRows: number; errorCount: number }> {
  const mappedRows: Array<{
    rowNumber: number;
    mapped: MappedLeadFields | null;
    errorMessage?: string;
    rawRow?: unknown;
  }> = [];

  const candidateNormalizedEmails = new Set<string>();

  for (const item of batch.rows) {
    try {
      const mapped = mapCsvRowToLeadFields(item.record);
      if (mapped.email) {
        candidateNormalizedEmails.add(mapped.email.trim().toLowerCase());
      }
      mappedRows.push({ rowNumber: item.rowNumber, mapped });
    } catch (err) {
      mappedRows.push({
        rowNumber: item.rowNumber,
        mapped: null,
        errorMessage:
          err instanceof Error ? err.message : "Failed to map CSV row fields.",
        rawRow: item.record,
      });
    }
  }

  const seenEmailsNormalized = new Set<string>();
  if (candidateNormalizedEmails.size > 0) {
    const existingValidLeads = await tx.lead.findMany({
      where: {
        campaignId,
        preprocessingStatus: "VALID",
        emailNormalized: { in: Array.from(candidateNormalizedEmails) },
      },
      select: { emailNormalized: true },
    });
    for (const existing of existingValidLeads) {
      if (existing.emailNormalized) {
        seenEmailsNormalized.add(existing.emailNormalized);
      }
    }
  }

  const leadsToInsert: Prisma.LeadCreateManyInput[] = [];
  const errorsToInsert: Prisma.ProcessingErrorCreateManyInput[] = [];

  for (const parseErr of batch.errors) {
    errorsToInsert.push({
      campaignId,
      stage: "IMPORT",
      rowNumber: parseErr.rowNumber,
      errorCode: parseErr.errorCode,
      message: parseErr.message,
      rawRow: (parseErr.rawRow ?? Prisma.JsonNull) as Prisma.InputJsonValue,
    });
    leadsToInsert.push({
      campaignId,
      rowNumber: parseErr.rowNumber,
      rawJson: (parseErr.rawRow ?? {}) as Prisma.InputJsonValue,
      preprocessingStatus: "PARSE_ERROR",
      finalStatus: "DROPPED_PREPROCESSING",
      dropReason: parseErr.message,
    });
  }

  for (const entry of mappedRows) {
    if (!entry.mapped) {
      const message = entry.errorMessage ?? "Row mapping failed.";
      errorsToInsert.push({
        campaignId,
        stage: "IMPORT",
        rowNumber: entry.rowNumber,
        errorCode: "CSV_ROW_MAPPING_ERROR",
        message,
        rawRow: (entry.rawRow ?? Prisma.JsonNull) as Prisma.InputJsonValue,
      });
      leadsToInsert.push({
        campaignId,
        rowNumber: entry.rowNumber,
        rawJson: (entry.rawRow ?? {}) as Prisma.InputJsonValue,
        preprocessingStatus: "PARSE_ERROR",
        finalStatus: "DROPPED_PREPROCESSING",
        dropReason: message,
      });
      continue;
    }

    const { mapped } = entry;
    const outcome = evaluateLeadPreprocessing(
      mapped.email,
      seenEmailsNormalized
    );

    leadsToInsert.push({
      campaignId,
      rowNumber: entry.rowNumber,
      rawJson: mapped.sanitizedRawJson as Prisma.InputJsonValue,
      email: mapped.email,
      emailNormalized: outcome.emailNormalized,
      firstName: mapped.firstName,
      lastName: mapped.lastName,
      fullName: mapped.fullName,
      jobTitle: mapped.jobTitle,
      companyName: mapped.companyName,
      companyDomain: mapped.companyDomain,
      companyWebsite: mapped.companyWebsite,
      companyDescription: mapped.companyDescription,
      industry: mapped.industry,
      employeeCount: mapped.employeeCount,
      employeeCountRaw: mapped.employeeCountRaw,
      location: mapped.location,
      preprocessingStatus: outcome.preprocessingStatus,
      finalStatus: outcome.finalStatus,
      dropReason: outcome.dropReason,
    });
  }

  if (leadsToInsert.length > 0) {
    await tx.lead.createMany({
      data: leadsToInsert,
      skipDuplicates: true,
    });
  }

  if (errorsToInsert.length > 0) {
    await tx.processingError.createMany({
      data: errorsToInsert,
    });
  }

  return {
    insertedRows: leadsToInsert.length,
    errorCount: errorsToInsert.length,
  };
}

async function failCsvImportWithError(
  campaignId: string,
  errorCode: string,
  message: string
): Promise<never> {
  await prisma.$transaction([
    prisma.campaign.update({
      where: { id: campaignId },
      data: { importStatus: "FAILED" },
    }),
    prisma.processingError.create({
      data: {
        campaignId,
        stage: "IMPORT",
        errorCode,
        message,
      },
    }),
  ]);
  throw new BadRequestError(message);
}

export async function ingestCsvChunkForCampaign(
  campaignId: string,
  input: CsvChunkUploadInput
): Promise<CsvImportResultDto> {
  const existing = await prisma.campaign.findUnique({
    where: { id: campaignId },
    include: { _count: { select: { leads: true } } },
  });

  if (!existing) {
    throw new NotFoundError("Campaign not found.");
  }

  if (input.chunkIndex === 0) {
    const alreadyImported =
      existing.importStatus === "COMPLETED" ||
      (existing._count.leads > 0 && existing.importStatus !== "FAILED");
    if (alreadyImported && !input.replace) {
      throw new ConflictError(
        "A CSV file has already been imported for this campaign. Create a new campaign or pass replace=true to re-import."
      );
    }
  } else if (existing.importSessionId !== input.importSessionId) {
    throw new ConflictError(
      "Import session mismatch. Please restart the CSV upload."
    );
  }

  let detectedHeaders: string[] = Array.isArray(existing.csvHeadersJson)
    ? (existing.csvHeadersJson as string[])
    : [];
  let chunkRowsProcessed = 0;
  let chunkParseErrors = 0;

  if (input.chunkIndex === 0) {
    await prisma.$transaction(async (tx) => {
      if (input.replace || existing.importStatus === "FAILED") {
        await tx.lead.deleteMany({ where: { campaignId } });
        await tx.processingError.deleteMany({
          where: { campaignId, stage: { in: ["IMPORT", "PREPROCESSING"] } },
        });
      }

      await tx.campaign.update({
        where: { id: campaignId },
        data: {
          importSessionId: input.importSessionId,
          importStatus: "IN_PROGRESS",
          csvFileName: input.csvFileName,
          csvFileSize: input.csvFileSize,
        },
      });
    }, { timeout: 30_000 });
  }

  await streamParseCsvInBatches(input.csvChunk, {
    startRowNumber: input.startRowNumber,
    batchSize: 250,
    onBatch: async (batch) => {
      if (batch.headers.length > 0 && detectedHeaders.length === 0) {
        detectedHeaders = batch.headers;
      }
      if (
        input.chunkIndex === 0 &&
        detectedHeaders.length > 0 &&
        !hasMappedEmailColumn(detectedHeaders)
      ) {
        await failCsvImportWithError(
          campaignId,
          "CSV_MISSING_EMAIL_COLUMN",
          "CSV must include an Email column (e.g., Email, Work Email, or Email Address)."
        );
      }
      const res = await prisma.$transaction(
        (tx) => persistParsedBatch(tx, campaignId, batch),
        { timeout: 30_000 }
      );
      chunkRowsProcessed += res.insertedRows;
      chunkParseErrors += res.errorCount;
    },
  });

  if (input.chunkIndex === 0 && detectedHeaders.length === 0) {
    await failCsvImportWithError(
      campaignId,
      "CSV_NO_HEADERS",
      "No CSV column headers detected."
    );
  }

  if (input.chunkIndex === 0 && !hasMappedEmailColumn(detectedHeaders)) {
    await failCsvImportWithError(
      campaignId,
      "CSV_MISSING_EMAIL_COLUMN",
      "CSV must include an Email column (e.g., Email, Work Email, or Email Address)."
    );
  }

  let finalImportStatus: ImportStatusDto = "IN_PROGRESS";

  if (input.isLastChunk) {
    const totalRowsInDb = await prisma.lead.count({ where: { campaignId } });
    if (totalRowsInDb === 0) {
      await failCsvImportWithError(
        campaignId,
        "CSV_EMPTY_DATA",
        "Uploaded CSV contains headers but no lead data rows."
      );
    }
    finalImportStatus = "COMPLETED";
    await prisma.campaign.update({
      where: { id: campaignId },
      data: {
        importStatus: "COMPLETED",
        csvRowCount: totalRowsInDb,
        csvHeadersJson: detectedHeaders as Prisma.InputJsonValue,
        status:
          existing.icpExtractionStatus === "EXTRACTED"
            ? "READY"
            : existing.status,
      },
    });
  } else if (input.chunkIndex === 0 && detectedHeaders.length > 0) {
    await prisma.campaign.update({
      where: { id: campaignId },
      data: {
        csvHeadersJson: detectedHeaders as Prisma.InputJsonValue,
      },
    });
  }

  const metrics = await computeCampaignMetrics(campaignId);

  return {
    campaignId,
    importSessionId: input.importSessionId,
    importStatus: finalImportStatus,
    csvHeaders: detectedHeaders,
    chunkRowsProcessed,
    chunkParseErrors,
    metrics,
  };
}

export async function ingestCsvMultipartStreamForCampaign(
  campaignId: string,
  file: File,
  options: { replace?: boolean } = {}
): Promise<CsvImportResultDto> {
  const existing = await prisma.campaign.findUnique({
    where: { id: campaignId },
    include: { _count: { select: { leads: true } } },
  });

  if (!existing) {
    throw new NotFoundError("Campaign not found.");
  }

  const alreadyImported =
    existing.importStatus === "COMPLETED" ||
    (existing._count.leads > 0 && existing.importStatus !== "FAILED");
  if (alreadyImported && !options.replace) {
    throw new ConflictError(
      "A CSV file has already been imported for this campaign."
    );
  }

  const importSessionId = crypto.randomUUID();

  await prisma.$transaction(async (tx) => {
    if (options.replace || existing.importStatus === "FAILED") {
      await tx.lead.deleteMany({ where: { campaignId } });
      await tx.processingError.deleteMany({
        where: { campaignId, stage: { in: ["IMPORT", "PREPROCESSING"] } },
      });
    }

    await tx.campaign.update({
      where: { id: campaignId },
      data: {
        importSessionId,
        importStatus: "IN_PROGRESS",
        csvFileName: file.name,
        csvFileSize: file.size,
      },
    });
  }, { timeout: 30_000 });

  const nodeReadable = Readable.fromWeb(
    file.stream() as unknown as import("node:stream/web").ReadableStream<Uint8Array>
  );

  let chunkRowsProcessed = 0;
  let chunkParseErrors = 0;
  let headers: string[] = [];

  try {
    const streamResult = await streamParseCsvInBatches(nodeReadable, {
      startRowNumber: 1,
      batchSize: 250,
      onBatch: async (batch) => {
        if (batch.headers.length > 0 && headers.length === 0) {
          headers = batch.headers;
        }
        if (headers.length > 0 && !hasMappedEmailColumn(headers)) {
          throw new BadRequestError(
            "CSV must include an Email column (e.g., Email, Work Email, or Email Address)."
          );
        }
        const res = await prisma.$transaction(
          (tx) => persistParsedBatch(tx, campaignId, batch),
          { timeout: 30_000 }
        );
        chunkRowsProcessed += res.insertedRows;
        chunkParseErrors += res.errorCount;
      },
    });

    if (streamResult.headers.length === 0) {
      throw new BadRequestError("No CSV column headers detected.");
    }
    if (!hasMappedEmailColumn(streamResult.headers)) {
      throw new BadRequestError(
        "CSV must include an Email column (e.g., Email, Work Email, or Email Address)."
      );
    }

    const totalRowsInDb = await prisma.lead.count({ where: { campaignId } });
    if (totalRowsInDb === 0) {
      throw new BadRequestError(
        "Uploaded CSV contains headers but no lead data rows."
      );
    }

    await prisma.campaign.update({
      where: { id: campaignId },
      data: {
        importStatus: "COMPLETED",
        csvRowCount: totalRowsInDb,
        csvHeadersJson: streamResult.headers as Prisma.InputJsonValue,
        status:
          existing.icpExtractionStatus === "EXTRACTED"
            ? "READY"
            : existing.status,
      },
    });

    const metrics = await computeCampaignMetrics(campaignId);

    return {
      campaignId,
      importSessionId,
      importStatus: "COMPLETED",
      csvHeaders: streamResult.headers,
      chunkRowsProcessed,
      chunkParseErrors,
      metrics,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "CSV import failed.";
    await prisma.$transaction([
      prisma.campaign.update({
        where: { id: campaignId },
        data: { importStatus: "FAILED" },
      }),
      prisma.processingError.create({
        data: {
          campaignId,
          stage: "IMPORT",
          errorCode:
            err instanceof BadRequestError
              ? "CSV_VALIDATION_ERROR"
              : "CSV_STREAM_ERROR",
          message,
        },
      }),
    ]).catch(() => {});
    throw err;
  }
}

export async function extractAndSaveIcpPdfForCampaign(
  campaignId: string,
  file: File
): Promise<IcpUploadResultDto> {
  const existing = await prisma.campaign.findUnique({
    where: { id: campaignId },
    select: { id: true, importStatus: true, status: true },
  });

  if (!existing) {
    throw new NotFoundError("Campaign not found.");
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const extraction = await extractIcpFromPdfBuffer(buffer);

  await prisma.$transaction(async (tx) => {
    await tx.processingError.deleteMany({
      where: { campaignId, stage: "ICP_EXTRACTION" },
    });

    if (extraction.status !== "EXTRACTED" && extraction.errorMessage) {
      await tx.processingError.create({
        data: {
          campaignId,
          stage: "ICP_EXTRACTION",
          errorCode: extraction.errorCode ?? "ICP_EXTRACTION_ERROR",
          message: extraction.errorMessage,
        },
      });
    }

    await tx.campaign.update({
      where: { id: campaignId },
      data: {
        icpFileName: file.name,
        icpFileSize: file.size,
        icpRawText: extraction.rawText,
        icpSummaryJson: extraction.summary
          ? ({ ...extraction.summary } as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        icpExtractionStatus: extraction.status,
        icpExtractionError: extraction.errorMessage,
        status:
          extraction.status === "EXTRACTED" &&
          existing.importStatus === "COMPLETED"
            ? "READY"
            : existing.status,
      },
    });
  }, { timeout: 30_000 });

  return {
    campaignId,
    icpFileName: file.name,
    icpFileSize: file.size,
    icpExtractionStatus: extraction.status,
    icpExtractionError: extraction.errorMessage,
    icpSummaryJson: extraction.summary
      ? { ...extraction.summary }
      : null,
    icpRawTextPreview: extraction.rawText
      ? extraction.rawText.slice(0, 800)
      : null,
  };
}

export async function listCampaignLeadsPreview(
  campaignId: string,
  query: {
    page: number;
    pageSize: number;
    search?: string;
    preprocessingStatus?: PreprocessingStatusDto | "ALL";
    companyFit?: FitStatusDto | "ALL";
    titleFit?: TitleFitStatusDto | "ALL";
    finalStatus?: LeadFinalStatusDto | "ALL";
    postFitStatus?: PostFitStatusDto | "ALL";
    industry?: string;
    sort?:
      | "row_asc"
      | "row_desc"
      | "name_asc"
      | "company_asc"
      | "employees_desc";
  }
): Promise<PaginatedLeadsPreviewDto> {
  const exists = await prisma.campaign.findUnique({
    where: { id: campaignId },
    select: { id: true },
  });
  if (!exists) {
    throw new NotFoundError("Campaign not found.");
  }

  const where: Prisma.LeadWhereInput = { campaignId };

  if (query.preprocessingStatus && query.preprocessingStatus !== "ALL") {
    where.preprocessingStatus = query.preprocessingStatus;
  }

  if (query.finalStatus && query.finalStatus !== "ALL") {
    where.finalStatus = query.finalStatus;
  }

  if (query.industry && query.industry.trim().length > 0) {
    where.industry = { contains: query.industry.trim(), mode: "insensitive" };
  }

  const qualWhere: Prisma.QualificationResultWhereInput = {};
  let hasQualFilter = false;
  if (query.companyFit && query.companyFit !== "ALL") {
    qualWhere.companyFit = query.companyFit;
    hasQualFilter = true;
  }
  if (query.titleFit && query.titleFit !== "ALL") {
    qualWhere.titleFit = query.titleFit;
    hasQualFilter = true;
  }
  if (query.postFitStatus && query.postFitStatus !== "ALL") {
    qualWhere.postFitStatus = query.postFitStatus;
    hasQualFilter = true;
  }
  if (hasQualFilter) {
    where.qualificationResult = { is: qualWhere };
  }

  if (query.search) {
    where.OR = [
      { email: { contains: query.search, mode: "insensitive" } },
      { firstName: { contains: query.search, mode: "insensitive" } },
      { lastName: { contains: query.search, mode: "insensitive" } },
      { cleanedFirstName: { contains: query.search, mode: "insensitive" } },
      { cleanedCompanyName: { contains: query.search, mode: "insensitive" } },
      { companyName: { contains: query.search, mode: "insensitive" } },
      { jobTitle: { contains: query.search, mode: "insensitive" } },
    ];
  }

  const orderBy: Prisma.LeadOrderByWithRelationInput[] =
    query.sort === "row_desc"
      ? [{ rowNumber: "desc" }]
      : query.sort === "name_asc"
        ? [{ cleanedFirstName: "asc" }, { firstName: "asc" }, { rowNumber: "asc" }]
        : query.sort === "company_asc"
          ? [{ cleanedCompanyName: "asc" }, { companyName: "asc" }, { rowNumber: "asc" }]
          : query.sort === "employees_desc"
            ? [{ employeeCount: "desc" }, { rowNumber: "asc" }]
            : [{ rowNumber: "asc" }];

  const skip = (query.page - 1) * query.pageSize;

  const [total, rows] = await Promise.all([
    prisma.lead.count({ where }),
    prisma.lead.findMany({
      where,
      orderBy,
      skip,
      take: query.pageSize,
      select: {
        id: true,
        rowNumber: true,
        email: true,
        firstName: true,
        lastName: true,
        fullName: true,
        cleanedFirstName: true,
        cleanedLastName: true,
        jobTitle: true,
        companyName: true,
        cleanedCompanyName: true,
        companyDomain: true,
        industry: true,
        employeeCount: true,
        employeeCountRaw: true,
        location: true,
        preprocessingStatus: true,
        finalStatus: true,
        dropReason: true,
        qualificationResult: {
          select: {
            companyFit: true,
            companyFitReason: true,
            companyFitModel: true,
            companyFitPromptVersion: true,
            titleFit: true,
            titleFitReason: true,
            titleFitModel: true,
            titleFitPromptVersion: true,
            postFitStatus: true,
            postFitReason: true,
            emailDomain: true,
            normalizedCompanyDomain: true,
            qualified: true,
            qualifiedAt: true,
          },
        },
      },
    }),
  ]);

  return {
    items: rows.map((row) => ({
      ...row,
      qualificationResult: row.qualificationResult
        ? {
            ...row.qualificationResult,
            qualifiedAt:
              row.qualificationResult.qualifiedAt?.toISOString() ?? null,
          }
        : null,
    })),
    total,
    page: query.page,
    pageSize: query.pageSize,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

export async function listCampaignProcessingErrors(
  campaignId: string,
  query: { page: number; pageSize: number; stage?: string }
): Promise<PaginatedProcessingErrorsDto> {
  const exists = await prisma.campaign.findUnique({
    where: { id: campaignId },
    select: { id: true },
  });
  if (!exists) {
    throw new NotFoundError("Campaign not found.");
  }

  const where: Prisma.ProcessingErrorWhereInput = {
    campaignId,
    ...(query.stage && query.stage !== "ALL" ? { stage: query.stage } : {}),
  };

  const skip = (query.page - 1) * query.pageSize;

  const [total, rows] = await Promise.all([
    prisma.processingError.count({ where }),
    prisma.processingError.findMany({
      where,
      orderBy: [{ rowNumber: "asc" }, { createdAt: "desc" }],
      skip,
      take: query.pageSize,
    }),
  ]);

  return {
    items: rows.map((r) => ({
      id: r.id,
      stage: r.stage,
      rowNumber: r.rowNumber,
      errorCode: r.errorCode,
      message: r.message,
      rawRow: r.rawRow,
      createdAt: r.createdAt.toISOString(),
    })),
    total,
    page: query.page,
    pageSize: query.pageSize,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}
