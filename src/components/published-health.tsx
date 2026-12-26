import { formatHeartRate, formatSleep } from "@/lib/health/format";
import { PUBLISHED_HEALTH_DAYS, type PublishedHealthDay } from "@/lib/public-site/published-health";
import { formatDayLabel, formatWeight } from "@/lib/weight/units";

/** The readings a day has, named and formatted. One it lacks is left out. */
function readingsOf(day: PublishedHealthDay): { name: string; value: string }[] {
  const readings: { name: string; value: string }[] = [];
  if (day.weightKg !== null)
    readings.push({ name: "Weight", value: formatWeight(day.weightKg, "kg") });
  if (day.totalSleepSeconds !== null)
    readings.push({ name: "Sleep", value: formatSleep(day.totalSleepSeconds) });
  if (day.restingHeartRateBpm !== null)
    readings.push({ name: "Resting heart rate", value: formatHeartRate(day.restingHeartRateBpm) });
  if (day.vo2Max !== null)
    readings.push({
      name: "VO2 max",
      value: day.vo2Max.toLocaleString("en-GB", { maximumFractionDigits: 1 }),
    });
  return readings;
}

/** The public site's health section. `days` is null when the readings could not be read. */
export function PublishedHealth({ days }: { days: PublishedHealthDay[] | null }) {
  return (
    <section aria-labelledby="published-health" className="mt-10">
      <h2 id="published-health" className="font-display text-xl leading-tight">
        Weight and health
      </h2>
      {days === null ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Health readings can't be shown right now.
        </p>
      ) : days.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">No health readings are published yet.</p>
      ) : (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            The most recent {PUBLISHED_HEALTH_DAYS} days with a reading.
          </p>
          <ul className="mt-3 divide-y divide-border">
            {days.map((day) => (
              <li key={day.day} className="py-2.5 text-sm">
                <time dateTime={day.day} className="text-muted-foreground">
                  {formatDayLabel(day.day)}
                </time>
                <dl className="mt-1.5 grid grid-cols-2 gap-x-6 gap-y-1.5">
                  {readingsOf(day).map(({ name, value }) => (
                    <div key={name}>
                      <dt className="text-xs text-muted-foreground">{name}</dt>
                      <dd className="font-medium tabular-nums">{value}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
