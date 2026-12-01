import { NextRequest } from "next/server";
import { z } from "zod";
import { apiSuccess, withApiHandler } from "@/lib/api-response";
import { runPostFitStep } from "@/services/post-fit.service";

const postFitBodySchema = z.object({
  limit: z.coerce.number().int().min(1).max(250).optional(),
});

type RouteContext = {
  params: Promise<{ id: string }>;
};

export const maxDuration = 60;

export const POST = withApiHandler(
  async (request: NextRequest, context: RouteContext) => {
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const input = postFitBodySchema.parse(body);
    const result = await runPostFitStep(id, { limit: input.limit });
    return apiSuccess(result);
  }
);
