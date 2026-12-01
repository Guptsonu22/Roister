import { prisma } from "@/lib/db";
import { getPublicRuntimeSummary } from "@/lib/env";

export interface HealthCheckResult {
  status: "healthy" | "degraded";
  timestamp: string;
  database: {
    connected: boolean;
    latencyMs: number | null;
    error: string | null;
  };
  runtime: ReturnType<typeof getPublicRuntimeSummary>;
}

export async function checkSystemHealth(): Promise<HealthCheckResult> {
  const runtime = getPublicRuntimeSummary();

  if (!runtime.databaseConfigured) {
    return {
      status: "degraded",
      timestamp: new Date().toISOString(),
      database: {
        connected: false,
        latencyMs: null,
        error: "DATABASE_URL is not configured.",
      },
      runtime,
    };
  }

  if (process.env.DATABASE_URL?.includes("ep-your-project")) {
    return {
      status: "degraded",
      timestamp: new Date().toISOString(),
      database: {
        connected: false,
        latencyMs: null,
        error:
          "DATABASE_URL in .env still uses the placeholder Neon host. Replace it with your Neon PostgreSQL connection string.",
      },
      runtime,
    };
  }

  const start = performance.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    const latencyMs = Math.round(performance.now() - start);

    return {
      status: "healthy",
      timestamp: new Date().toISOString(),
      database: {
        connected: true,
        latencyMs,
        error: null,
      },
      runtime,
    };
  } catch (err) {
    const rawMsg =
      err instanceof Error ? err.message : "Database ping failed.";
    const cleanMsg =
      rawMsg.split("\n").find((line) => line.trim().length > 0 && !line.includes("Invalid `prisma")) ??
      "Unable to reach PostgreSQL server.";

    return {
      status: "degraded",
      timestamp: new Date().toISOString(),
      database: {
        connected: false,
        latencyMs: null,
        error: cleanMsg,
      },
      runtime,
    };
  }
}
