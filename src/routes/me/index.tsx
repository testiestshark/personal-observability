import { SITE_NAME } from "@/lib/public-site/brand";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import {
  ChevronLeft,
  ChevronRight,
  Clock3,
  Flame,
  Footprints,
  HeartPulse,
  Moon,
  Sparkles,
  Utensils,
} from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import { z } from "zod";

import { PageHeader } from "@/components/app-shell";
import { DayPublishing } from "@/components/day-publishing";
import { MakingCard } from "@/components/making-card";
import { StaleStrip } from "@/components/stale-strip";
import { getGithubMaking } from "@/lib/github/github.functions";
import {
  caloriesEatenNote,
  formatActivitySummary,
  formatActivityTime,
  formatActivityType,
  formatCalories,
  formatHeartRate,
  formatSleep,
  formatSleepWindow,
  formatSyncTime,
  goalProgress,
} from "@/lib/health/format";
import { isActivityLinked } from "@/lib/health/workout";
import {
  type DailyHealth,
  type FitnessActivity,
  getDailyHealth,
  getFitnessActivitiesForDay,
  getWorkerRun,
} from "@/lib/health/health.functions";
import { runWeatherPreview } from "@/lib/health/run-weather";
import { getDayPublished, setDayPublished } from "@/lib/public-site/unpublished-days.functions";
import { formatStale, isWorkerStale, oldestWorkerRun, staleWorkers } from "@/lib/sync/freshness";
import { currentLondonDay, formatDayLabel, shiftDay } from "@/lib/weight/units";

const daySchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-([12]\d|3[01]|0[1-9])$/);

export const Route = createFileRoute("/me/")({
  head: () => ({
    meta: [
      { title: `Today — ${SITE_NAME}` },
      {
        name: "description",
        content:
          "A private daily view of your activity, health, focus and reflections in one calm place.",
      },
      { property: "og:title", content: `Today — ${SITE_NAME}` },
      {
        property: "og:description",
        content: "A private daily view of your activity, health, focus and reflections.",
      },
    ],
  }),
  validateSearch: z.object({
    day: daySchema.optional(),
  }).parse,
  loaderDeps: ({ search: { day } }) => ({ day: day ?? currentLondonDay() }),
  loader: async ({ deps: { day } }) => {
    const [health, activities, making, published, garminRun, githubRun, hevyRun, goodreadsRun] =
      await Promise.all([
        getDailyHealth({ data: { day } }),
        getFitnessActivitiesForDay({ data: { day } }),
        getGithubMaking({ data: { day } }),
        getDayPublished({ data: { day } }),
        getWorkerRun({ data: { source: "garmin" } }),
        getWorkerRun({ data: { source: "github" } }),
        getWorkerRun({ data: { source: "hevy" } }),
        getWorkerRun({ data: { source: "goodreads" } }),
      ]);
    return {
      day,
      health,
      activities,
      making,
      published,
      garminRun,
      githubRun,
      hevyRun,
      goodreadsRun,
    };
  },
  component: Today,
});

function Today() {
  const {
    health,
    activities,
    making,
    published,
    garminRun,
    githubRun,
    hevyRun,
    goodreadsRun,
    day: viewedDay,
  } = Route.useLoaderData();
  const router = useRouter();
  const today = currentLondonDay();
  const isToday = viewedDay === today;
  const now = new Date();
  const garminStale = isWorkerStale(garminRun, now);
  // Until the watch nudge ships, a healthy pill keeps showing the Device sync time.
  const syncLabel = garminStale
    ? formatStale(garminRun, now)
    : formatSyncTime(health?.sourceSyncedAt ?? health?.syncedAt);
  // The card combines two sources, so it is only as fresh as the older one.
  const fitnessRun = oldestWorkerRun([garminRun, hevyRun]);
  const fitnessStale = isWorkerStale(fitnessRun, now);

  /** Returns an error message, or null once the change is stored and the page refreshed. */
  async function handlePublishedChange(day: string, next: boolean): Promise<string | null> {
    const result = await setDayPublished({ data: { day, published: next } });
    if (result.error) return result.error;
    await router.invalidate();
    return null;
  }

  return (
    <>
      <PageHeader
        eyebrow={isToday ? "Today" : formatDayLabel(viewedDay)}
        title="Your day at a glance"
        subtitle="Health and activity from Garmin Connect, refreshed automatically."
      />

      <StaleStrip
        sources={staleWorkers(
          { garmin: garminRun, hevy: hevyRun, github: githubRun, goodreads: goodreadsRun },
          now,
        )}
      />

      <DayNavigator day={viewedDay} isToday={isToday} />

      {/* Keyed by day, so an error or a pending change stays with the day it was for. */}
      <DayPublishing
        key={viewedDay}
        day={viewedDay}
        published={published}
        onChange={handlePublishedChange}
      />

      <div className="grid gap-5">
        <section className="rounded-2xl border border-border bg-card p-4 md:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-[11px] tracking-[0.16em] uppercase text-muted-foreground">
                Garmin + MyFitnessPal
              </p>
              <h2 className="mt-1 font-display text-xl text-foreground">Health</h2>
            </div>
            {syncLabel ? (
              <span
                className={
                  garminStale
                    ? "rounded-full bg-destructive/10 px-2.5 py-1 text-[11px] text-destructive"
                    : "rounded-full bg-muted px-2.5 py-1 text-[11px] text-muted-foreground"
                }
              >
                {syncLabel}
              </span>
            ) : null}
          </div>

          {health ? (
            <HealthTiles health={health} day={viewedDay} today={today} />
          ) : (
            <EmptyState>No Garmin health data has arrived for this day yet.</EmptyState>
          )}
        </section>

        <MakingCard making={making} day={viewedDay} workerRun={githubRun} now={now} />

        <section className="rounded-2xl border border-border bg-card p-4 md:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-[11px] tracking-[0.16em] uppercase text-muted-foreground">
                Hevy + Garmin
              </p>
              <h2 className="mt-1 font-display text-xl text-foreground">Fitness activities</h2>
            </div>
            <span
              className={
                fitnessStale
                  ? "rounded-full bg-destructive/10 px-2.5 py-1 text-[11px] text-destructive"
                  : "rounded-full bg-muted px-2.5 py-1 text-[11px] text-muted-foreground"
              }
            >
              {fitnessStale ? formatStale(fitnessRun, now) : formatSyncTime(fitnessRun)}
            </span>
          </div>

          {activities.length ? (
            <div className="mt-4 grid gap-3">
              {activities.map((activity) => (
                <ActivityCard key={activity.id} activity={activity} />
              ))}
            </div>
          ) : (
            <EmptyState>No activities recorded on this day.</EmptyState>
          )}
        </section>
      </div>
    </>
  );
}

