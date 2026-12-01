import { z } from "zod";

export const csvChunkUploadSchema = z.object({
  importSessionId: z.string().min(4).max(128),
  chunkIndex: z.coerce.number().int().min(0),
  isLastChunk: z.boolean(),
  startRowNumber: z.coerce.number().int().min(1),
  csvFileName: z.string().trim().min(1).max(255),
  csvFileSize: z.coerce.number().int().min(1).max(250 * 1024 * 1024),
  csvChunk: z.string().min(1),
  replace: z.boolean().optional().default(false),
});

export const listLeadsPreviewQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(120).optional().default(""),
  preprocessingStatus: z
    .enum([
      "ALL",
      "PENDING",
      "VALID",
      "DROPPED_BLANK_EMAIL",
      "DROPPED_MALFORMED_EMAIL",
      "DROPPED_DUPLICATE_EMAIL",
      "PARSE_ERROR",
    ])
    .optional()
    .default("ALL"),
  companyFit: z
    .enum(["ALL", "PENDING", "FIT", "NO_FIT", "ERROR"])
    .optional()
    .default("ALL"),
  titleFit: z
    .enum(["ALL", "PENDING", "SKIPPED", "FIT", "NO_FIT", "ERROR"])
    .optional()
    .default("ALL"),
});

export const listErrorsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  stage: z.string().trim().max(64).optional().default("ALL"),
});
