"use client";

import { useState } from "react";
import {
  AlertCircleIcon,
  RotateCcwIcon,
  SaveIcon,
  SparklesIcon,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import type {
  CampaignPromptDto,
  IcpBasicSummaryDto,
} from "@/types/campaign";
import type { PromptsOverviewDto } from "@/services/qualification.service";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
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
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";

function PromptCard({
  campaignId,
  prompt,
  title,
  description,
  onSaved,
}: {
  campaignId: string;
  prompt: CampaignPromptDto;
  title: string;
  description: string;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState(prompt.promptText);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);

  const isDirty = draft.trim() !== prompt.promptText.trim();
  const canReset =
    prompt.isCustom ||
    prompt.promptText.trim() !== prompt.generatedPromptText.trim();

  async function handleSave() {
    if (draft.trim().length < 20) {
      toast.error("Prompt must be at least 20 characters.");
      return;
    }
    setSaving(true);
    try {
      await apiFetch<CampaignPromptDto>(`/api/campaigns/${campaignId}/prompts`, {
        method: "PATCH",
        body: JSON.stringify({
          action: "save",
          type: prompt.type,
          promptText: draft.trim(),
        }),
      });
      toast.success(`${title} saved.`);
      onSaved();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : `Failed to save ${title}.`
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleReset() {
    setResetting(true);
    try {
      const updated = await apiFetch<CampaignPromptDto>(
        `/api/campaigns/${campaignId}/prompts`,
        {
          method: "PATCH",
          body: JSON.stringify({
            action: "reset",
            type: prompt.type,
          }),
        }
      );
      setDraft(updated.promptText);
      toast.success(`${title} restored to generated baseline.`);
      onSaved();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : `Failed to reset ${title}.`
      );
    } finally {
      setResetting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
        <CardAction className="flex items-center gap-1.5">
          {prompt.isCustom ? (
            <Badge variant="info">Edited</Badge>
          ) : (
            <Badge variant="secondary">Auto-generated</Badge>
          )}
          <Badge variant="outline">v{prompt.version}</Badge>
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-col gap-2">
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={10}
          className="font-mono text-xs leading-relaxed"
          disabled={saving || resetting}
          aria-label={title}
        />
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{draft.trim().length} characters</span>
          {isDirty && (
            <span className="font-medium text-amber-600">Unsaved changes</span>
          )}
        </div>
      </CardContent>

      <CardFooter className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!canReset || saving || resetting}
          onClick={() => void handleReset()}
        >
          {resetting ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <RotateCcwIcon data-icon="inline-start" />
          )}
          Reset
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={!isDirty || saving || resetting}
          onClick={() => void handleSave()}
        >
          {saving ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <SaveIcon data-icon="inline-start" />
          )}
          {saving ? "Saving..." : "Save Prompt"}
        </Button>
      </CardFooter>
    </Card>
  );
}

