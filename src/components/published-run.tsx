import { PageHeader } from "@/components/app-shell";
import { GarminActivityMetrics } from "@/components/garmin-activity-metrics";
import { garminActivityHeader } from "@/lib/health/garmin-activity";
import type { PublishedRunResult } from "@/lib/public-site/published-runs";

/** The public page for one run, below its back link. */
export function PublishedRunView({
  result,
}: {
  result: Exclude<PublishedRunResult, { status: "missing" }>;
}) {
  if (result.status === "unavailable")
    return <p className="text-sm text-muted-foreground">This run can't be shown right now.</p>;

  const header = garminActivityHeader(result.run);
  return (
    <>
      <PageHeader eyebrow={`${header.dateLabel} · ${header.startTime}`} title={header.title} />
      <GarminActivityMetrics activity={result.run} />
      {!result.lapsLoaded && (
        <p className="mt-6 text-sm text-muted-foreground">Splits can't be shown right now.</p>
      )}
    </>
  );
}
