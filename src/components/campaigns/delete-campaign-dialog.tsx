"use client";

import { useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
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
import { Spinner } from "@/components/ui/spinner";

interface DeleteCampaignDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaign: {
    id: string;
    name: string;
  } | null;
  onDeleted: () => void;
}

export function DeleteCampaignDialog({
  open,
  onOpenChange,
  campaign,
  onDeleted,
}: DeleteCampaignDialogProps) {
  const [deleting, setDeleting] = useState(false);

  async function handleConfirmDelete() {
    if (!campaign) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/campaigns/${campaign.id}`, {
        method: "DELETE",
      });
      toast.success(`Campaign "${campaign.name}" deleted.`);
      onOpenChange(false);
      onDeleted();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to delete campaign.";
      toast.error(message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete campaign?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently deletes{" "}
            <span className="font-medium text-foreground">
              {campaign?.name ?? "this campaign"}
            </span>{" "}
            along with all associated leads, qualification results, prompts, and
            processing logs. This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={(e) => {
              e.preventDefault();
              void handleConfirmDelete();
            }}
            disabled={deleting}
          >
            {deleting && <Spinner data-icon="inline-start" />}
            {deleting ? "Deleting..." : "Delete Campaign"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
