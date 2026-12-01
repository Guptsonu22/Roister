import { NextRequest } from "next/server";
import { apiSuccess, withApiHandler } from "@/lib/api-response";
import { listLeadsPreviewQuerySchema } from "@/lib/validators/import";
import { listCampaignLeadsPreview } from "@/services/import.service";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export const GET = withApiHandler(
  async (request: NextRequest, context: RouteContext) => {
    const { id } = await context.params;
    const sp = request.nextUrl.searchParams;
    const query = listLeadsPreviewQuerySchema.parse({
      page: sp.get("page") ?? undefined,
      pageSize: sp.get("pageSize") ?? undefined,
      search: sp.get("search") ?? undefined,
      preprocessingStatus: sp.get("preprocessingStatus") ?? undefined,
      companyFit: sp.get("companyFit") ?? undefined,
      titleFit: sp.get("titleFit") ?? undefined,
      finalStatus: sp.get("finalStatus") ?? undefined,
      postFitStatus: sp.get("postFitStatus") ?? undefined,
      industry: sp.get("industry") ?? undefined,
      sort: sp.get("sort") ?? undefined,
    });

    const data = await listCampaignLeadsPreview(id, query);
    return apiSuccess(data);
  }
);
