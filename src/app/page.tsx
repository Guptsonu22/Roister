import Link from "next/link";
import { PlusIcon, SettingsIcon } from "lucide-react";
import { DashboardClient } from "@/components/dashboard/dashboard-client";
import { Button } from "@/components/ui/button";

export default function DashboardPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Monitor lead qualification volume, active pipelines, and recent
            campaigns.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" asChild>
            <Link href="/settings">
              <SettingsIcon data-icon="inline-start" />
              System Status
            </Link>
          </Button>
          <Button asChild>
            <Link href="/campaigns/new">
              <PlusIcon data-icon="inline-start" />
              Create Campaign
            </Link>
          </Button>
        </div>
      </div>

      <DashboardClient />
    </div>
  );
}
