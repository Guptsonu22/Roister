import { z } from "zod";

export const fitClassificationEnum = z.enum(["fit", "no_fit"]);

export const singleFitResultSchema = z.object({
  classification: fitClassificationEnum,
  reason: z.string().trim().min(1).max(1200),
});

export type SingleFitResult = z.infer<typeof singleFitResultSchema>;

export const batchFitItemSchema = z.object({
  id: z.string().trim().min(1),
  classification: fitClassificationEnum,
  reason: z.string().trim().min(1).max(1200),
});

export const batchFitResponseSchema = z.object({
  results: z.array(batchFitItemSchema).min(1),
});

export type BatchFitResponse = z.infer<typeof batchFitResponseSchema>;

export const icpStructuredSummarySchema = z.object({
  organization: z.string().trim().optional().default(""),
  overview: z.string().trim().min(1).max(1500),
  targetIndustries: z.array(z.string().trim().min(1)).default([]),
  employeeSizeRange: z.string().trim().default("Not specified"),
  targetGeographies: z.array(z.string().trim().min(1)).default([]),
  primaryDecisionMakers: z.array(z.string().trim().min(1)).default([]),
  secondaryDecisionMakers: z.array(z.string().trim().min(1)).default([]),
  positiveSignals: z.array(z.string().trim().min(1)).default([]),
  disqualifyingSignals: z.array(z.string().trim().min(1)).default([]),
});

export type IcpStructuredSummary = z.infer<typeof icpStructuredSummarySchema>;

export const generatedPromptsResponseSchema = z.object({
  icpSummary: icpStructuredSummarySchema,
  companyFitPrompt: z.string().trim().min(40).max(8000),
  titleFitPrompt: z.string().trim().min(40).max(8000),
});

export type GeneratedPromptsResponse = z.infer<
  typeof generatedPromptsResponseSchema
>;
