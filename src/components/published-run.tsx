import { GarminActivityMetrics } from "@/components/garmin-activity-metrics";
import { PublicPage } from "@/components/public-page";
import { garminActivityHeader } from "@/lib/health/garmin-activity";
import type { PublishedRunResult } from "@/lib/public-site/published-runs";

const BACK = { to: "/runs", label: "All runs" } as const;

/** The public page for one run. */
export function PublishedRunView({
  result,
}: {
  result: Exclude<PublishedRunResult, { status: "missing" }>;
}) {
  if (result.status === "unavailable")
    return (
      <PublicPage back={BACK} title="Run">
        <p className="ph-note">This run can't be shown right now.</p>
      </PublicPage>
    );

  const header = garminActivityHeader(result.run);
  return (
    <PublicPage
      back={BACK}
      eyebrow={`${header.dateLabel} · ${header.startTime}`}
      title={header.title}
    >
      <GarminActivityMetrics activity={result.run} />
      {!result.lapsLoaded && <p className="ph-note pp-below">Splits can't be shown right now.</p>}
    </PublicPage>
  );
}
