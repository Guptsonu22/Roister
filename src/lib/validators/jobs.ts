import { z } from "zod";
import { MAX_BATCH_SIZE, MIN_BATCH_SIZE } from "@/lib/constants";

export const createProcessingJobSchema = z.object({
  batchSize: z.coerce
    .number()
    .int()
    .min(MIN_BATCH_SIZE, `Batch size must be at least ${MIN_BATCH_SIZE}.`)
    .max(MAX_BATCH_SIZE, `Batch size cannot exceed ${MAX_BATCH_SIZE}.`)
    .optional(),
  retryErrors: z.boolean().optional().default(false),
});

export const controlProcessingJobSchema = z.object({
  action: z.enum(["pause", "resume", "cancel", "recover", "tick"]),
  batchSize: z.coerce
    .number()
    .int()
    .min(MIN_BATCH_SIZE, `Batch size must be at least ${MIN_BATCH_SIZE}.`)
    .max(MAX_BATCH_SIZE, `Batch size cannot exceed ${MAX_BATCH_SIZE}.`)
    .optional(),
  retryErrors: z.boolean().optional(),
});

export type CreateProcessingJobInput = z.infer<
  typeof createProcessingJobSchema
>;
export type ControlProcessingJobInput = z.infer<
  typeof controlProcessingJobSchema
>;
