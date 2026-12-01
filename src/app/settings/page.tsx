import { connection } from "next/server";
import { Suspense } from "react";
import { AlertCircleIcon, CheckCircle2Icon, ServerIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { checkSystemHealth } from "@/services/health.service";

async function SettingsDiagnostics() {
  await connection();
  const health = await checkSystemHealth();

  return (
    <div className="flex flex-col gap-6">
      {!health.database.connected && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Database connection not established</AlertTitle>
          <AlertDescription>
            {health.database.error ??
              "Configure DATABASE_URL and DIRECT_URL in .env to connect to Neon PostgreSQL."}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ServerIcon className="size-4 text-muted-foreground" />
              <span>PostgreSQL (Neon)</span>
            </CardTitle>
            <CardDescription>
              Runtime connection health and Prisma query check.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">DATABASE_URL</span>
              <Badge
                variant={
                  health.runtime.databaseConfigured ? "secondary" : "outline"
                }
              >
                {health.runtime.databaseConfigured ? "Configured" : "Missing"}
              </Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Connection Status</span>
              <Badge
                variant={health.database.connected ? "secondary" : "destructive"}
              >
                {health.database.connected ? (
                  <CheckCircle2Icon className="size-3" />
                ) : null}
                {health.database.connected ? "Connected" : "Disconnected"}
              </Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Query Latency</span>
              <span className="font-mono tabular-nums">
                {health.database.latencyMs !== null
                  ? `${health.database.latencyMs} ms`
                  : "—"}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">AI & Batch Configuration</CardTitle>
            <CardDescription>
              Server-side environment configuration (API secrets are never
              exposed to the browser).
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">AI Provider</span>
              <span className="font-mono capitalize">
                {health.runtime.aiProvider}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">AI Model</span>
              <span className="font-mono">{health.runtime.aiModel}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Provider API Key</span>
              <Badge
                variant={
                  health.runtime.aiKeyConfigured ? "secondary" : "outline"
                }
              >
                {health.runtime.aiKeyConfigured ? "Present" : "Not Set"}
              </Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Batch Size</span>
              <span className="font-mono tabular-nums">
                {health.runtime.processingBatchSize} leads
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">AI Concurrency</span>
              <span className="font-mono tabular-nums">
                {health.runtime.aiConcurrency} requests
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Verify database connectivity, AI provider settings, and pipeline batch
          defaults.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="grid gap-4 md:grid-cols-2">
            <Skeleton className="h-48 w-full rounded-lg" />
            <Skeleton className="h-48 w-full rounded-lg" />
          </div>
        }
      >
        <SettingsDiagnostics />
      </Suspense>
    </div>
  );
}
