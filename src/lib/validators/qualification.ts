import { z } from "zod";

export const promptTypeSchema = z.enum(["COMPANY_FIT", "TITLE_FIT"]);

export const generatePromptsSchema = z.object({
  force: z.boolean().optional().default(false),
});

export const updatePromptSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save").optional().default("save"),
    type: promptTypeSchema,
    promptText: z
      .string()
      .trim()
      .min(20, "Prompt must be at least 20 characters.")
      .max(8000, "Prompt cannot exceed 8,000 characters."),
  }),
  z.object({
    action: z.literal("reset"),
    type: promptTypeSchema,
  }),
]);

export const qualifyStepSchema = z.object({
  stage: z.enum(["COMPANY_FIT", "TITLE_FIT"]),
  limit: z.coerce.number().int().min(1).max(250).optional(),
  retryErrors: z.boolean().optional().default(false),
});