export function PromptEditorPanel({
  campaignId,
  hasIcpContext,
  icpSummary,
  prompts,
  onUpdated,
}: {
  campaignId: string;
  hasIcpContext: boolean;
  icpSummary: IcpBasicSummaryDto | null;
  prompts: CampaignPromptDto[];
  onUpdated: () => void;
}) {
  const [generating, setGenerating] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);

  const companyPrompt = prompts.find((p) => p.type === "COMPANY_FIT") ?? null;
  const titlePrompt = prompts.find((p) => p.type === "TITLE_FIT") ?? null;

  async function handleGenerate(force: boolean) {
    setGenerating(true);
    try {
      await apiFetch<PromptsOverviewDto>(
        `/api/campaigns/${campaignId}/prompts`,
        {
          method: "POST",
          body: JSON.stringify({ force }),
        }
      );
      toast.success(
        force
          ? "Regenerated Company-Fit and Title-Fit prompts from ICP."
          : "Generated Company-Fit and Title-Fit prompts from ICP."
      );
      onUpdated();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to generate prompts."
      );
    } finally {
      setGenerating(false);
      setConfirmRegenerate(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Structured ICP Summary */}
      <Card>
        <CardHeader>
          <CardTitle>ICP Analysis &amp; Prompt Controls</CardTitle>
          <CardDescription>
            Generate structured Company-Fit and Title-Fit instructions from the
            extracted ICP PDF and campaign segment description.
          </CardDescription>
          <CardAction>
            {prompts.length === 0 ? (
              <Button
                disabled={!hasIcpContext || generating}
                onClick={() => void handleGenerate(false)}
              >
                {generating ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <SparklesIcon data-icon="inline-start" />
                )}
                {generating ? "Generating..." : "Generate Prompts from ICP"}
              </Button>
            ) : (
              <Button
                variant="outline"
                disabled={!hasIcpContext || generating}
                onClick={() => setConfirmRegenerate(true)}
              >
                {generating ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <SparklesIcon data-icon="inline-start" />
                )}
                {generating ? "Regenerating..." : "Regenerate Prompts"}
              </Button>
            )}
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {!hasIcpContext && (
            <Alert variant="destructive">
              <AlertCircleIcon />
              <AlertTitle>ICP text or segment details required</AlertTitle>
              <AlertDescription>
                Upload a readable ICP PDF or add a Segment Description before
                generating AI prompts.
              </AlertDescription>
            </Alert>
          )}

          {icpSummary?.overview ? (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-2 rounded-lg border border-border p-3.5 md:col-span-2">
                <span className="text-xs font-semibold text-muted-foreground uppercase">
                  ICP Overview
                </span>
                <p className="text-sm leading-relaxed">{icpSummary.overview}</p>
              </div>

              <div className="flex flex-col gap-2 rounded-lg border border-border p-3.5">
                <span className="text-xs font-semibold text-muted-foreground uppercase">
                  Target Industries &amp; Size
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(icpSummary.targetIndustries ?? []).map((item) => (
                    <Badge key={item} variant="secondary">
                      {item}
                    </Badge>
                  ))}
                  {icpSummary.employeeSizeRange && (
                    <Badge variant="outline">
                      Headcount: {icpSummary.employeeSizeRange}
                    </Badge>
                  )}
                </div>
                {(icpSummary.targetGeographies ?? []).length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    Geographies: {icpSummary.targetGeographies?.join(", ")}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-2 rounded-lg border border-border p-3.5">
                <span className="text-xs font-semibold text-muted-foreground uppercase">
                  Target Decision Makers
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(icpSummary.primaryDecisionMakers ?? []).map((item) => (
                    <Badge key={item} variant="success">
                      {item}
                    </Badge>
                  ))}
                  {(icpSummary.secondaryDecisionMakers ?? []).map((item) => (
                    <Badge key={item} variant="outline">
                      {item}
                    </Badge>
                  ))}
                </div>
                {(icpSummary.disqualifyingSignals ?? []).length > 0 && (
                  <p className="text-xs text-destructive">
                    Exclusions: {icpSummary.disqualifyingSignals?.join("; ")}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Click &ldquo;Generate Prompts from ICP&rdquo; to extract
              structured firmographics, decision makers, and editable AI
              qualification prompts.
            </p>
          )}
        </CardContent>
      </Card>

      {prompts.length === 0 ? (
        <Empty className="border border-dashed py-12">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SparklesIcon />
            </EmptyMedia>
            <EmptyTitle>No qualification prompts generated yet</EmptyTitle>
            <EmptyDescription>
              Generate Company-Fit and Title-Fit prompts from your uploaded ICP
              PDF, then review or customize them before running AI
              classification.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              disabled={!hasIcpContext || generating}
              onClick={() => void handleGenerate(false)}
            >
              {generating ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <SparklesIcon data-icon="inline-start" />
              )}
              {generating ? "Generating..." : "Generate Prompts from ICP"}
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {companyPrompt && (
            <PromptCard
              key={`${companyPrompt.id}-${companyPrompt.version}`}
              campaignId={campaignId}
              prompt={companyPrompt}
              title="Company-Fit Prompt"
              description="Evaluates company description, industry, employee count, and location against the ICP."
              onSaved={onUpdated}
            />
          )}

          {titlePrompt && (
            <PromptCard
              key={`${titlePrompt.id}-${titlePrompt.version}`}
              campaignId={campaignId}
              prompt={titlePrompt}
              title="Title-Fit Prompt"
              description="Runs strictly on company-fit leads to evaluate job titles against ICP decision makers."
              onSaved={onUpdated}
            />
          )}
        </div>
      )}

      <AlertDialog open={confirmRegenerate} onOpenChange={setConfirmRegenerate}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Regenerate prompts from ICP?</AlertDialogTitle>
            <AlertDialogDescription>
              This replaces the current Company-Fit and Title-Fit prompts with
              freshly generated instructions from your ICP PDF and segment
              description.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={generating}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void handleGenerate(true);
              }}
              disabled={generating}
            >
              {generating && <Spinner data-icon="inline-start" />}
              {generating ? "Regenerating..." : "Regenerate Prompts"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
