import { Link } from "@tanstack/react-router";

import { formatActivityTime, formatActivityType } from "@/lib/health/format";
import type { PublishedRunSummary } from "@/lib/public-site/published-runs";
import { runSummaryLine } from "@/lib/public-site/summary-lines";
import { formatDayLabel } from "@/lib/weight/units";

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
