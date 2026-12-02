import { z } from "zod";

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DIRECT_URL: z.string().optional(),
  AI_PROVIDER: z.enum(["gemini", "openai"]).default("gemini"),
  AI_MODEL: z.string().min(1).default("gemini-3-flash-preview"),
  GEMINI_API_KEY: z.string().optional().default(""),
  OPENAI_API_KEY: z.string().optional().default(""),
  PROCESSING_BATCH_SIZE: z.coerce.number().int().min(10).max(500).default(150),
  AI_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(3),
  STALE_JOB_TIMEOUT_SECONDS: z.coerce.number().int().min(15).max(3600).default(60),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | null = null;

/**
 * Parses and caches validated server-side environment variables.
 * Never import this module inside `"use client"` components.
 */
export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("getServerEnv() must only be called on the server.");
  }

  if (cachedEnv && process.env.NODE_ENV !== "test") {
    return cachedEnv;
  }

  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}

/**
 * Returns non-sensitive runtime configuration safe for API status and Settings views.
 */
export function getPublicRuntimeSummary() {
  const env = process.env;
  const provider = env.AI_PROVIDER === "openai" ? "openai" : "gemini";
  const model =
    env.AI_MODEL ||
    (provider === "openai" ? "gpt-4o-mini" : "gemini-3-flash-preview");
  const hasAiKey =
    provider === "openai"
      ? Boolean(env.OPENAI_API_KEY && env.OPENAI_API_KEY.trim().length > 0)
      : Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim().length > 0);

  return {
    nodeEnv: env.NODE_ENV ?? "development",
    databaseConfigured: Boolean(env.DATABASE_URL && env.DATABASE_URL.trim().length > 0),
    aiProvider: provider,
    aiModel: model,
    aiKeyConfigured: hasAiKey,
    processingBatchSize: Number(env.PROCESSING_BATCH_SIZE) || 150,
    aiConcurrency: Number(env.AI_CONCURRENCY) || 3,
    staleJobTimeoutSeconds: Number(env.STALE_JOB_TIMEOUT_SECONDS) || 60,
  };
}
