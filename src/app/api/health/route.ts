import { connection } from "next/server";
import { apiSuccess } from "@/lib/api-response";
import { checkSystemHealth } from "@/services/health.service";

export async function GET() {
  await connection();
  const health = await checkSystemHealth();
  return apiSuccess(health, health.status === "healthy" ? 200 : 503);
}
