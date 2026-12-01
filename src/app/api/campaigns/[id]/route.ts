import { NextRequest } from "next/server";
import { apiSuccess, withApiHandler } from "@/lib/api-response";
import { updateCampaignSchema } from "@/lib/validators/campaign";
import {
  deleteCampaign,
  getCampaignDetail,
  updateCampaign,
} from "@/services/campaign.service";

type CampaignRouteContext = {
  params: Promise<{ id: string }>;
};

export const GET = withApiHandler(
  async (_request: NextRequest, context: CampaignRouteContext) => {
    const { id } = await context.params;
    const detail = await getCampaignDetail(id);
    return apiSuccess(detail);
  }
);

export const PATCH = withApiHandler(
  async (request: NextRequest, context: CampaignRouteContext) => {
    const { id } = await context.params;
    const body = await request.json();
    const input = updateCampaignSchema.parse(body);
    const updated = await updateCampaign(id, input);
    return apiSuccess(updated);
  }
);

export const DELETE = withApiHandler(
  async (_request: NextRequest, context: CampaignRouteContext) => {
    const { id } = await context.params;
    const result = await deleteCampaign(id);
    return apiSuccess(result);
  }
);
