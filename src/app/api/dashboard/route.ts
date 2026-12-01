import { connection } from "next/server";
import { apiSuccess, withApiHandler } from "@/lib/api-response";
import { getDashboardData } from "@/services/campaign.service";

export const GET = withApiHandler(async () => {
  await connection();
  const data = await getDashboardData();
  return apiSuccess(data);
});
