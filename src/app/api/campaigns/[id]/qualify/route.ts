import { NextRequest } from "next/server";
import { apiSuccess, withApiHandler } from "@/lib/api-response";
import { qualifyStepSchema } from "@/lib/validators/qualification";
import {
  runCompanyFitStep,
  runTitleFitStep,
} from "@/services/qualification.service";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export const maxDuration = 60;

export const POST = withApiHandler(
  async (request: NextRequest, context: RouteContext) => {
    const { id } = await context.params;
    const body = await request.json();
    const input = qualifyStepSchema.parse(body);

    const result =
      input.stage === "COMPANY_FIT"
        ? await runCompanyFitStep(id, {
            limit: input.limit,
            retryErrors: input.retryErrors,
          })
        : await runTitleFitStep(id, {
            limit: input.limit,
            retryErrors: input.retryErrors,
          });

    return apiSuccess(result);
  }
);
