"use client";

import { useEffect, useState } from "react";
import {
  AlertCircleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  EyeIcon,
  RefreshCwIcon,
  SearchIcon,
  UsersIcon,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { formatNumber } from "@/lib/format";
import type {
  FitStatusDto,
  LeadFinalStatusDto,
  LeadPreviewItemDto,
  PaginatedLeadsPreviewDto,
  PostFitStatusDto,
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
  EmptyContent,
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

const FIT_BADGE: Record<
  FitStatusDto | TitleFitStatusDto,
  {
    label: string;
    variant: "success" | "destructive" | "warning" | "outline" | "secondary";
  }
> = {
  PENDING: { label: "Pending", variant: "outline" },
  SKIPPED: { label: "Skipped", variant: "secondary" },
  FIT: { label: "Fit", variant: "success" },
  NO_FIT: { label: "No Fit", variant: "destructive" },
  ERROR: { label: "Error", variant: "warning" },
};

const FINAL_STATUS_META: Record<
  LeadFinalStatusDto,
  {
    label: string;
    variant: "success" | "destructive" | "warning" | "outline" | "secondary";
  }
> = {
  QUALIFIED: { label: "Qualified", variant: "success" },
  DROPPED_POST_FIT: { label: "Post-Fit Drop", variant: "warning" },
  TITLE_NO_FIT: { label: "Title No Fit", variant: "destructive" },
  COMPANY_NO_FIT: { label: "Company No Fit", variant: "destructive" },
  DROPPED_PREPROCESSING: { label: "Preprocess Drop", variant: "secondary" },
  ERROR: { label: "AI Error", variant: "warning" },
  PENDING: { label: "Pending", variant: "outline" },
};

const POST_FIT_LABELS: Record<PostFitStatusDto, string> = {
  PENDING: "Pending",
  PASSED: "Passed",
  DROPPED_PERSONAL_EMAIL: "Personal Email",
  DROPPED_DOMAIN_MISMATCH: "Domain Mismatch",
};

function getDisplayPersonName(lead: LeadPreviewItemDto): {
  primary: string;
  rawDiffers: boolean;
  rawLabel: string;
} {
  const cleaned = [lead.cleanedFirstName, lead.cleanedLastName]
    .filter(Boolean)
    .join(" ")
    .trim();
  const raw =
    lead.fullName ||
    [lead.firstName, lead.lastName].filter(Boolean).join(" ").trim();

  const primary = cleaned || raw || "—";
  const rawDiffers = Boolean(cleaned && raw && cleaned !== raw);
  return { primary, rawDiffers, rawLabel: raw };
}

export function CampaignLeadsPreview({
  campaignId,
  defaultFinalStatus = "ALL",
  qualifiedCount = 0,
}: {
  campaignId: string;
  defaultFinalStatus?: LeadFinalStatusDto | "ALL";
  qualifiedCount?: number;
}) {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [industryInput, setIndustryInput] = useState("");
  const [debouncedIndustry, setDebouncedIndustry] = useState("");

  const [finalStatusFilter, setFinalStatusFilter] = useState<
    LeadFinalStatusDto | "ALL"
  >(defaultFinalStatus);
  const [statusFilter, setStatusFilter] = useState<
    PreprocessingStatusDto | "ALL"
  >("ALL");
  const [companyFitFilter, setCompanyFitFilter] = useState<FitStatusDto | "ALL">(
    "ALL"
  );
  const [titleFitFilter, setTitleFitFilter] = useState<
    TitleFitStatusDto | "ALL"
  >("ALL");
  const [sortOrder, setSortOrder] = useState<
    "row_asc" | "row_desc" | "name_asc" | "company_asc" | "employees_desc"
  >("row_asc");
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
      const nextSearch = searchInput.trim();
      const nextIndustry = industryInput.trim();
      if (
        debouncedSearch !== nextSearch ||
        debouncedIndustry !== nextIndustry
      ) {
        setLoading(true);
        setDebouncedSearch(nextSearch);
        setDebouncedIndustry(nextIndustry);
        setPage(1);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput, debouncedSearch, industryInput, debouncedIndustry]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({
      page: String(page),
      pageSize: "25",
      finalStatus: finalStatusFilter,
      preprocessingStatus: statusFilter,
      companyFit: companyFitFilter,
      titleFit: titleFitFilter,
      sort: sortOrder,
    });
    if (debouncedSearch) {
      params.set("search", debouncedSearch);
    }
    if (debouncedIndustry) {
      params.set("industry", debouncedIndustry);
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
    finalStatusFilter,
    statusFilter,
    companyFitFilter,
    titleFitFilter,
    sortOrder,
    debouncedSearch,
    debouncedIndustry,
    refreshTick,
  ]);

  function getQualificationStatusBadge(lead: LeadPreviewItemDto) {
    if (
      lead.finalStatus === "DROPPED_POST_FIT" &&
      lead.qualificationResult?.postFitStatus
    ) {
      const label = POST_FIT_LABELS[lead.qualificationResult.postFitStatus];
      return <Badge variant="warning">{label}</Badge>;
    }
    const meta = FINAL_STATUS_META[lead.finalStatus];
    return <Badge variant={meta.variant}>{meta.label}</Badge>;
  }

  const hasActiveFilters =
    Boolean(debouncedSearch) ||
    Boolean(debouncedIndustry) ||
    finalStatusFilter !== defaultFinalStatus ||
    statusFilter !== "ALL" ||
    companyFitFilter !== "ALL" ||
    titleFitFilter !== "ALL";

  function clearFilters() {
    setLoading(true);
    setSearchInput("");
    setDebouncedSearch("");
    setIndustryInput("");
    setDebouncedIndustry("");
    setFinalStatusFilter(defaultFinalStatus);
    setStatusFilter("ALL");
    setCompanyFitFilter("ALL");
    setTitleFitFilter("ALL");
    setSortOrder("row_asc");
    setPage(1);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-col gap-2 sm:flex-row">
            <div className="relative flex-1 sm:max-w-xs">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search email, name, company, title..."
                className="pl-8"
                aria-label="Search campaign leads"
              />
            </div>

            <Input
              value={industryInput}
              onChange={(e) => setIndustryInput(e.target.value)}
              placeholder="Filter industry..."
              className="sm:max-w-44"
              aria-label="Filter by industry"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {qualifiedCount > 0 && (
              <Button variant="outline" size="sm" asChild>
                <a href={`/api/campaigns/${campaignId}/export`}>
                  <DownloadIcon data-icon="inline-start" />
                  Export Qualified CSV ({formatNumber(qualifiedCount)})
                </a>
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={finalStatusFilter}
            onValueChange={(value) => {
              setLoading(true);
              setFinalStatusFilter(value as LeadFinalStatusDto | "ALL");
              setPage(1);
            }}
          >
            <SelectTrigger className="w-44" aria-label="Filter qualification status">
              <SelectValue placeholder="Qualification Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="ALL">Status: All Leads</SelectItem>
                <SelectItem value="QUALIFIED">Qualified Only</SelectItem>
                <SelectItem value="DROPPED_POST_FIT">
                  Dropped: Post-Fit
                </SelectItem>
                <SelectItem value="COMPANY_NO_FIT">
                  Dropped: Company No-Fit
                </SelectItem>
                <SelectItem value="TITLE_NO_FIT">
                  Dropped: Title No-Fit
                </SelectItem>
                <SelectItem value="DROPPED_PREPROCESSING">
                  Dropped: Preprocessing
                </SelectItem>
                <SelectItem value="ERROR">AI Errors</SelectItem>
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
                <SelectItem value="ALL">Preprocess: All</SelectItem>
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
            value={sortOrder}
            onValueChange={(value) => {
              setLoading(true);
              setSortOrder(
                value as
                  | "row_asc"
                  | "row_desc"
                  | "name_asc"
                  | "company_asc"
                  | "employees_desc"
              );
              setPage(1);
            }}
          >
            <SelectTrigger className="w-44" aria-label="Sort leads">
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="row_asc">Sort: Row # (Asc)</SelectItem>
                <SelectItem value="row_desc">Sort: Row # (Desc)</SelectItem>
                <SelectItem value="name_asc">Sort: Person Name</SelectItem>
                <SelectItem value="company_asc">Sort: Company Name</SelectItem>
                <SelectItem value="employees_desc">
                  Sort: Employees (High–Low)
                </SelectItem>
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
              Try adjusting your search query, industry, or qualification
              filters.
            </EmptyDescription>
          </EmptyHeader>
          {hasActiveFilters && (
            <EmptyContent>
              <Button variant="outline" size="sm" onClick={clearFilters}>
                Clear Filters
              </Button>
            </EmptyContent>
          )}
        </Empty>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-2.5">Person</TableHead>
                  <TableHead className="px-2.5">Title</TableHead>
                  <TableHead className="px-2.5">Company</TableHead>
                  <TableHead className="px-2.5">Email</TableHead>
                  <TableHead className="hidden px-2.5 xl:table-cell">Industry</TableHead>
                  <TableHead className="px-2.5 text-right">Size</TableHead>
                  <TableHead className="px-2.5">Co. Fit</TableHead>
                  <TableHead className="px-2.5">Title Fit</TableHead>
                  <TableHead className="px-2.5">Status</TableHead>
                  <TableHead className="px-2.5 text-right">View</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.items.map((lead) => {
                  const person = getDisplayPersonName(lead);
                  const displayCompany =
                    lead.cleanedCompanyName || lead.companyName || "—";
                  const companyRawDiffers = Boolean(
                    lead.cleanedCompanyName &&
                      lead.companyName &&
                      lead.cleanedCompanyName !== lead.companyName
                  );

                  const compStatus =
                    lead.qualificationResult?.companyFit ?? "PENDING";
                  const titleStatus =
                    lead.qualificationResult?.titleFit ?? "PENDING";
                  const compMeta = FIT_BADGE[compStatus];
                  const titleMeta = FIT_BADGE[titleStatus];

                  const employeesDisplay =
                    lead.employeeCount !== null &&
                    lead.employeeCount !== undefined
                      ? formatNumber(lead.employeeCount)
                      : lead.employeeCountRaw || "—";

                  return (
                    <TableRow key={lead.id}>
                      <TableCell className="max-w-[130px] px-2.5">
                        <div className="truncate font-medium">
                          {person.primary}
                        </div>
                        {person.rawDiffers && (
                          <div className="truncate text-[11px] text-muted-foreground">
                            Raw: {person.rawLabel}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="max-w-[130px] truncate px-2.5 text-muted-foreground">
                        {lead.jobTitle || "—"}
                      </TableCell>
                      <TableCell className="max-w-[150px] px-2.5">
                        <div className="truncate font-medium">
                          {displayCompany}
                        </div>
                        <div className="truncate font-mono text-[11px] text-muted-foreground">
                          {companyRawDiffers
                            ? `Raw: ${lead.companyName}`
                            : lead.companyDomain || "—"}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[165px] truncate px-2.5 font-mono text-xs">
                        {lead.email || "—"}
                      </TableCell>
                      <TableCell className="hidden max-w-[120px] truncate px-2.5 text-xs text-muted-foreground xl:table-cell">
                        {lead.industry || "—"}
                      </TableCell>
                      <TableCell className="px-2.5 text-right font-mono text-xs tabular-nums">
                        {employeesDisplay}
                      </TableCell>
                      <TableCell className="px-2.5">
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
                      <TableCell className="px-2.5">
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
                      <TableCell className="px-2.5">{getQualificationStatusBadge(lead)}</TableCell>
                      <TableCell className="px-2.5 text-right">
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
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Lead Detail &middot; Row #{selectedLead?.rowNumber}
            </DialogTitle>
            <DialogDescription>
              {selectedLead?.email || "No email"} &middot;{" "}
              {selectedLead?.cleanedCompanyName ||
                selectedLead?.companyName ||
                "Unknown company"}
            </DialogDescription>
          </DialogHeader>

          {selectedLead && (
            <div className="flex flex-col gap-4 text-sm">
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-border p-3 text-xs">
                <div>
                  <span className="text-muted-foreground">
                    Cleaned Person Name
                  </span>
                  <p className="font-medium text-foreground">
                    {getDisplayPersonName(selectedLead).primary}
                  </p>
                  {getDisplayPersonName(selectedLead).rawDiffers && (
                    <p className="text-[11px] text-muted-foreground">
                      Raw: {getDisplayPersonName(selectedLead).rawLabel}
                    </p>
                  )}
                </div>
                <div>
                  <span className="text-muted-foreground">
                    Cleaned Company Name
                  </span>
                  <p className="font-medium text-foreground">
                    {selectedLead.cleanedCompanyName ||
                      selectedLead.companyName ||
                      "—"}
                  </p>
                  {selectedLead.cleanedCompanyName &&
                    selectedLead.companyName &&
                    selectedLead.cleanedCompanyName !==
                      selectedLead.companyName && (
                      <p className="text-[11px] text-muted-foreground">
                        Raw: {selectedLead.companyName}
                      </p>
                    )}
                </div>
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
                    {selectedLead.employeeCount ??
                      selectedLead.employeeCountRaw ??
                      "—"}
                    )
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Email Domain</span>
                  <p className="font-mono text-foreground">
                    {selectedLead.qualificationResult?.emailDomain || "—"}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Company Domain</span>
                  <p className="font-mono text-foreground">
                    {selectedLead.qualificationResult
                      ?.normalizedCompanyDomain ||
                      selectedLead.companyDomain ||
                      "—"}
                  </p>
                </div>
              </div>

              {selectedLead.dropReason && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs">
                  <span className="font-semibold text-destructive">
                    Drop Reason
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

                  <div className="rounded-lg border border-border p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">Post-Fit Validation</span>
                      <Badge
                        variant={
                          selectedLead.qualificationResult.qualified
                            ? "success"
                            : "outline"
                        }
                      >
                        {
                          POST_FIT_LABELS[
                            selectedLead.qualificationResult.postFitStatus
                          ]
                        }
                      </Badge>
                    </div>
                    <p className="mt-1.5 leading-relaxed text-muted-foreground">
                      {selectedLead.qualificationResult.postFitReason ||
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
