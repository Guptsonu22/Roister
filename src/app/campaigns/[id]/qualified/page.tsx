import { Suspense } from "react";
import { QualifiedLeadsPageClient } from "@/components/campaigns/qualified-leads-page-client";
import { Skeleton } from "@/components/ui/skeleton";

function QualifiedSkeletonFallback() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-14 w-full rounded-xl" />
      <Skeleton className="h-28 w-full rounded-xl" />
      <Skeleton className="h-96 w-full rounded-xl" />
    </div>
  );
}

async function QualifiedLeadsLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <QualifiedLeadsPageClient campaignId={id} />;
}

export default function QualifiedLeadsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<QualifiedSkeletonFallback />}>
      <QualifiedLeadsLoader params={params} />
    </Suspense>
  );
}
