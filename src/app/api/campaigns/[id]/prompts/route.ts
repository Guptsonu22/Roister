import { NextRequest } from "next/server";
import { apiSuccess, withApiHandler } from "@/lib/api-response";
import {
  generatePromptsSchema,
  updatePromptSchema,
} from "@/lib/validators/qualification";
import {
  generatePromptsForCampaign,
  getCampaignPrompts,
  resetCampaignPrompt,
  saveCampaignPrompt,
} from "@/services/qualification.service";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export const maxDuration = 60;

export const GET = withApiHandler(
  async (_request: NextRequest, context: RouteContext) => {
    const { id } = await context.params;
    const data = await getCampaignPrompts(id);
    return apiSuccess(data);
  }
);

export const POST = withApiHandler(
  async (request: NextRequest, context: RouteContext) => {
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const input = generatePromptsSchema.parse(body);
    const data = await generatePromptsForCampaign(id, { force: input.force });
    return apiSuccess(data);
  }
);

export const PATCH = withApiHandler(
  async (request: NextRequest, context: RouteContext) => {
    const { id } = await context.params;
    const body = await request.json();
    const input = updatePromptSchema.parse(body);

    const updated =
      input.action === "reset"
        ? await resetCampaignPrompt(id, input.type)
        : await saveCampaignPrompt(id, {
            type: input.type,
            promptText: input.promptText,
          });

    return apiSuccess(updated);
  }
);
