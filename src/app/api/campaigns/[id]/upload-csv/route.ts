import { NextRequest } from "next/server";
import { apiSuccess, withApiHandler } from "@/lib/api-response";
import { BadRequestError } from "@/lib/errors";
import { csvChunkUploadSchema } from "@/lib/validators/import";
import {
  ingestCsvChunkForCampaign,
  ingestCsvMultipartStreamForCampaign,
} from "@/services/import.service";

const MAX_CSV_BYTES = 250 * 1024 * 1024;

type RouteContext = {
  params: Promise<{ id: string }>;
};

export const maxDuration = 60;

export const POST = withApiHandler(
  async (request: NextRequest, context: RouteContext) => {
    const { id } = await context.params;
    const contentType = request.headers.get("content-type") ?? "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      const replaceFlag = formData.get("replace") === "true";

      if (!(file instanceof File)) {
        throw new BadRequestError("Missing CSV file in multipart upload.");
      }
      if (!file.name.toLowerCase().endsWith(".csv")) {
        throw new BadRequestError("Uploaded file must have a .csv extension.");
      }
      if (file.size === 0) {
        throw new BadRequestError("Uploaded CSV file is empty.");
      }
      if (file.size > MAX_CSV_BYTES) {
        throw new BadRequestError("CSV file exceeds the 250 MB limit.");
      }

      const result = await ingestCsvMultipartStreamForCampaign(id, file, {
        replace: replaceFlag,
      });
      return apiSuccess(result);
    }

    const body = await request.json();
    const input = csvChunkUploadSchema.parse(body);

    if (!input.csvFileName.toLowerCase().endsWith(".csv")) {
      throw new BadRequestError("Uploaded file must have a .csv extension.");
    }

    const result = await ingestCsvChunkForCampaign(id, input);
    return apiSuccess(result);
  }
);
