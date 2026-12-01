import { NextRequest } from "next/server";
import { apiSuccess, withApiHandler } from "@/lib/api-response";
import { controlProcessingJobSchema } from "@/lib/validators/jobs";
import { controlCampaignJob, getCampaignJob } from "@/services/job.service";

type RouteContext = {
  params: Promise<{ id: string; jobId: string }>;
};

export const maxDuration = 60;

export const GET = withApiHandler(
  async (_request: NextRequest, context: RouteContext) => {
    const { id, jobId } = await context.params;
    const data = await getCampaignJob(id, jobId);
    return apiSuccess(data);
  }
);

export const PATCH = withApiHandler(
  async (request: NextRequest, context: RouteContext) => {
    const { id, jobId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const input = controlProcessingJobSchema.parse(body);

    const data = await controlCampaignJob(id, jobId, {
      action: input.action,
      batchSize: input.batchSize,
      retryErrors: input.retryErrors,
      background: input.action !== "tick",
    });

    return apiSuccess(data);
  }
);
