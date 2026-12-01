import Link from "next/link";
import { ArrowLeftIcon, FileSpreadsheetIcon, FileTextIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function NewCampaignPlaceholderPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              Create Campaign
            </h1>
            <Badge variant="outline">Phase 3 Module</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Upload a leads CSV and Ideal Customer Profile (ICP) PDF to start a
            qualification pipeline.
          </p>
        </div>

        <Button variant="outline" asChild>
          <Link href="/">
            <ArrowLeftIcon data-icon="inline-start" />
            Back to Campaigns
          </Link>
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileSpreadsheetIcon className="size-4 text-muted-foreground" />
              <span>Leads CSV Stream</span>
            </CardTitle>
            <CardDescription>
              Streaming chunked CSV upload and bulk PostgreSQL ingestion will be
              wired here in Phase 3.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Supports thousands of rows with constant browser memory and
              per-row parse error tracking.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileTextIcon className="size-4 text-muted-foreground" />
              <span>ICP PDF Extraction</span>
            </CardTitle>
            <CardDescription>
              PDF text extraction and automated Company-Fit / Title-Fit prompt
              generation arrive in Phases 3–4.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Extracted ICP criteria populate editable AI classification prompts.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
