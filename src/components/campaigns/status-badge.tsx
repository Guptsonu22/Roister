import { Badge } from "@/components/ui/badge";
import type { CampaignStatusDto, JobStatusDto } from "@/types/campaign";

type AnyStatus = CampaignStatusDto | JobStatusDto;

const STATUS_META: Record<
  AnyStatus,
  {
    label: string;
    variant:
      | "default"
      | "secondary"
      | "destructive"
      | "outline"
      | "success"
      | "warning"
      | "info";
  }
> = {
  DRAFT: { label: "Draft", variant: "outline" },
  READY: { label: "Ready", variant: "secondary" },
  QUEUED: { label: "Queued", variant: "secondary" },
  PROCESSING: { label: "Processing", variant: "info" },
  RUNNING: { label: "Running", variant: "info" },
  PAUSED: { label: "Paused", variant: "warning" },
  COMPLETED: { label: "Completed", variant: "success" },
  FAILED: { label: "Failed", variant: "destructive" },
  CANCELLED: { label: "Cancelled", variant: "outline" },
};

export function StatusBadge({ status }: { status: AnyStatus }) {
  const meta = STATUS_META[status] ?? {
    label: status,
    variant: "outline" as const,
  };
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}
