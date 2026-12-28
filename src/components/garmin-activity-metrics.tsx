import { StatGrid } from "@/components/stat-grid";
import {
  garminActivityHeader,
  garminActivitySections,
  type GarminSection,
  garminSplits,
  type SplitRow,
} from "@/lib/health/garmin-activity";
import type { GarminActivityDetail } from "@/lib/health/health.functions";
import { runWeatherTiles } from "@/lib/health/run-weather";

/**
 * A Garmin activity's weather, headline values, splits and secondary metrics: everything
 * on its page below the header. Shared by the private page and the public run page.
 */
export function GarminActivityMetrics({ activity }: { activity: GarminActivityDetail }) {
  const { tiles } = garminActivityHeader(activity);
  const splits = garminSplits(activity);
  const sections = garminActivitySections(activity);
  const weatherTiles = runWeatherTiles(activity.weather);

  return (
    <>
      {weatherTiles.length > 0 && <StatGrid label="Weather" tiles={weatherTiles} />}

      <div className={weatherTiles.length > 0 ? "mt-3" : undefined}>
        <StatGrid label="Activity totals" tiles={tiles} />
      </div>

      {splits.length > 0 && <SplitsSection rows={splits} />}

      {sections.map((section) => (
        <MetricSection key={section.title} section={section} />
      ))}
    </>
  );
}

/**
 * Splits as a table with a pace bar per row, so a fade or a fast finish shows
 * as the bars shorten or lengthen. The bar is decoration: the pace is also
 * written out, so nothing depends on seeing it.
 */
function SplitsSection({ rows }: { rows: SplitRow[] }) {
  return (
    <section aria-labelledby="section-splits" className="mt-6">
      <h2 id="section-splits" className="mb-3 font-display text-lg text-foreground">
        Splits
      </h2>
      <div data-surface="" className="rounded-2xl border border-border bg-card px-4 py-1 md:px-5">
        <table className="w-full table-fixed text-sm tabular-nums">
          <thead>
            <tr className="text-left text-[11px] font-normal text-muted-foreground">
              <th scope="col" className="w-10 py-2 font-normal">
                Lap
              </th>
              <th scope="col" className="w-14 py-2 font-normal">
                Time
              </th>
              <th scope="col" className="py-2 font-normal">
                Pace /km
              </th>
              <th scope="col" className="w-10 py-2 text-right font-normal">
                HR
              </th>
              <th scope="col" className="w-16 py-2 text-right font-normal">
                Elev
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr key={row.lapNumber}>
                <th scope="row" className="py-2.5 text-left align-top font-medium text-foreground">
                  {row.lapNumber}
                  {row.distanceNote && (
                    <span className="block text-[11px] font-normal text-muted-foreground">
                      {row.distanceNote}
                    </span>
                  )}
                </th>
                <td className="py-2.5 align-top text-foreground">{row.time}</td>
                <td className="py-2.5 align-top">
                  <div className="flex items-center gap-2">
                    <span className="w-9 shrink-0 font-medium text-foreground">{row.pace}</span>
                    <div aria-hidden className="h-2 min-w-0 flex-1">
                      {row.barShare !== null && (
                        <div
                          className="h-full rounded-full bg-primary/70"
                          style={{ width: `${Math.round(row.barShare * 100)}%` }}
                        />
                      )}
                    </div>
                  </div>
                </td>
                <td className="py-2.5 text-right align-top text-foreground">{row.heartRate}</td>
                <td className="py-2.5 text-right align-top text-muted-foreground">
                  {row.elevation}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function MetricSection({ section }: { section: GarminSection }) {
  const headingId = `section-${section.title.toLowerCase().replaceAll(" ", "-")}`;
  return (
    <section aria-labelledby={headingId} className="mt-6">
      <h2 id={headingId} className="mb-3 font-display text-lg text-foreground">
        {section.title}
      </h2>
      <dl
        data-surface=""
        className="divide-y divide-border rounded-2xl border border-border bg-card px-4 md:px-5"
      >
        {section.rows.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-4 py-3">
            <dt className="text-sm text-muted-foreground">{row.label}</dt>
            <dd className="min-w-0 truncate text-sm font-medium tabular-nums text-foreground">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
