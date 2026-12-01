"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { MAX_BATCH_SIZE, MIN_BATCH_SIZE } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";

interface EditCampaignDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaign: {
    id: string;
    name: string;
    segmentDescription: string | null;
    batchSize: number;
  };
  onSaved: () => void;
}

export function EditCampaignDialog({
  open,
  onOpenChange,
  campaign,
  onSaved,
}: EditCampaignDialogProps) {
  const [name, setName] = useState(campaign.name);
  const [segmentDescription, setSegmentDescription] = useState(
    campaign.segmentDescription ?? ""
  );
  const [batchSize, setBatchSize] = useState(String(campaign.batchSize));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName(campaign.name);
      setSegmentDescription(campaign.segmentDescription ?? "");
      setBatchSize(String(campaign.batchSize));
      setError(null);
    }
  }, [open, campaign]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmedName = name.trim();
    const parsedBatch = Number(batchSize);

    if (trimmedName.length < 2) {
      setError("Campaign name must be at least 2 characters.");
      return;
    }
    if (
      !Number.isInteger(parsedBatch) ||
      parsedBatch < MIN_BATCH_SIZE ||
      parsedBatch > MAX_BATCH_SIZE
    ) {
      setError(
        `Batch size must be a whole number between ${MIN_BATCH_SIZE} and ${MAX_BATCH_SIZE}.`
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/campaigns/${campaign.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: trimmedName,
          segmentDescription: segmentDescription.trim() || null,
          batchSize: parsedBatch,
        }),
      });
      toast.success("Campaign updated.");
      onOpenChange(false);
      onSaved();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to update campaign.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit Campaign</DialogTitle>
          <DialogDescription>
            Update campaign metadata, target segment context, or processing batch
            size.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <FieldGroup>
            <Field data-invalid={Boolean(error)}>
              <FieldLabel htmlFor="edit-campaign-name">Campaign Name</FieldLabel>
              <Input
                id="edit-campaign-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Series B SaaS CTOs - Q4"
                maxLength={120}
                disabled={saving}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="edit-segment-description">
                Segment Description
              </FieldLabel>
              <Textarea
                id="edit-segment-description"
                value={segmentDescription}
                onChange={(e) => setSegmentDescription(e.target.value)}
                placeholder="Describe target industries, employee range, geographies, or segment exclusions..."
                rows={4}
                maxLength={2000}
                disabled={saving}
              />
              <FieldDescription>
                Used alongside the ICP PDF during Company-Fit and Title-Fit
                evaluation.
              </FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor="edit-batch-size">Batch Size</FieldLabel>
              <Input
                id="edit-batch-size"
                type="number"
                min={MIN_BATCH_SIZE}
                max={MAX_BATCH_SIZE}
                value={batchSize}
                onChange={(e) => setBatchSize(e.target.value)}
                disabled={saving}
              />
              <FieldDescription>
                Configurable between {MIN_BATCH_SIZE} and {MAX_BATCH_SIZE} leads
                per batch.
              </FieldDescription>
            </Field>

            {error && <FieldError>{error}</FieldError>}
          </FieldGroup>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Spinner data-icon="inline-start" />}
              {saving ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
