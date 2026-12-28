import { Link } from "@tanstack/react-router";
import { ChevronRight, Footprints } from "lucide-react";

import { formatActivityTime, formatActivityType } from "@/lib/health/format";
import type { PublishedRunSummary } from "@/lib/public-site/published-runs";
import { runSummaryLine } from "@/lib/public-site/summary-lines";
import { formatDayLabel } from "@/lib/weight/units";

/** The public run list. `runs` is null when the runs could not be read. */
export function PublishedRuns({ runs }: { runs: PublishedRunSummary[] | null }) {
  if (runs === null) return <p className="ph-note">Runs can't be shown right now.</p>;
  if (runs.length === 0) return <p className="ph-note">No runs are published yet.</p>;

  return (
    <ul className="pp-list">
      {runs.map((run) => (
        <li key={run.id}>
          <Link to="/runs/$id" params={{ id: run.id }} className="pp-item">
            <span className="ph-badge">
              <Footprints aria-hidden="true" />
            </span>
            <span className="ph-rowtext">
              <time dateTime={run.startedAt} className="pp-when">
                {formatDayLabel(run.localDay)} · {formatActivityTime(run.startedAt)}
              </time>
              <span className="ph-rowtitle">{formatActivityType(run.type)}</span>
              <span className="ph-rowdetail">{runSummaryLine(run)}</span>
            </span>
            <ChevronRight aria-hidden="true" className="ph-chevron" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
