import { Link } from "@tanstack/react-router";

import {
  formatActivityTime,
  formatActivityType,
  formatKilometres,
  MIN_SHOWN_DISTANCE_METERS,
} from "@/lib/health/format";
import { formatAveragePace } from "@/lib/health/garmin-activity";
import type { PublishedRunSummary } from "@/lib/public-site/published-runs";
import { formatDayLabel } from "@/lib/weight/units";

/** Distance, time and pace, leaving out what the run does not have. */
export function runSummaryLine(run: PublishedRunSummary): string {
  const parts: string[] = [];
  const distance =
    run.distanceMeters !== null && run.distanceMeters >= MIN_SHOWN_DISTANCE_METERS
      ? run.distanceMeters
      : null;
  if (distance !== null) parts.push(formatKilometres(distance));
  if (run.durationSeconds !== null) parts.push(`${Math.round(run.durationSeconds / 60)} min`);
  if (distance !== null && run.durationSeconds !== null)
    parts.push(formatAveragePace(run.durationSeconds, distance));
  return parts.join(" · ");
}

/** The public run list. `runs` is null when the runs could not be read. */
export function PublishedRuns({ runs }: { runs: PublishedRunSummary[] | null }) {
  if (runs === null)
    return <p className="text-sm text-muted-foreground">Runs can't be shown right now.</p>;
  if (runs.length === 0)
    return <p className="text-sm text-muted-foreground">No runs are published yet.</p>;

  return (
    <ul className="divide-y divide-border">
      {runs.map((run) => (
        <li key={run.id}>
          <Link
            to="/runs/$id"
            params={{ id: run.id }}
            className="block py-3 text-sm transition-colors hover:text-primary"
          >
            <span className="flex items-baseline justify-between gap-4">
              <span className="font-medium">{formatActivityType(run.type)}</span>
              <time dateTime={run.startedAt} className="text-muted-foreground">
                {formatDayLabel(run.localDay)} · {formatActivityTime(run.startedAt)}
              </time>
            </span>
            <span className="mt-1 block tabular-nums text-muted-foreground">
              {runSummaryLine(run)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
