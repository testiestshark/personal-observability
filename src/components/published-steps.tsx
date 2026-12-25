import { PUBLISHED_STEPS_DAYS, type PublishedStepsDay } from "@/lib/public-site/published-steps";
import { formatDayLabel } from "@/lib/weight/units";

/** The public site's steps section. `days` is null when the steps could not be read. */
export function PublishedSteps({ days }: { days: PublishedStepsDay[] | null }) {
  return (
    <section aria-labelledby="published-steps" className="mt-10">
      <h2 id="published-steps" className="font-display text-xl leading-tight">
        Steps
      </h2>
      {days === null ? (
        <p className="mt-2 text-sm text-muted-foreground">Steps can't be shown right now.</p>
      ) : days.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">No steps are published yet.</p>
      ) : (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            The most recent {PUBLISHED_STEPS_DAYS} days with a reading, by London date.
          </p>
          <ul className="mt-3 divide-y divide-border">
            {days.map(({ day, steps }) => (
              <li key={day} className="flex items-baseline justify-between gap-4 py-2.5 text-sm">
                <time dateTime={day} className="text-muted-foreground">
                  {formatDayLabel(day)}
                </time>
                <span className="font-medium tabular-nums">{steps.toLocaleString("en-GB")}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
