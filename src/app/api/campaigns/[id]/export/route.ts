import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-response";
import { createQualifiedCsvDownloadStream } from "@/services/post-fit.service";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export const maxDuration = 60;

export async function GET(
  _request: NextRequest,
  context: RouteContext
): Promise<Response> {
  try {
    const { id } = await context.params;
    const { fileName, stream } = await createQualifiedCsvDownloadStream(id);

    return new NextResponse(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return apiError(err);
  }
}
