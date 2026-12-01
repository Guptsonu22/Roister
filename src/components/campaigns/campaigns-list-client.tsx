"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  FolderKanbanIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { formatDate, formatNumber } from "@/lib/format";
import type {
  CampaignListItemDto,
  CampaignStatusDto,
  PaginatedCampaignsDto,
} from "@/types/campaign";
import { DeleteCampaignDialog } from "@/components/campaigns/delete-campaign-dialog";
import { EditCampaignDialog } from "@/components/campaigns/edit-campaign-dialog";
import { StatusBadge } from "@/components/campaigns/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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

const PAGE_SIZE = 10;

export function CampaignsListClient() {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<CampaignStatusDto | "ALL">(
    "ALL"
  );
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest" | "name">(
    "newest"
  );
  const [page, setPage] = useState(1);

  const [result, setResult] = useState<PaginatedCampaignsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editingCampaign, setEditingCampaign] =
    useState<CampaignListItemDto | null>(null);
  const [deletingCampaign, setDeletingCampaign] =
    useState<CampaignListItemDto | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchCampaigns = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(PAGE_SIZE),
        status: statusFilter,
        sort: sortOrder,
      });
      if (debouncedSearch) {
        params.set("search", debouncedSearch);
      }

      const data = await apiFetch<PaginatedCampaignsDto>(
        `/api/campaigns?${params.toString()}`,
        { cache: "no-store" }
      );
      setResult(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load campaigns."
      );
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, sortOrder, debouncedSearch]);

  useEffect(() => {
    void fetchCampaigns();
  }, [fetchCampaigns]);

  const hasActiveFilters =
    Boolean(debouncedSearch) || statusFilter !== "ALL" || sortOrder !== "newest";

  function clearFilters() {
    setSearchInput("");
    setDebouncedSearch("");
    setStatusFilter("ALL");
    setSortOrder("newest");
    setPage(1);
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>All Campaigns</CardTitle>
          <CardDescription>
            Search, filter, and manage lead qualification campaigns.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {/* Toolbar */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-sm">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by name, segment, or CSV..."
                className="pl-8"
                aria-label="Search campaigns"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={statusFilter}
                onValueChange={(value) => {
                  setStatusFilter(value as CampaignStatusDto | "ALL");
                  setPage(1);
                }}
              >
                <SelectTrigger className="w-36" aria-label="Filter by status">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="ALL">All Statuses</SelectItem>
                    <SelectItem value="DRAFT">Draft</SelectItem>
                    <SelectItem value="READY">Ready</SelectItem>
                    <SelectItem value="PROCESSING">Processing</SelectItem>
                    <SelectItem value="PAUSED">Paused</SelectItem>
                    <SelectItem value="COMPLETED">Completed</SelectItem>
                    <SelectItem value="FAILED">Failed</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>

              <Select
                value={sortOrder}
                onValueChange={(value) => {
                  setSortOrder(value as "newest" | "oldest" | "name");
                  setPage(1);
                }}
              >
                <SelectTrigger className="w-36" aria-label="Sort campaigns">
                  <SelectValue placeholder="Sort by" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="newest">Newest First</SelectItem>
                    <SelectItem value="oldest">Oldest First</SelectItem>
                    <SelectItem value="name">Name (A–Z)</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Content States */}
          {loading ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : error ? (
            <Alert variant="destructive">
              <AlertCircleIcon />
              <AlertTitle>Failed to load campaigns</AlertTitle>
              <AlertDescription className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <span>{error}</span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void fetchCampaigns()}
                >
                  <RefreshCwIcon data-icon="inline-start" />
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          ) : !result || result.items.length === 0 ? (
            <Empty className="border border-dashed py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <FolderKanbanIcon />
                </EmptyMedia>
                <EmptyTitle>
                  {hasActiveFilters
                    ? "No matching campaigns"
                    : "No campaigns created yet"}
                </EmptyTitle>
                <EmptyDescription>
                  {hasActiveFilters
                    ? "Try adjusting your search query or status filter."
                    : "Create your first campaign to upload a leads CSV and ICP PDF."}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                {hasActiveFilters ? (
                  <Button variant="outline" onClick={clearFilters}>
                    Clear Filters
                  </Button>
                ) : (
                  <Button asChild>
                    <Link href="/campaigns/new">
                      <PlusIcon data-icon="inline-start" />
                      Create Campaign
                    </Link>
                  </Button>
                )}
              </EmptyContent>
            </Empty>
          ) : (
            <>
              <div className="overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Campaign Name</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">
                        Imported Leads
                      </TableHead>
                      <TableHead className="text-right">
                        Qualified Leads
                      </TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.items.map((campaign) => (
                      <TableRow key={campaign.id}>
                        <TableCell className="max-w-xs">
                          <Link
                            href={`/campaigns/${campaign.id}`}
                            className="block truncate font-medium hover:underline"
                          >
                            {campaign.name}
                          </Link>
                          <span className="block truncate text-xs text-muted-foreground">
                            {campaign.segmentDescription ||
                              campaign.csvFileName ||
                              "No segment description"}
                          </span>
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={campaign.status} />
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          {formatNumber(campaign.importedLeadCount)}
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          {formatNumber(campaign.qualifiedLeadCount)}
                        </TableCell>
                        <TableCell className="text-muted-foreground whitespace-nowrap">
                          {formatDate(campaign.createdAt)}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-end gap-1">
                            <Button variant="ghost" size="sm" asChild>
                              <Link href={`/campaigns/${campaign.id}`}>
                                <ExternalLinkIcon data-icon="inline-start" />
                                Open
                              </Link>
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Edit ${campaign.name}`}
                              onClick={() => setEditingCampaign(campaign)}
                            >
                              <PencilIcon />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Delete ${campaign.name}`}
                              onClick={() => setDeletingCampaign(campaign)}
                            >
                              <Trash2Icon className="text-destructive" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Pagination */}
              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground tabular-nums">
                  Showing{" "}
                  {formatNumber((result.page - 1) * result.pageSize + 1)}–
                  {formatNumber(
                    Math.min(result.page * result.pageSize, result.total)
                  )}{" "}
                  of {formatNumber(result.total)} campaigns
                </p>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={result.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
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
                    onClick={() =>
                      setPage((p) => Math.min(result.totalPages, p + 1))
                    }
                  >
                    Next
                    <ChevronRightIcon data-icon="inline-end" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {editingCampaign && (
        <EditCampaignDialog
          open={Boolean(editingCampaign)}
          onOpenChange={(open) => {
            if (!open) setEditingCampaign(null);
          }}
          campaign={editingCampaign}
          onSaved={() => void fetchCampaigns()}
        />
      )}

      <DeleteCampaignDialog
        open={Boolean(deletingCampaign)}
        onOpenChange={(open) => {
          if (!open) setDeletingCampaign(null);
        }}
        campaign={deletingCampaign}
        onDeleted={() => void fetchCampaigns()}
      />
    </div>
  );
}
