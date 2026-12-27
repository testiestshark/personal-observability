import { Link } from "@tanstack/react-router";
import { ChevronRight, GitCommitHorizontal } from "lucide-react";
import { Bar, BarChart, XAxis } from "recharts";

import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import type { ChartConfig } from "@/components/ui/chart";
import { Card, Figure, Note, SyncPill } from "@/components/day-cards";
import { formatSyncTime } from "@/lib/health/format";
import { formatStale, isWorkerStale } from "@/lib/sync/freshness";
import type { GithubMaking } from "@/lib/github/github.functions";
import { summariseDay, weekSeries, weekTotal, type AccountDay } from "@/lib/github/making";
import { formatDayLabel } from "@/lib/weight/units";

/** Theme tokens, one per account, so colour is never hard-coded. */
const SERIES_COLOURS = ["var(--chart-1)", "var(--chart-2)"];
const colourFor = (index: number): string =>
  SERIES_COLOURS[index % SERIES_COLOURS.length] ?? "var(--chart-1)";

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function MakingCard({
  making,
  day,
  workerRun,
  now,
  className,
}: {
  making: GithubMaking;
  day: string;
  /** When the GitHub worker's latest Worker run succeeded, or null if it never has. */
  workerRun: string | null;
  now: Date;
  /** Where the card sits in the day's grid. */
  className?: string;
}) {
  const { accounts, contributions, commits } = making;
  const summary = summariseDay(accounts, contributions, day);
  // One sync time for the card: the most recent across accounts (ISO strings sort in time order).
  const lastSyncedAt = accounts.reduce<string | null>(
    (latest, account) =>
      account.lastSyncedAt && (!latest || account.lastSyncedAt > latest)
        ? account.lastSyncedAt
        : latest,
    null,
  );
  // Staleness comes from the Worker run, never from an account's last-synced time:
  // one account failing while the worker still runs is not a Stale source.
  const stale = isWorkerStale(workerRun, now);
  const pillLabel = stale ? formatStale(workerRun, now) : formatSyncTime(lastSyncedAt);

  return (
    <Card
      title="GitHub"
      icon={GitCommitHorizontal}
      className={className ?? ""}
      aside={pillLabel ? <SyncPill label={pillLabel} stale={stale} /> : null}
    >
      {accounts.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-border bg-muted/30 px-4 py-8 text-center text-xs text-muted-foreground">
          No GitHub account connected yet.
        </div>
      ) : (
        <>
          {summary.allNotSynced ? (
            <p className="mt-4 text-sm text-muted-foreground">Not synced for this day yet.</p>
          ) : (
            <>
              <Figure
                value={summary.total.toLocaleString("en-GB")}
                unit={summary.total === 1 ? "contribution" : "contributions"}
              />
              <Note>{breakdown(summary.tally)}</Note>
            </>
          )}

          {summary.total > 0 ? <SplitBar entries={summary.accounts} /> : null}

          <div className="mt-4 grid gap-3">
            {summary.accounts.map((entry, index) => (
              <AccountBlock
                key={entry.account.id}
                entry={entry}
                colour={colourFor(index)}
                day={day}
                hasDetail={commits.some((commit) => commit.accountId === entry.account.id)}
              />
            ))}
          </div>

          <WeekStrip making={making} day={day} />
        </>
      )}
    </Card>
  );
}

function breakdown(tally: ReturnType<typeof summariseDay>["tally"]): string {
  const parts = [
    plural(tally.commit, "commit", "commits"),
    plural(tally.pull_request, "PR", "PRs"),
    plural(tally.issue, "issue", "issues"),
  ];
  if (tally.unsplit > 0) parts.push(`${tally.unsplit} private (unsplit)`);
  return parts.join(" · ");
}

function SplitBar({ entries }: { entries: AccountDay[] }) {
  const total = entries.reduce((sum, entry) => sum + entry.tally.total, 0);
  return (
    <div className="mt-3">
      <div
        role="img"
        aria-label={entries
          .map((entry) => `${entry.account.label}: ${entry.tally.total}`)
          .join(", ")}
        className="flex h-2 overflow-hidden rounded-full bg-muted"
      >
        {entries.map((entry, index) =>
          entry.tally.total > 0 ? (
            <div
              key={entry.account.id}
              style={{
                width: `${(entry.tally.total / total) * 100}%`,
                backgroundColor: colourFor(index),
              }}
            />
          ) : null,
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        {entries.map((entry, index) => (
          <span key={entry.account.id} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: colourFor(index) }}
            />
            {entry.account.label} {entry.tally.total}
          </span>
        ))}
      </div>
    </div>
  );
}

function AccountBlock({
  entry,
  colour,
  day,
  hasDetail,
}: {
  entry: AccountDay;
  colour: string;
  day: string;
  /** True when the account has itemised commits for the day to open. */
  hasDetail: boolean;
}) {
  const { account, tally, state } = entry;

  const content = (
    <>
      <div className="flex items-center gap-2">
        <span
          aria-hidden
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: colour }}
        />
        <h4 className="text-sm font-medium text-foreground">{account.label}</h4>
        {hasDetail ? (
          <ChevronRight className="ml-auto h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        ) : null}
      </div>

      {state === "not-synced" ? (
        <p className="mt-2 text-xs text-muted-foreground">Not synced for this day.</p>
      ) : state === "quiet" ? (
        <p className="mt-2 text-xs text-muted-foreground">Quiet — nothing recorded.</p>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">
          {plural(tally.commit, "commit", "commits")} · {plural(tally.pull_request, "PR", "PRs")} ·{" "}
          {plural(tally.issue, "issue", "issues")}
        </p>
      )}
    </>
  );

  return hasDetail ? (
    <Link
      to="/me/github/$day"
      params={{ day }}
      className="block rounded-2xl border border-border bg-background/40 p-4 transition-colors hover:bg-accent"
    >
      {content}
    </Link>
  ) : (
    <article className="rounded-2xl border border-border bg-background/40 p-4">{content}</article>
  );
}

function WeekStrip({ making, day }: { making: GithubMaking; day: string }) {
  const data = weekSeries(making.accounts, making.contributions, day);
  const config: ChartConfig = Object.fromEntries(
    making.accounts.map((account, index) => [
      account.id,
      { label: account.label, color: colourFor(index) },
    ]),
  );

  return (
    <div className="mt-5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">Last 7 days</p>
        <p className="text-sm font-medium tabular-nums">
          {plural(
            weekTotal(making.accounts, making.contributions, day),
            "contribution",
            "contributions",
          )}
        </p>
      </div>
      <ChartContainer config={config} className="mt-2 aspect-auto h-36 w-full">
        <BarChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
          <XAxis
            dataKey="day"
            tickLine={false}
            axisLine={false}
            tickFormatter={(value: string) => formatDayLabel(value).split(" ")[0] ?? value}
          />
          <ChartTooltip content={<ChartTooltipContent labelFormatter={formatDayLabel} />} />
          <ChartLegend content={<ChartLegendContent />} />
          {making.accounts.map((account) => (
            <Bar
              key={account.id}
              dataKey={account.id}
              stackId="contributions"
              fill={`var(--color-${account.id})`}
            />
          ))}
        </BarChart>
      </ChartContainer>
    </div>
  );
}
