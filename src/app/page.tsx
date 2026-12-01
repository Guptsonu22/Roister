import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  CheckCircle2Icon,
  DatabaseIcon,
  FolderKanbanIcon,
  PlusIcon,
  SettingsIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { checkSystemHealth } from "@/services/health.service";

async function FoundationStatusRow() {
  await connection();
  const health = await checkSystemHealth();

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Card>
        <CardHeader className="pb-2">
          <CardDescription>Database Connectivity</CardDescription>
          <CardTitle className="flex items-center gap-2 text-base">
            <DatabaseIcon className="size-4 text-muted-foreground" />
            <span>Neon PostgreSQL</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-between">
          <Badge variant={health.database.connected ? "secondary" : "destructive"}>
            {health.database.connected ? "Connected" : "Not Connected"}
          </Badge>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {health.database.latencyMs !== null
              ? `${health.database.latencyMs} ms`
              : "Check .env"}
          </span>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardDescription>AI Provider Config</CardDescription>
          <CardTitle className="text-base capitalize">
            {health.runtime.aiProvider}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-between">
          <Badge variant={health.runtime.aiKeyConfigured ? "secondary" : "outline"}>
            {health.runtime.aiKeyConfigured ? "Key Configured" : "Key Pending"}
          </Badge>
          <span className="font-mono text-xs text-muted-foreground truncate">
            {health.runtime.aiModel}
          </span>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardDescription>Batch Pipeline Config</CardDescription>
          <CardTitle className="text-base tabular-nums">
            {health.runtime.processingBatchSize} leads / batch
          </CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-between">
          <Badge variant="outline">
            <CheckCircle2Icon className="size-3" />
            Phase 1 Ready
          </Badge>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            Concurrency {health.runtime.aiConcurrency}
          </span>
        </CardContent>
      </Card>
    </div>
  );
}

function FoundationStatusSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Skeleton className="h-28 w-full rounded-lg" />
      <Skeleton className="h-28 w-full rounded-lg" />
      <Skeleton className="h-28 w-full rounded-lg" />
    </div>
  );
}

export default function DashboardPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Campaigns</h1>
          <p className="text-sm text-muted-foreground">
            Manage lead qualification campaigns, ICP prompts, and cleaned exports.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" asChild>
            <Link href="/settings">
              <SettingsIcon data-icon="inline-start" />
              System Status
            </Link>
          </Button>
          <Button asChild>
            <Link href="/campaigns/new">
              <PlusIcon data-icon="inline-start" />
              Create Campaign
            </Link>
          </Button>
        </div>
      </div>

      <Suspense fallback={<FoundationStatusSkeleton />}>
        <FoundationStatusRow />
      </Suspense>

      <Card>
        <CardHeader>
          <CardTitle>Qualification Campaigns</CardTitle>
          <CardDescription>
            Database-backed campaign list and batch metrics will activate in the
            upcoming phases.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Empty className="border border-dashed py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FolderKanbanIcon />
              </EmptyMedia>
              <EmptyTitle>No campaigns created yet</EmptyTitle>
              <EmptyDescription>
                Phase 1 project foundation and PostgreSQL schema are ready.
                Campaign creation and CSV/ICP uploads arrive in Phase 3.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button variant="outline" asChild>
                <Link href="/campaigns/new">Preview New Campaign Shell</Link>
              </Button>
            </EmptyContent>
          </Empty>
        </CardContent>
      </Card>
    </div>
  );
}
