import { z } from "zod";
import {
  DEFAULT_BATCH_SIZE,
  MAX_BATCH_SIZE,
  MIN_BATCH_SIZE,
} from "@/lib/constants";

export const campaignStatusSchema = z.enum([
  "DRAFT",
  "READY",
  "PROCESSING",
  "PAUSED",
  "COMPLETED",
  "FAILED",
]);

export const createCampaignSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Campaign name must be at least 2 characters.")
    .max(120, "Campaign name cannot exceed 120 characters."),
  segmentDescription: z
    .string()
    .trim()
    .max(2000, "Segment description cannot exceed 2,000 characters.")
    .optional()
    .or(z.literal("")),
  batchSize: z.coerce
    .number()
    .int()
    .min(MIN_BATCH_SIZE, `Batch size must be at least ${MIN_BATCH_SIZE}.`)
    .max(MAX_BATCH_SIZE, `Batch size cannot exceed ${MAX_BATCH_SIZE}.`)
    .default(DEFAULT_BATCH_SIZE),
  csvFileName: z.string().trim().min(1).max(255).optional().nullable(),
  csvFileSize: z.coerce.number().int().min(0).optional().nullable(),
  csvRowCount: z.coerce.number().int().min(0).optional().default(0),
  icpFileName: z.string().trim().min(1).max(255).optional().nullable(),
  icpFileSize: z.coerce.number().int().min(0).optional().nullable(),
});

export const updateCampaignSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Campaign name must be at least 2 characters.")
      .max(120, "Campaign name cannot exceed 120 characters.")
      .optional(),
    segmentDescription: z
      .string()
      .trim()
      .max(2000, "Segment description cannot exceed 2,000 characters.")
      .nullable()
      .optional(),
    batchSize: z.coerce
      .number()
      .int()
      .min(MIN_BATCH_SIZE, `Batch size must be at least ${MIN_BATCH_SIZE}.`)
      .max(MAX_BATCH_SIZE, `Batch size cannot exceed ${MAX_BATCH_SIZE}.`)
      .optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.segmentDescription !== undefined ||
      data.batchSize !== undefined,
    { message: "Provide at least one field to update." }
  );

export const listCampaignsQuerySchema = z.object({
  search: z.string().trim().max(120).optional().default(""),
  status: z.union([z.literal("ALL"), campaignStatusSchema]).optional().default("ALL"),
  sort: z.enum(["newest", "oldest", "name"]).optional().default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

export type CreateCampaignInput = z.infer<typeof createCampaignSchema>;
export type UpdateCampaignInput = z.infer<typeof updateCampaignSchema>;
export type ListCampaignsQuery = z.infer<typeof listCampaignsQuerySchema>;
