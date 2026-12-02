import { Prisma } from "@prisma/client";
import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AiClientError } from "@/lib/ai/client";
import { AppError } from "@/lib/errors";

export interface ApiSuccessBody<T> {
  ok: true;
  data: T;
  meta?: Record<string, unknown>;
}

export interface ApiErrorBody {
  ok: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export function apiSuccess<T>(
  data: T,
  status = 200,
  meta?: Record<string, unknown>
): NextResponse<ApiSuccessBody<T>> {
  return NextResponse.json(
    meta ? { ok: true, data, meta } : { ok: true, data },
    { status }
  );
}

export function apiError(error: unknown): NextResponse<ApiErrorBody> {
  if (error instanceof AppError) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: error.code,
          message: error.message,
          details: error.details,
        },
      },
      { status: error.statusCode }
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed.",
          details: error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
      },
      { status: 400 }
    );
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "UNIQUE_CONSTRAINT",
            message: "A record with this unique value already exists.",
            details: error.meta,
          },
        },
        { status: 409 }
      );
    }

    if (error.code === "P2025") {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "NOT_FOUND",
            message: "The requested record was not found.",
          },
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        ok: false,
        error: {
          code: `DB_${error.code}`,
          message: "Database operation failed.",
        },
      },
      { status: 500 }
    );
  }

  if (error instanceof Prisma.PrismaClientInitializationError) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "DB_CONNECTION_ERROR",
          message: "Unable to connect to the PostgreSQL database.",
        },
      },
      { status: 503 }
    );
  }

  if (error instanceof AiClientError) {
    const status =
      error.code === "AI_MISSING_CREDENTIALS"
        ? 503
        : error.statusCode === 429
          ? 429
          : error.statusCode && error.statusCode >= 400
            ? error.statusCode
            : 502;
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: error.code,
          message: error.message,
        },
      },
      { status }
    );
  }

  const message =
    process.env.NODE_ENV === "production"
      ? "An internal server error occurred."
      : error instanceof Error
        ? error.message
        : "An unexpected error occurred.";

  console.error("[API Error]", error);

  return NextResponse.json(
    {
      ok: false,
      error: {
        code: "INTERNAL_ERROR",
        message,
      },
    },
    { status: 500 }
  );
}

/**
 * Wraps a Next.js App Router route handler with standardized error handling.
 */
export function withApiHandler<TArgs extends unknown[]>(
  handler: (...args: TArgs) => Promise<NextResponse>
) {
  return async (...args: TArgs): Promise<NextResponse> => {
    try {
      return await handler(...args);
    } catch (error) {
      unstable_rethrow(error);
      return apiError(error);
    }
  };
}
