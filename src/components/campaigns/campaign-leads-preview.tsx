"use client";

import { useEffect, useState } from "react";
import {
  AlertCircleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  RefreshCwIcon,
  SearchIcon,
  UsersIcon,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { formatNumber } from "@/lib/format";
import type {
  PaginatedLeadsPreviewDto,
  PreprocessingStatusDto,
} from "@/types/campaign";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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

const STATUS_LABELS: Record<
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

export function CampaignLeadsPreview({ campaignId }: { campaignId: string }) {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    PreprocessingStatusDto | "ALL"
  >("ALL");
  const [page, setPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);

  const [result, setResult] = useState<PaginatedLeadsPreviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
  }, [campaignId, page, statusFilter, debouncedSearch, refreshTick]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search email, name, company, title..."
            className="pl-8"
            aria-label="Search campaign leads"
          />
        </div>

        <Select
          value={statusFilter}
          onValueChange={(value) => {
            setLoading(true);
            setStatusFilter(value as PreprocessingStatusDto | "ALL");
            setPage(1);
          }}
        >
          <SelectTrigger className="w-48" aria-label="Filter preprocessing status">
            <SelectValue placeholder="Preprocessing status" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="ALL">All Imported Leads</SelectItem>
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
              {debouncedSearch || statusFilter !== "ALL"
                ? "Try clearing your search or status filter."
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
                  <TableHead className="w-16">Row</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Title</TableHead>
                  <TableHead>Company</TableHead>
                  <TableHead>Preprocessing</TableHead>
                  <TableHead>Drop Reason</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.items.map((lead) => {
                  const meta = STATUS_LABELS[lead.preprocessingStatus];
                  const contactName =
                    lead.fullName ||
                    [lead.firstName, lead.lastName].filter(Boolean).join(" ") ||
                    "—";

                  return (
                    <TableRow key={lead.id}>
                      <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                        {lead.rowNumber}
                      </TableCell>
                      <TableCell className="max-w-[200px] truncate font-mono text-xs">
                        {lead.email || "—"}
                      </TableCell>
                      <TableCell className="max-w-[160px] truncate">
                        {contactName}
                      </TableCell>
                      <TableCell className="max-w-[180px] truncate text-muted-foreground">
                        {lead.jobTitle || "—"}
                      </TableCell>
                      <TableCell className="max-w-[180px]">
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
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                      </TableCell>
                      <TableCell className="max-w-[240px] truncate text-xs text-muted-foreground">
                        {lead.dropReason || "—"}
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
    </div>
  );
}
