"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircleIcon,
  Building2Icon,
  DownloadIcon,
  PlayIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  SquareIcon,
  UserCheckIcon,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { formatNumber } from "@/lib/format";
import type { CampaignMetricsDto } from "@/types/campaign";
import type { PostFitStepResultDto } from "@/services/post-fit.service";
import type { QualificationStepResultDto } from "@/services/qualification.service";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";

export function AiQualificationPanel({
  campaignId,
  hasPrompts,
  metrics,
  onOpenPrompts,
  onProgress,
}: {
  campaignId: string;
  hasPrompts: boolean;
  metrics: CampaignMetricsDto;
  onOpenPrompts?: () => void;
  onProgress: () => void;
}) {
  const [runningStage, setRunningStage] = useState<
    "COMPANY_FIT" | "TITLE_FIT" | "POST_FIT" | null
  >(null);
  const [lastBatchNote, setLastBatchNote] = useState<string | null>(null);
  const stopRequestedRef = useRef(false);

  const validLeadCount = metrics.remainingAfterPreprocessing;
  const companyDoneCount =
    metrics.companyFitCount +
    metrics.companyNoFitCount +
    metrics.companyErrorCount;
  const companyPercent =
    validLeadCount > 0
      ? Math.min(100, Math.round((companyDoneCount / validLeadCount) * 100))
      : 0;

  const titleEligibleCount = metrics.companyFitCount;
  const titleDoneCount =
    metrics.titleFitCount + metrics.titleNoFitCount + metrics.titleErrorCount;
  const titlePercent =
    titleEligibleCount > 0
      ? Math.min(100, Math.round((titleDoneCount / titleEligibleCount) * 100))
      : 0;

  const postFitEligibleCount = metrics.titleFitCount;
  const postFitDoneCount =
    metrics.finalQualifiedLeads +
    metrics.personalEmailDrops +
    metrics.domainMismatchDrops;
  const postFitPercent =
    postFitEligibleCount > 0
      ? Math.min(
          100,
          Math.round((postFitDoneCount / postFitEligibleCount) * 100)
        )
      : 0;

  async function runStageLoop(
    stage: "COMPANY_FIT" | "TITLE_FIT",
    retryErrors = false
  ) {
    stopRequestedRef.current = false;
    setRunningStage(stage);
    setLastBatchNote(null);

    try {
      let keepGoing = true;
      let retryPass = retryErrors;

      while (keepGoing && !stopRequestedRef.current) {
        const res = await apiFetch<QualificationStepResultDto>(
          `/api/campaigns/${campaignId}/qualify`,
          {
            method: "POST",
            body: JSON.stringify({
              stage,
              retryErrors: retryPass,
            }),
          }
        );

        retryPass = false;
        onProgress();

        if (res.processedInBatch === 0) {
          keepGoing = false;
          break;
        }

        setLastBatchNote(
          `${stage === "COMPANY_FIT" ? "Company Fit" : "Title Fit"}: ${res.fitCountInBatch} fit, ${res.noFitCountInBatch} no-fit, ${res.errorCountInBatch} errors (${res.cachedHits} cached, ${res.apiCallsMade} API calls).`
        );

        if (res.remainingPending === 0) {
          keepGoing = false;
        }
      }

      if (stopRequestedRef.current) {
        toast.info("Stopped after current batch completed.");
      } else {
        toast.success(
          stage === "COMPANY_FIT"
            ? "Company-Fit classification complete."
            : "Title-Fit classification complete."
        );
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "AI qualification step failed."
      );
    } finally {
      setRunningStage(null);
    }
  }

  async function runPostFitLoop() {
    stopRequestedRef.current = false;
    setRunningStage("POST_FIT");
    setLastBatchNote(null);

    try {
      let keepGoing = true;
      while (keepGoing && !stopRequestedRef.current) {
        const res = await apiFetch<PostFitStepResultDto>(
          `/api/campaigns/${campaignId}/post-fit`,
          {
            method: "POST",
            body: JSON.stringify({}),
          }
        );

        onProgress();

        if (res.processedInBatch === 0 || res.remainingPending === 0) {
          keepGoing = false;
        }

        setLastBatchNote(
          `Post-Fit checks: ${res.qualifiedInBatch} qualified, ${res.personalEmailDropsInBatch} personal email drops, ${res.domainMismatchDropsInBatch} domain mismatch drops.`
        );
      }

      if (stopRequestedRef.current) {
        toast.info("Stopped after current post-fit batch completed.");
      } else {
        toast.success("Post-fit validation & data cleaning complete.");
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Post-fit validation failed."
      );
    } finally {
      setRunningStage(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Company Fit Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2Icon className="size-4 text-muted-foreground" />
              <span>1. Company-Fit Classification</span>
            </CardTitle>
            <CardDescription>
              Evaluates company description, industry, size, and location
              against your saved Company-Fit prompt.
            </CardDescription>
            <CardAction>
              {runningStage === "COMPANY_FIT" ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    stopRequestedRef.current = true;
                  }}
                >
                  <SquareIcon data-icon="inline-start" />
                  Stop
                </Button>
              ) : (
                <div className="flex items-center gap-1.5">
                  {metrics.companyErrorCount > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={runningStage !== null}
                      onClick={() => void runStageLoop("COMPANY_FIT", true)}
                    >
                      <RefreshCwIcon data-icon="inline-start" />
                      Retry Errors
                    </Button>
                  )}
                  <Button
                    size="sm"
                    disabled={
                      runningStage !== null ||
                      validLeadCount === 0 ||
                      metrics.companyPendingCount === 0 ||
                      !hasPrompts
                    }
                    onClick={() => void runStageLoop("COMPANY_FIT", false)}
                  >
                    <PlayIcon data-icon="inline-start" />
                    {metrics.companyPendingCount === 0 && validLeadCount > 0
                      ? "Completed"
                      : "Run Company Fit"}
                  </Button>
                </div>
              )}
            </CardAction>
          </CardHeader>

          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">
                  {runningStage === "COMPANY_FIT" ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                      <Spinner className="size-3" />
                      Classifying companies...
                    </span>
                  ) : (
                    `Processed ${formatNumber(
                      companyDoneCount
                    )} of ${formatNumber(validLeadCount)} valid leads`
                  )}
                </span>
                <span className="font-mono font-medium tabular-nums">
                  {companyPercent}%
                </span>
              </div>
              <Progress value={companyPercent} />
            </div>

            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-md border border-border p-2">
                <span className="block font-mono text-lg font-semibold tabular-nums">
                  {formatNumber(metrics.companyFitCount)}
                </span>
                <Badge variant="success">Fit</Badge>
              </div>
              <div className="rounded-md border border-border p-2">
                <span className="block font-mono text-lg font-semibold tabular-nums">
                  {formatNumber(metrics.companyNoFitCount)}
                </span>
                <Badge variant="destructive">No Fit</Badge>
              </div>
              <div className="rounded-md border border-border p-2">
                <span className="block font-mono text-lg font-semibold tabular-nums">
                  {formatNumber(metrics.companyPendingCount)}
                </span>
                <Badge variant="outline">Pending</Badge>
              </div>
              <div className="rounded-md border border-border p-2">
                <span className="block font-mono text-lg font-semibold tabular-nums">
                  {formatNumber(metrics.companyErrorCount)}
                </span>
                <Badge
                  variant={metrics.companyErrorCount > 0 ? "warning" : "outline"}
                >
                  Errors
                </Badge>
              </div>
            </div>

            {!hasPrompts && (
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  Generate Company-Fit &amp; Title-Fit prompts from your ICP
                  first.
                </span>
                {onOpenPrompts && (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    onClick={onOpenPrompts}
                  >
                    Open Prompts Tab
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Title Fit Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserCheckIcon className="size-4 text-muted-foreground" />
              <span>2. Title-Fit Classification</span>
            </CardTitle>
            <CardDescription>
              Runs strictly on Company-Fit leads to evaluate job titles against
              ICP target decision makers.
            </CardDescription>
            <CardAction>
              {runningStage === "TITLE_FIT" ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    stopRequestedRef.current = true;
                  }}
                >
                  <SquareIcon data-icon="inline-start" />
                  Stop
                </Button>
              ) : (
                <div className="flex items-center gap-1.5">
                  {metrics.titleErrorCount > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={runningStage !== null}
                      onClick={() => void runStageLoop("TITLE_FIT", true)}
                    >
                      <RefreshCwIcon data-icon="inline-start" />
                      Retry Errors
                    </Button>
                  )}
                  <Button
                    size="sm"
                    disabled={
                      runningStage !== null ||
                      titleEligibleCount === 0 ||
                      metrics.titlePendingCount === 0 ||
                      !hasPrompts
                    }
                    onClick={() => void runStageLoop("TITLE_FIT", false)}
                  >
                    <PlayIcon data-icon="inline-start" />
                    {metrics.titlePendingCount === 0 && titleEligibleCount > 0
                      ? "Completed"
                      : "Run Title Fit"}
                  </Button>
                </div>
              )}
            </CardAction>
          </CardHeader>

          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">
                  {runningStage === "TITLE_FIT" ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                      <Spinner className="size-3" />
                      Classifying job titles...
                    </span>
                  ) : (
                    `Processed ${formatNumber(titleDoneCount)} of ${formatNumber(
                      titleEligibleCount
                    )} company-fit leads`
                  )}
                </span>
                <span className="font-mono font-medium tabular-nums">
                  {titlePercent}%
                </span>
              </div>
              <Progress value={titlePercent} />
            </div>

            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-md border border-border p-2">
                <span className="block font-mono text-lg font-semibold tabular-nums">
                  {formatNumber(metrics.titleFitCount)}
                </span>
                <Badge variant="success">Fit</Badge>
              </div>
              <div className="rounded-md border border-border p-2">
                <span className="block font-mono text-lg font-semibold tabular-nums">
                  {formatNumber(metrics.titleNoFitCount)}
                </span>
                <Badge variant="destructive">No Fit</Badge>
              </div>
              <div className="rounded-md border border-border p-2">
                <span className="block font-mono text-lg font-semibold tabular-nums">
                  {formatNumber(metrics.titlePendingCount)}
                </span>
                <Badge variant="outline">Pending</Badge>
              </div>
              <div className="rounded-md border border-border p-2">
                <span className="block font-mono text-lg font-semibold tabular-nums">
                  {formatNumber(metrics.titleErrorCount)}
                </span>
                <Badge
                  variant={metrics.titleErrorCount > 0 ? "warning" : "outline"}
                >
                  Errors
                </Badge>
              </div>
            </div>

            {(metrics.companyErrorCount > 0 || metrics.titleErrorCount > 0) && (
              <div className="flex items-center gap-2 text-xs text-amber-700">
                <AlertCircleIcon className="size-3.5 shrink-0" />
                <span>
                  Failed AI evaluations are marked as Error (never no_fit) and
                  can be retried.
                </span>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Stage 3: Post-Fit Validation & Final Qualification */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheckIcon className="size-4 text-muted-foreground" />
            <span>3. Post-Fit Validation &amp; Final Cleaning</span>
          </CardTitle>
          <CardDescription>
            Applies personal email exclusion (with company-domain exception),
            email domain matching, person name cleaning, and company name
            cleaning.
          </CardDescription>
          <CardAction>
            <div className="flex flex-wrap items-center gap-2">
              {metrics.finalQualifiedLeads > 0 && (
                <>
                  <Button variant="outline" size="sm" asChild>
                    <Link href={`/campaigns/${campaignId}/qualified`}>
                      View Qualified Leads
                    </Link>
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <a href={`/api/campaigns/${campaignId}/export`}>
                      <DownloadIcon data-icon="inline-start" />
                      Export CSV
                    </a>
                  </Button>
                </>
              )}

              {runningStage === "POST_FIT" ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    stopRequestedRef.current = true;
                  }}
                >
                  <SquareIcon data-icon="inline-start" />
                  Stop
                </Button>
              ) : (
                <Button
                  size="sm"
                  disabled={
                    runningStage !== null ||
                    postFitEligibleCount === 0 ||
                    metrics.postFitPendingCount === 0
                  }
                  onClick={() => void runPostFitLoop()}
                >
                  <PlayIcon data-icon="inline-start" />
                  {metrics.postFitPendingCount === 0 && postFitEligibleCount > 0
                    ? "Completed"
                    : "Run Post-Fit Checks"}
                </Button>
              )}
            </div>
          </CardAction>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">
                {runningStage === "POST_FIT" ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                    <Spinner className="size-3" />
                    Validating domains &amp; cleaning records...
                  </span>
                ) : (
                  `Validated ${formatNumber(postFitDoneCount)} of ${formatNumber(
                    postFitEligibleCount
                  )} company + title fit leads`
                )}
              </span>
              <span className="font-mono font-medium tabular-nums">
                {postFitPercent}%
              </span>
            </div>
            <Progress value={postFitPercent} />
          </div>

          <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
            <div className="rounded-md border border-border p-2.5">
              <span className="block font-mono text-lg font-semibold tabular-nums">
                {formatNumber(metrics.finalQualifiedLeads)}
              </span>
              <Badge variant="success">Final Qualified</Badge>
            </div>
            <div className="rounded-md border border-border p-2.5">
              <span className="block font-mono text-lg font-semibold tabular-nums">
                {formatNumber(metrics.personalEmailDrops)}
              </span>
              <Badge variant="warning">Personal Email Drops</Badge>
            </div>
            <div className="rounded-md border border-border p-2.5">
              <span className="block font-mono text-lg font-semibold tabular-nums">
                {formatNumber(metrics.domainMismatchDrops)}
              </span>
              <Badge variant="destructive">Domain Mismatch</Badge>
            </div>
            <div className="rounded-md border border-border p-2.5">
              <span className="block font-mono text-lg font-semibold tabular-nums">
                {formatNumber(metrics.postFitPendingCount)}
              </span>
              <Badge variant="outline">Pending Post-Fit</Badge>
            </div>
          </div>

          {lastBatchNote && (
            <p className="text-xs text-muted-foreground">{lastBatchNote}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
