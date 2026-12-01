"use client";

import { useEffect, useState } from "react";
import {
  AlertCircleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  EyeIcon,
  RefreshCwIcon,
  SearchIcon,
  UsersIcon,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { formatNumber } from "@/lib/format";
import type {
  FitStatusDto,
  LeadPreviewItemDto,
  PaginatedLeadsPreviewDto,
  PreprocessingStatusDto,
  TitleFitStatusDto,
} from "@/types/campaign";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const PREPROCESSING_LABELS: Record<
  PreprocessingStatusDto,
  { label: string; variant: "success" | "destructive" | "warning" | "outline" }
> = {
  PENDING: { label: "Pending", variant: "outline" },
  VALID: { label: "Valid", variant: "success" },
  DROPPED_BLANK_EMAIL: { label: "Blank Email", variant: "destructive" },
  DROPPED_MALFORMED_EMAIL: { label: "Malformed Email", variant: "destructive" },
  DROPPED_DUPLICATE_EMAIL: { label: "Duplicate Email", variant: "warning" },
  PARSE_ERROR: { label: "Parse Error", variant: "destructive" },
};

const FIT_BADGE: Record<
  FitStatusDto | TitleFitStatusDto,
  { label: string; variant: "success" | "destructive" | "warning" | "outline" | "secondary" }
> = {
  PENDING: { label: "Pending", variant: "outline" },
  SKIPPED: { label: "Skipped", variant: "secondary" },
  FIT: { label: "Fit", variant: "success" },
  NO_FIT: { label: "No Fit", variant: "destructive" },
  ERROR: { label: "Error", variant: "warning" },
};

export function CampaignLeadsPreview({ campaignId }: { campaignId: string }) {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    PreprocessingStatusDto | "ALL"
  >("ALL");
  const [companyFitFilter, setCompanyFitFilter] = useState<FitStatusDto | "ALL">(
    "ALL"
  );
  const [titleFitFilter, setTitleFitFilter] = useState<
    TitleFitStatusDto | "ALL"
  >("ALL");
  const [page, setPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);

  const [result, setResult] = useState<PaginatedLeadsPreviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedLead, setSelectedLead] = useState<LeadPreviewItemDto | null>(
    null
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      if (debouncedSearch !== searchInput.trim()) {
        setLoading(true);
        setDebouncedSearch(searchInput.trim());
        setPage(1);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput, debouncedSearch]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({
      page: String(page),
      pageSize: "25",
      preprocessingStatus: statusFilter,
      companyFit: companyFitFilter,
      titleFit: titleFitFilter,
    });
    if (debouncedSearch) {
      params.set("search", debouncedSearch);
    }

    apiFetch<PaginatedLeadsPreviewDto>(
      `/api/campaigns/${campaignId}/leads?${params.toString()}`,
      { cache: "no-store" }
    )
      .then((data) => {
        if (!active) return;
        setResult(data);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load leads.");
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    campaignId,
    page,
    statusFilter,
    companyFitFilter,
    titleFitFilter,
    debouncedSearch,
    refreshTick,
  ]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 lg:max-w-sm">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search email, name, company, title..."
            className="pl-8"
            aria-label="Search campaign leads"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={statusFilter}
            onValueChange={(value) => {
              setLoading(true);
              setStatusFilter(value as PreprocessingStatusDto | "ALL");
              setPage(1);
            }}
          >
            <SelectTrigger
              className="w-40"
              aria-label="Filter preprocessing status"
            >
              <SelectValue placeholder="Preprocessing" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="ALL">All Imported</SelectItem>
                <SelectItem value="VALID">Valid Only</SelectItem>
                <SelectItem value="DROPPED_BLANK_EMAIL">Blank Email</SelectItem>
                <SelectItem value="DROPPED_MALFORMED_EMAIL">
                  Malformed Email
                </SelectItem>
                <SelectItem value="DROPPED_DUPLICATE_EMAIL">
                  Duplicate Email
                </SelectItem>
                <SelectItem value="PARSE_ERROR">Parse Error</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>

          <Select
            value={companyFitFilter}
            onValueChange={(value) => {
              setLoading(true);
              setCompanyFitFilter(value as FitStatusDto | "ALL");
              setPage(1);
            }}
          >
            <SelectTrigger className="w-36" aria-label="Filter company fit">
              <SelectValue placeholder="Company Fit" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="ALL">Company: All</SelectItem>
                <SelectItem value="FIT">Company: Fit</SelectItem>
                <SelectItem value="NO_FIT">Company: No Fit</SelectItem>
                <SelectItem value="PENDING">Company: Pending</SelectItem>
                <SelectItem value="ERROR">Company: Error</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>

          <Select
            value={titleFitFilter}
            onValueChange={(value) => {
              setLoading(true);
              setTitleFitFilter(value as TitleFitStatusDto | "ALL");
              setPage(1);
            }}
          >
            <SelectTrigger className="w-36" aria-label="Filter title fit">
              <SelectValue placeholder="Title Fit" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="ALL">Title: All</SelectItem>
                <SelectItem value="FIT">Title: Fit</SelectItem>
                <SelectItem value="NO_FIT">Title: No Fit</SelectItem>
                <SelectItem value="SKIPPED">Title: Skipped</SelectItem>
                <SelectItem value="PENDING">Title: Pending</SelectItem>
                <SelectItem value="ERROR">Title: Error</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      </div>

      {loading ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : error ? (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Unable to load leads</AlertTitle>
          <AlertDescription className="flex items-center justify-between gap-2">
            <span>{error}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setLoading(true);
                setRefreshTick((t) => t + 1);
              }}
            >
              <RefreshCwIcon data-icon="inline-start" />
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      ) : !result || result.items.length === 0 ? (
        <Empty className="border border-dashed py-10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <UsersIcon />
            </EmptyMedia>
            <EmptyTitle>No leads found</EmptyTitle>
            <EmptyDescription>
              {debouncedSearch ||
              statusFilter !== "ALL" ||
              companyFitFilter !== "ALL" ||
              titleFitFilter !== "ALL"
                ? "Try clearing your search or classification filters."
                : "Upload a CSV file to import and preprocess campaign leads."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-14">Row</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Title</TableHead>
                  <TableHead>Company</TableHead>
                  <TableHead>Preprocess</TableHead>
                  <TableHead>Company Fit</TableHead>
                  <TableHead>Title Fit</TableHead>
                  <TableHead className="text-right">Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.items.map((lead) => {
                  const preMeta = PREPROCESSING_LABELS[lead.preprocessingStatus];
                  const compStatus =
                    lead.qualificationResult?.companyFit ?? "PENDING";
                  const titleStatus =
                    lead.qualificationResult?.titleFit ?? "PENDING";
                  const compMeta = FIT_BADGE[compStatus];
                  const titleMeta = FIT_BADGE[titleStatus];

                  const contactName =
                    lead.fullName ||
                    [lead.firstName, lead.lastName].filter(Boolean).join(" ") ||
                    "—";

                  return (
                    <TableRow key={lead.id}>
                      <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                        {lead.rowNumber}
                      </TableCell>
                      <TableCell className="max-w-[190px] truncate font-mono text-xs">
                        {lead.email || "—"}
                      </TableCell>
                      <TableCell className="max-w-[140px] truncate">
                        {contactName}
                      </TableCell>
                      <TableCell className="max-w-[160px] truncate text-muted-foreground">
                        {lead.jobTitle || "—"}
                      </TableCell>
                      <TableCell className="max-w-[160px]">
                        <div className="truncate font-medium">
                          {lead.companyName || "—"}
                        </div>
                        {lead.companyDomain && (
                          <div className="truncate font-mono text-[11px] text-muted-foreground">
                            {lead.companyDomain}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={preMeta.variant}>{preMeta.label}</Badge>
                      </TableCell>
                      <TableCell>
                        {lead.preprocessingStatus === "VALID" ? (
                          <Badge variant={compMeta.variant}>
                            {compMeta.label}
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            —
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        {lead.preprocessingStatus === "VALID" ? (
                          <Badge variant={titleMeta.variant}>
                            {titleMeta.label}
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            —
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Inspect row ${lead.rowNumber}`}
                          onClick={() => setSelectedLead(lead)}
                        >
                          <EyeIcon />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground tabular-nums">
              Showing {formatNumber((result.page - 1) * result.pageSize + 1)}–
              {formatNumber(
                Math.min(result.page * result.pageSize, result.total)
              )}{" "}
              of {formatNumber(result.total)} rows
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={result.page <= 1}
                onClick={() => {
                  setLoading(true);
                  setPage((p) => Math.max(1, p - 1));
                }}
              >
                <ChevronLeftIcon data-icon="inline-start" />
                Previous
              </Button>
              <span className="px-2 font-mono text-xs text-muted-foreground tabular-nums">
                Page {result.page} / {result.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={result.page >= result.totalPages}
                onClick={() => {
                  setLoading(true);
                  setPage((p) => Math.min(result.totalPages, p + 1));
                }}
              >
                Next
                <ChevronRightIcon data-icon="inline-end" />
              </Button>
            </div>
          </div>
        </>
      )}

      <Dialog
        open={Boolean(selectedLead)}
        onOpenChange={(open) => {
          if (!open) setSelectedLead(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Lead Inspection &middot; Row #{selectedLead?.rowNumber}
            </DialogTitle>
            <DialogDescription>
              {selectedLead?.email || "No email"} &middot;{" "}
              {selectedLead?.companyName || "Unknown company"}
            </DialogDescription>
          </DialogHeader>

          {selectedLead && (
            <div className="flex flex-col gap-4 text-sm">
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-border p-3 text-xs">
                <div>
                  <span className="text-muted-foreground">Job Title</span>
                  <p className="font-medium text-foreground">
                    {selectedLead.jobTitle || "—"}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Industry / Size</span>
                  <p className="font-medium text-foreground">
                    {selectedLead.industry || "—"} (
                    {selectedLead.employeeCountRaw ||
                      selectedLead.employeeCount ||
                      "—"}
                    )
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Location</span>
                  <p className="font-medium text-foreground">
                    {selectedLead.location || "—"}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Domain</span>
                  <p className="font-mono text-foreground">
                    {selectedLead.companyDomain || "—"}
                  </p>
                </div>
              </div>

              {selectedLead.dropReason && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs">
                  <span className="font-semibold text-destructive">
                    Preprocessing Drop Reason
                  </span>
                  <p className="mt-1 text-foreground">
                    {selectedLead.dropReason}
                  </p>
                </div>
              )}

              {selectedLead.qualificationResult && (
                <div className="flex flex-col gap-3">
                  <div className="rounded-lg border border-border p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">Company Fit</span>
                      <div className="flex items-center gap-1.5">
                        {selectedLead.qualificationResult.companyFitModel && (
                          <Badge variant="outline">
                            {selectedLead.qualificationResult.companyFitModel}
                          </Badge>
                        )}
                        {selectedLead.qualificationResult
                          .companyFitPromptVersion && (
                          <Badge variant="outline">
                            Prompt v
                            {
                              selectedLead.qualificationResult
                                .companyFitPromptVersion
                            }
                          </Badge>
                        )}
                        <Badge
                          variant={
                            FIT_BADGE[
                              selectedLead.qualificationResult.companyFit
                            ].variant
                          }
                        >
                          {
                            FIT_BADGE[
                              selectedLead.qualificationResult.companyFit
                            ].label
                          }
                        </Badge>
                      </div>
                    </div>
                    <p className="mt-1.5 leading-relaxed text-muted-foreground">
                      {selectedLead.qualificationResult.companyFitReason ||
                        "Not evaluated yet."}
                    </p>
                  </div>

                  <div className="rounded-lg border border-border p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">Title Fit</span>
                      <div className="flex items-center gap-1.5">
                        {selectedLead.qualificationResult.titleFitModel && (
                          <Badge variant="outline">
                            {selectedLead.qualificationResult.titleFitModel}
                          </Badge>
                        )}
                        {selectedLead.qualificationResult
                          .titleFitPromptVersion && (
                          <Badge variant="outline">
                            Prompt v
                            {
                              selectedLead.qualificationResult
                                .titleFitPromptVersion
                            }
                          </Badge>
                        )}
                        <Badge
                          variant={
                            FIT_BADGE[selectedLead.qualificationResult.titleFit]
                              .variant
                          }
                        >
                          {
                            FIT_BADGE[selectedLead.qualificationResult.titleFit]
                              .label
                          }
                        </Badge>
                      </div>
                    </div>
                    <p className="mt-1.5 leading-relaxed text-muted-foreground">
                      {selectedLead.qualificationResult.titleFitReason ||
                        "Not evaluated yet."}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
