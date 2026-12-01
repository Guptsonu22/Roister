import { apiSuccess } from "@/lib/api-response";
import { checkSystemHealth } from "@/services/health.service";

export async function GET() {
  const health = await checkSystemHealth();
  return apiSuccess(health, health.status === "healthy" ? 200 : 503);
}
