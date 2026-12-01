import { NextRequest } from "next/server";
import { apiSuccess, withApiHandler } from "@/lib/api-response";
import { listErrorsQuerySchema } from "@/lib/validators/import";
import { listCampaignProcessingErrors } from "@/services/import.service";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export const GET = withApiHandler(
  async (request: NextRequest, context: RouteContext) => {
    const { id } = await context.params;
    const sp = request.nextUrl.searchParams;
    const query = listErrorsQuerySchema.parse({
      page: sp.get("page") ?? undefined,
      pageSize: sp.get("pageSize") ?? undefined,
      stage: sp.get("stage") ?? undefined,
    });

    const data = await listCampaignProcessingErrors(id, query);
    return apiSuccess(data);
  }
);
