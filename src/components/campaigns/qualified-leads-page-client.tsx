"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  DownloadIcon,
  RefreshCwIcon,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { formatNumber } from "@/lib/format";
import type { CampaignDetailDto } from "@/types/campaign";
import { CampaignLeadsPreview } from "@/components/campaigns/campaign-leads-preview";
import { StatusBadge } from "@/components/campaigns/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function QualifiedLeadsPageClient({
  campaignId,
}: {
  campaignId: string;
}) {
  const [detail, setDetail] = useState<CampaignDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    apiFetch<CampaignDetailDto>(`/api/campaigns/${campaignId}`, {
      cache: "no-store",
    })
      .then((data) => {
        if (!active) return;
        setDetail(data);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load qualified leads."
        );
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [campaignId, refreshTick]);

  if (loading) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-14 w-full rounded-xl" />
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="flex flex-col gap-4">
        <Button variant="outline" size="sm" className="w-fit" asChild>
          <Link href={`/campaigns/${campaignId}`}>
            <ArrowLeftIcon data-icon="inline-start" />
            Back to Campaign
          </Link>
        </Button>

        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Unable to load qualified leads</AlertTitle>
          <AlertDescription className="flex items-center justify-between gap-2">
            <span>{error ?? "Campaign not found."}</span>
            <Button variant="outline" size="sm" onClick={reload}>
              <RefreshCwIcon data-icon="inline-start" />
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const companyPrompt = detail.prompts.find((p) => p.type === "COMPANY_FIT");
  const titlePrompt = detail.prompts.find((p) => p.type === "TITLE_FIT");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <Link
            href={`/campaigns/${detail.id}`}
            className="inline-flex w-fit items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeftIcon className="size-3.5" />
            <span>Back to {detail.name}</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight">
              Qualified Leads
            </h1>
            <StatusBadge status={detail.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            Final leads passing Company Fit, Title Fit, personal email checks,
            domain matching, and name/company cleaning.
          </p>
        </div>

        <Button
          disabled={detail.metrics.finalQualifiedLeads === 0}
          asChild={detail.metrics.finalQualifiedLeads > 0}
        >
          {detail.metrics.finalQualifiedLeads > 0 ? (
            <a href={`/api/campaigns/${detail.id}/export`}>
              <DownloadIcon data-icon="inline-start" />
              Export Qualified CSV (
              {formatNumber(detail.metrics.finalQualifiedLeads)})
            </a>
          ) : (
            <>
              <DownloadIcon data-icon="inline-start" />
              Export Qualified CSV (0)
            </>
          )}
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Final Qualified Leads</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {formatNumber(detail.metrics.finalQualifiedLeads)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Ready for outbound export
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Title-Fit Pool</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {formatNumber(detail.metrics.titleFitCount)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Passed both Company Fit &amp; Title Fit
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Personal Email Drops</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {formatNumber(metricsSafe(detail.metrics.personalEmailDrops))}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Public mailbox providers excluded
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Domain Mismatch Drops</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {formatNumber(metricsSafe(detail.metrics.domainMismatchDrops))}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Email domain did not match company
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Prompts Used Summary (per assignment Section 8) */}
      {(companyPrompt || titlePrompt) && (
        <div className="grid gap-4 lg:grid-cols-2">
          {companyPrompt && (
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm">
                    Company-Fit Prompt Used
                  </CardTitle>
                  <Badge variant="outline">v{companyPrompt.version}</Badge>
                </div>
              </CardHeader>
              <CardContent>
                <p className="max-h-48 overflow-y-auto font-mono text-xs whitespace-pre-wrap text-muted-foreground">
                  {companyPrompt.promptText}
                </p>
              </CardContent>
            </Card>
          )}
          {titlePrompt && (
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm">
                    Title-Fit Prompt Used
                  </CardTitle>
                  <Badge variant="outline">v{titlePrompt.version}</Badge>
                </div>
              </CardHeader>
              <CardContent>
                <p className="max-h-48 overflow-y-auto font-mono text-xs whitespace-pre-wrap text-muted-foreground">
                  {titlePrompt.promptText}
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Results Table</CardTitle>
          <CardDescription>
            Cleaned names, cleaned companies, fit classifications, and domain
            verification status.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CampaignLeadsPreview
            campaignId={detail.id}
            defaultFinalStatus="QUALIFIED"
            qualifiedCount={detail.metrics.finalQualifiedLeads}
          />
        </CardContent>
      </Card>
    </div>
  );
}

function metricsSafe(val: number | undefined): number {
  return val ?? 0;
}
