import { NextRequest } from "next/server";
import { apiSuccess, withApiHandler } from "@/lib/api-response";
import { BadRequestError } from "@/lib/errors";
import { extractAndSaveIcpPdfForCampaign } from "@/services/import.service";

const MAX_PDF_BYTES = 25 * 1024 * 1024;

type RouteContext = {
  params: Promise<{ id: string }>;
};

export const maxDuration = 60;

export const POST = withApiHandler(
  async (request: NextRequest, context: RouteContext) => {
    const { id } = await context.params;
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      throw new BadRequestError("Missing ICP PDF file.");
    }
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      throw new BadRequestError("Uploaded file must have a .pdf extension.");
    }
    if (file.size === 0) {
      throw new BadRequestError("Uploaded PDF file is empty.");
    }
    if (file.size > MAX_PDF_BYTES) {
      throw new BadRequestError("ICP PDF exceeds the 25 MB limit.");
    }

    const result = await extractAndSaveIcpPdfForCampaign(id, file);
    return apiSuccess(result);
  }
);
