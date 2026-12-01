import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { CampaignsListClient } from "@/components/campaigns/campaigns-list-client";
import { Button } from "@/components/ui/button";

export default function CampaignsPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Campaigns</h1>
          <p className="text-sm text-muted-foreground">
            Create, search, and manage outbound lead qualification campaigns.
          </p>
        </div>

        <Button asChild>
          <Link href="/campaigns/new">
            <PlusIcon data-icon="inline-start" />
            Create Campaign
          </Link>
        </Button>
      </div>

      <CampaignsListClient />
    </div>
  );
}
