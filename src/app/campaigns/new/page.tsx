import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { CreateCampaignForm } from "@/components/campaigns/create-campaign-form";
import { Button } from "@/components/ui/button";

export default function NewCampaignPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            Create Campaign
          </h1>
          <p className="text-sm text-muted-foreground">
            Define your target segment and attach your leads CSV and ICP PDF.
          </p>
        </div>

        <Button variant="outline" asChild>
          <Link href="/campaigns">
            <ArrowLeftIcon data-icon="inline-start" />
            Back to Campaigns
          </Link>
        </Button>
      </div>

      <CreateCampaignForm />
    </div>
  );
}
