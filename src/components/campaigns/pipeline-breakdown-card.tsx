"use client";

import { useSyncExternalStore } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatNumber } from "@/lib/format";
import type { CampaignMetricsDto } from "@/types/campaign";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const subscribeNoop = () => () => {};

function useIsHydrated(): boolean {
  return useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );
}

export function PipelineBreakdownCard({
  metrics,
  title = "Processing Dashboard & Pipeline Funnel",
  description = "Complete funnel breakdown from CSV import through preprocessing, AI scoring, post-fit validation, and final qualification.",
}: {
  metrics: CampaignMetricsDto;
  title?: string;
  description?: string;
}) {
  const hydrated = useIsHydrated();

  const funnelData = [
    {
      stage: "Imported",
      count: metrics.totalImported,
      fill: "#475569",
    },
    {
      stage: "Valid",
      count: metrics.remainingAfterPreprocessing,
      fill: "#2563eb",
    },
    {
      stage: "Company Fit",
      count: metrics.companyFitCount,
      fill: "#4f46e5",
    },
    {
      stage: "Title Fit",
      count: metrics.titleFitCount,
      fill: "#7c3aed",
    },
    {
      stage: "Qualified",
      count: metrics.finalQualifiedLeads,
      fill: "#059669",
    },
  ];

  const dropData = [
    { label: "Blank Email", count: metrics.blankEmailDrops, fill: "#94a3b8" },
    { label: "Malformed Email", count: metrics.malformedEmailDrops, fill: "#64748b" },
    { label: "Duplicate Email", count: metrics.duplicateEmailDrops, fill: "#475569" },
    { label: "Company No-Fit", count: metrics.companyNoFitCount, fill: "#e11d48" },
    { label: "Title No-Fit", count: metrics.titleNoFitCount, fill: "#f97316" },
    { label: "Personal Email", count: metrics.personalEmailDrops, fill: "#d97706" },
    { label: "Domain Mismatch", count: metrics.domainMismatchDrops, fill: "#dc2626" },
  ];

  const conversionRate =
    metrics.totalImported > 0
      ? ((metrics.finalQualifiedLeads / metrics.totalImported) * 100).toFixed(1)
      : "0.0";

  const breakdownRows: Array<{
    label: string;
    value: number;
    category: string;
    bold?: boolean;
  }> = [
    { label: "Total imported leads", value: metrics.totalImported, category: "Input", bold: true },
    { label: "Blank email drops", value: metrics.blankEmailDrops, category: "Preprocess" },
    { label: "Malformed email drops", value: metrics.malformedEmailDrops, category: "Preprocess" },
    { label: "Duplicate email drops", value: metrics.duplicateEmailDrops, category: "Preprocess" },
    {
      label: "Remaining after preprocessing",
      value: metrics.remainingAfterPreprocessing,
      category: "Valid Pool",
      bold: true,
    },
    { label: "Company fit", value: metrics.companyFitCount, category: "AI Stage 1" },
    { label: "Company no_fit", value: metrics.companyNoFitCount, category: "AI Stage 1" },
    { label: "Title fit", value: metrics.titleFitCount, category: "AI Stage 2" },
    { label: "Title no_fit", value: metrics.titleNoFitCount, category: "AI Stage 2" },
    { label: "Personal email drops", value: metrics.personalEmailDrops, category: "Post-Fit" },
    { label: "Domain mismatch drops", value: metrics.domainMismatchDrops, category: "Post-Fit" },
    {
      label: "Final qualified leads",
      value: metrics.finalQualifiedLeads,
      category: "Output",
      bold: true,
    },
  ];

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>{title}</CardTitle>
            <CardDescription className="mt-1">{description}</CardDescription>
          </div>
          <Badge variant="outline" className="font-mono tabular-nums">
            {conversionRate}% end-to-end yield
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-6">
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Charts column */}
          <div className="flex flex-col gap-5">
            <div className="rounded-lg border border-border p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-foreground">
                  Stage Progression Funnel
                </span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  Leads retained per stage
                </span>
              </div>
              <div className="h-52 w-full">
                {hydrated && (
                  <ResponsiveContainer width="100%" height="100%" minWidth={220}>
                    <BarChart
                      data={funnelData}
                      margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="stage" tick={{ fontSize: 11 }} />
                      <YAxis
                        tick={{ fontSize: 11 }}
                        width={46}
                        tickFormatter={(v) => formatNumber(Number(v))}
                      />
                      <Tooltip
                        formatter={(value) => [
                          formatNumber(Number(value ?? 0)),
                          "Leads",
                        ]}
                      />
                      <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                        {funnelData.map((entry) => (
                          <Cell key={entry.stage} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-border p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-foreground">
                  Drop-Off Attribution
                </span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  Excluded records by reason
                </span>
              </div>
              <div className="h-56 w-full">
                {hydrated && (
                  <ResponsiveContainer width="100%" height="100%" minWidth={220}>
                    <BarChart
                      data={dropData}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 12, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                      <XAxis
                        type="number"
                        tick={{ fontSize: 11 }}
                        tickFormatter={(v) => formatNumber(Number(v))}
                      />
                      <YAxis
                        dataKey="label"
                        type="category"
                        width={110}
                        tick={{ fontSize: 11 }}
                      />
                      <Tooltip
                        formatter={(value) => [
                          formatNumber(Number(value ?? 0)),
                          "Dropped",
                        ]}
                      />
                      <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                        {dropData.map((entry) => (
                          <Cell key={entry.label} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* Structured 12-Metric Processing Breakdown Table */}
          <div className="rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Pipeline Metric</TableHead>
                  <TableHead>Stage</TableHead>
                  <TableHead className="text-right">Count</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {breakdownRows.map((row) => (
                  <TableRow
                    key={row.label}
                    className={row.bold ? "bg-muted/30" : undefined}
                  >
                    <TableCell
                      className={row.bold ? "text-sm font-semibold" : "text-sm"}
                    >
                      {row.label}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {row.category}
                    </TableCell>
                    <TableCell
                      className={`text-right font-mono tabular-nums ${
                        row.bold ? "font-semibold" : ""
                      }`}
                    >
                      {formatNumber(row.value)}
                    </TableCell>
                  </TableRow>
                ))}
                {(metrics.parseErrors > 0 ||
                  metrics.companyErrorCount > 0 ||
                  metrics.titleErrorCount > 0) && (
                  <>
                    <TableRow>
                      <TableCell className="text-xs text-muted-foreground">
                        CSV parsing errors
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        Errors
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums text-amber-700">
                        {formatNumber(metrics.parseErrors)}
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell className="text-xs text-muted-foreground">
                        AI failed records (Company / Title)
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        Errors
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums text-amber-700">
                        {formatNumber(
                          metrics.companyErrorCount + metrics.titleErrorCount
                        )}
                      </TableCell>
                    </TableRow>
                  </>
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
