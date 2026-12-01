import { NextRequest } from "next/server";
import { apiSuccess, withApiHandler } from "@/lib/api-response";
import { createProcessingJobSchema } from "@/lib/validators/jobs";
import { listCampaignJobs, startCampaignJob } from "@/services/job.service";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export const maxDuration = 60;

export const GET = withApiHandler(
  async (_request: NextRequest, context: RouteContext) => {
    const { id } = await context.params;
    const data = await listCampaignJobs(id);
    return apiSuccess(data);
  }
);

export const POST = withApiHandler(
  async (request: NextRequest, context: RouteContext) => {
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const input = createProcessingJobSchema.parse(body);

    const data = await startCampaignJob(id, {
      batchSize: input.batchSize,
      retryErrors: input.retryErrors,
      background: true,
    });

    return apiSuccess(data, 201);
  }
);
