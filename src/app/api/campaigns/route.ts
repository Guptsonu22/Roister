import { NextRequest } from "next/server";
import { apiSuccess, withApiHandler } from "@/lib/api-response";
import {
  createCampaignSchema,
  listCampaignsQuerySchema,
} from "@/lib/validators/campaign";
import {
  createCampaign,
  listCampaigns,
} from "@/services/campaign.service";

export const GET = withApiHandler(async (request: NextRequest) => {
  const searchParams = request.nextUrl.searchParams;
  const query = listCampaignsQuerySchema.parse({
    search: searchParams.get("search") ?? undefined,
    status: searchParams.get("status") ?? undefined,
    sort: searchParams.get("sort") ?? undefined,
    page: searchParams.get("page") ?? undefined,
    pageSize: searchParams.get("pageSize") ?? undefined,
  });

  const result = await listCampaigns(query);
  return apiSuccess(result);
});

export const POST = withApiHandler(async (request: NextRequest) => {
  const body = await request.json();
  const input = createCampaignSchema.parse(body);
  const campaign = await createCampaign(input);
  return apiSuccess(campaign, 201);
});