function ActivityCard({ activity }: { activity: FitnessActivity }) {
  const linked = isActivityLinked(activity);
  const weather = runWeatherPreview(activity.weather ?? null);
  const content = (
    <>
      <div className="flex items-start justify-between gap-4">
        <h3 className="min-w-0 truncate text-sm font-medium text-foreground">
          {activity.name ?? formatActivityType(activity.type)}
        </h3>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[11px] text-muted-foreground">
            <Clock3 className="h-3 w-3" />
            {formatActivityTime(activity.startedAt)}
          </span>
          {linked ? <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden /> : null}
        </div>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{formatActivitySummary(activity)}</p>
      {weather ? <p className="mt-0.5 text-xs text-muted-foreground">{weather}</p> : null}
    </>
  );

  return linked ? (
    <Link
      to="/me/activities/$id"
      params={{ id: activity.id }}
      className="block rounded-xl border border-border bg-background/40 p-4 transition-colors hover:bg-accent"
    >
      {content}
    </Link>
  ) : (
    <article className="rounded-xl border border-border bg-background/40 p-4">{content}</article>
  );
}

/** Two tiles a row, three rows: calories in and out, then movement, then recovery. */
function HealthTiles({ health, day, today }: { health: DailyHealth; day: string; today: string }) {
  const eaten = health.consumedCaloriesKcal;
  const progress = goalProgress(eaten, health.calorieGoalKcal);

  return (
    <div className="mt-4 grid grid-cols-2 gap-3">
      <MetricCard
        label="Calories eaten"
        value={formatCalories(eaten)}
        note={caloriesEatenNote(eaten, health.calorieGoalKcal, day, today)}
        icon={Utensils}
      >
        {progress !== null ? (
          <div
            role="progressbar"
            aria-label="Calories eaten against goal"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            className="mt-2 h-1 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
        ) : null}
      </MetricCard>
      <MetricCard
        label="Calories expended"
        value={formatCalories(health.totalCaloriesKcal)}
        note="Garmin estimate"
        icon={Sparkles}
      />
      <MetricCard
        label="Active calories"
        value={formatCalories(health.activeCaloriesKcal)}
        note="Movement energy"
        icon={Flame}
      />
      <MetricCard
        label="Steps"
        value={health.steps?.toLocaleString("en-GB") ?? "—"}
        note={day === today ? "Today" : formatDayLabel(day)}
        icon={Footprints}
      />
      <MetricCard
        label="Total sleep"
        value={formatSleep(health.totalSleepSeconds)}
        note={formatSleepWindow(health.sleepStartAt, health.sleepEndAt)}
        icon={Moon}
      />
      <MetricCard
        label="Resting heart rate"
        value={formatHeartRate(health.restingHeartRateBpm)}
        note="Daily resting value"
        icon={HeartPulse}
      />
    </div>
  );
}

function DayNavigator({ day, isToday }: { day: string; isToday: boolean }) {
  const previousDay = shiftDay(day, -1);
  const nextDay = shiftDay(day, 1);

  return (
    <div className="mb-5 flex items-center justify-between rounded-xl border border-border bg-card p-2">
      <Link
        to="/me"
        search={{ day: previousDay }}
        aria-label="Previous day"
        className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
      >
        <ChevronLeft className="h-5 w-5" />
      </Link>
      <span className="text-sm font-medium text-foreground">
        {isToday ? "Today" : formatDayLabel(day)}
      </span>
      {isToday ? (
        <span
          aria-label="Next day"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground opacity-40"
        >
          <ChevronRight className="h-5 w-5" />
        </span>
      ) : (
        <Link
          to="/me"
          search={{ day: nextDay }}
          aria-label="Next day"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <ChevronRight className="h-5 w-5" />
        </Link>
      )}
    </div>
  );
}

function MetricCard({
  label,
  value,
  note,
  icon: Icon,
  children,
}: {
  label: string;
  value: string;
  note?: string | undefined;
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  children?: ReactNode;
}) {
  return (
    <article className="min-w-0 rounded-xl border border-border bg-background/40 p-3.5">
      <div className="flex items-center gap-2 text-muted-foreground">
        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
        <span className="truncate text-[11px]">{label}</span>
      </div>
      <p className="mt-3 truncate font-display text-xl text-foreground md:text-2xl">{value}</p>
      {children}
      {note ? <p className="mt-1 truncate text-[10px] text-muted-foreground">{note}</p> : null}
    </article>
  );
}

function EmptyState({ children }: { children: string }) {
  return (
    <div className="mt-4 rounded-xl border border-dashed border-border bg-muted/30 px-4 py-8 text-center text-xs text-muted-foreground">
      {children}
    </div>
  );
}
