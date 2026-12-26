import { PUBLISHED_GITHUB_DAYS, type PublishedGithubDay } from "@/lib/public-site/published-github";
import { formatDayLabel } from "@/lib/weight/units";

/** The public site's GitHub section. `days` is null when the counts could not be read. */
export function PublishedGithub({ days }: { days: PublishedGithubDay[] | null }) {
  return (
    <section aria-labelledby="published-github" className="mt-10">
      <h2 id="published-github" className="font-display text-xl leading-tight">
        GitHub contributions
      </h2>
      {days === null ? (
        <p className="mt-2 text-sm text-muted-foreground">
          GitHub contributions can't be shown right now.
        </p>
      ) : days.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          No GitHub contributions are published yet.
        </p>
      ) : (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            The most recent {PUBLISHED_GITHUB_DAYS} days. GitHub dates are in UTC and everything
            else here uses London dates, so summer work just after midnight appears a day earlier.
          </p>
          <ul className="mt-3 divide-y divide-border">
            {days.map(({ day, accounts }) => (
              <li key={day} className="py-2.5 text-sm">
                <time dateTime={day} className="text-muted-foreground">
                  {formatDayLabel(day)}
                </time>
                <dl className="mt-1.5 grid gap-y-2">
                  {accounts.map(({ name, total, breakdown, repositories }) => (
                    <div key={name} className="grid grid-cols-[1fr_auto] gap-x-4">
                      <dt>{name}</dt>
                      <dd className="font-medium tabular-nums">{total}</dd>
                      {breakdown.length > 0 ? (
                        <dd className="col-span-2 text-xs text-muted-foreground">
                          {breakdown.join(" · ")}
                        </dd>
                      ) : null}
                      {repositories.length > 0 ? (
                        <dd className="col-span-2 text-xs break-words text-muted-foreground">
                          In {repositories.join(", ")}
                        </dd>
                      ) : null}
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
