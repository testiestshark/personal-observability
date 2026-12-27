import { SITE_NAME } from "@/lib/public-site/brand";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Flame,
  Footprints,
  HeartPulse,
  type LucideIcon,
  Moon,
  Sparkles,
  Utensils,
} from "lucide-react";
import { z } from "zod";

import {
  Card,
  dayGridClass,
  DayHeading,
  DayStrip,
  Figure,
  Note,
  rowBadgeClass,
  rowClass,
  StepLink,
  SyncPill,
} from "@/components/day-cards";
import { DayPublishing } from "@/components/day-publishing";
import { MakingCard } from "@/components/making-card";
import { StaleStrip } from "@/components/stale-strip";
import { dayWindow } from "@/lib/days/day-window";
import { relativeDayLabel } from "@/lib/days/relative-day";
import { getGithubMaking } from "@/lib/github/github.functions";
import {
  caloriesEatenNote,
  formatActivitySummary,
  formatActivityTime,
  formatActivityType,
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
import { cn } from "@/lib/utils";
import { currentLondonDay, shiftDay } from "@/lib/weight/units";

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
  const fitnessLabel = fitnessStale ? formatStale(fitnessRun, now) : formatSyncTime(fitnessRun);

  /** Returns an error message, or null once the change is stored and the page refreshed. */
  async function handlePublishedChange(day: string, next: boolean): Promise<string | null> {
    const result = await setDayPublished({ data: { day, published: next } });
    if (result.error) return result.error;
    await router.invalidate();
    return null;
  }

  return (
    <>
      <h1 className="sr-only">Your day</h1>
      {/* The private record marks no day: the strip only chooses one. */}
      <DayStrip
        to="/me"
        days={dayWindow(viewedDay, today).map((day) => ({ day, marked: false, faint: false }))}
        selected={viewedDay}
        newest={today}
      />

      <div className="mx-auto w-full max-w-5xl px-5">
        <div className="mt-10 mb-6">
          <DayHeading eyebrow={relativeDayLabel(viewedDay, today)} day={viewedDay}>
            <StepLink
              to="/me"
              day={shiftDay(viewedDay, -1)}
              newest={today}
              label="Earlier day"
              icon={ChevronLeft}
            />
            <StepLink
              to="/me"
              day={isToday ? undefined : shiftDay(viewedDay, 1)}
              newest={today}
              label="Later day"
              icon={ChevronRight}
            />
          </DayHeading>
        </div>

        <StaleStrip
          sources={staleWorkers(
            { garmin: garminRun, hevy: hevyRun, github: githubRun, goodreads: goodreadsRun },
            now,
          )}
        />

        {/* Keyed by day, so an error or a pending change stays with the day it was for. */}
        <DayPublishing
          key={viewedDay}
          day={viewedDay}
          published={published}
          onChange={handlePublishedChange}
        />

        <div className={dayGridClass}>
          <Card
            title="Training"
            icon={Activity}
            className="col-span-2 lg:col-span-7"
            aside={fitnessLabel ? <SyncPill label={fitnessLabel} stale={fitnessStale} /> : null}
          >
            {activities.length ? (
              <ul className="mt-2 divide-y divide-border">
                {activities.map((activity) => (
                  <li key={activity.id}>
                    <ActivityRow activity={activity} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-lg font-medium tracking-tight text-muted-foreground">
                No activities recorded on this day.
              </p>
            )}
          </Card>

          <Card
            title="Steps"
            icon={Footprints}
            className="col-span-2 lg:col-span-5"
            aside={syncLabel ? <SyncPill label={syncLabel} stale={garminStale} /> : null}
          >
            <Figure value={health?.steps?.toLocaleString("en-GB") ?? null} unit="steps" />
            {health ? null : <Note>No Garmin health data has arrived for this day yet.</Note>}
          </Card>

          <ReadingCard
            title="Sleep"
            icon={Moon}
            value={known(health?.totalSleepSeconds, formatSleep)}
            note={health ? formatSleepWindow(health.sleepStartAt, health.sleepEndAt) : undefined}
          />
          <ReadingCard
            title="Resting heart rate"
            icon={HeartPulse}
            value={known(health?.restingHeartRateBpm, String)}
            unit="bpm"
          />
          <ReadingCard
            title="Calories expended"
            icon={Sparkles}
            value={known(health?.totalCaloriesKcal, formatCount)}
            unit="kcal"
            note="Garmin estimate"
          />
          <ReadingCard
            title="Active calories"
            icon={Flame}
            value={known(health?.activeCaloriesKcal, formatCount)}
            unit="kcal"
            note="Movement energy"
          />

          <CaloriesEatenCard health={health} day={viewedDay} today={today} />
          <MakingCard
            making={making}
            day={viewedDay}
            workerRun={githubRun}
            now={now}
            className="col-span-2 lg:col-span-7"
          />
        </div>
      </div>
    </>
  );
}

function formatCount(value: number): string {
  return value.toLocaleString("en-GB");
}

/** A value formatted for a card's figure, or null when the day does not have it. */
function known(value: number | null | undefined, format: (value: number) => string): string | null {
  return value === null || value === undefined ? null : format(value);
}

function activityIcon(activity: FitnessActivity): LucideIcon {
  if (activity.source === "hevy") return Dumbbell;
  return activity.type.includes("running") ? Footprints : Activity;
}

/** One activity of the day. It links to its own page when there is one. */
function ActivityRow({ activity }: { activity: FitnessActivity }) {
  const linked = isActivityLinked(activity);
  const weather = runWeatherPreview(activity.weather ?? null);
  const Icon = activityIcon(activity);
  const content = (
    <>
      <span className={rowBadgeClass}>
        <Icon aria-hidden="true" className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">
          {activity.name ?? formatActivityType(activity.type)}
        </span>
        <span className="block truncate text-sm tabular-nums text-muted-foreground">
          {formatActivityTime(activity.startedAt)} · {formatActivitySummary(activity)}
        </span>
        {weather ? (
          <span className="block truncate text-sm text-muted-foreground">{weather}</span>
        ) : null}
      </span>
      {linked ? (
        <ChevronRight
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
        />
      ) : null}
    </>
  );

  return linked ? (
    <Link to="/me/activities/$id" params={{ id: activity.id }} className={rowClass}>
      {content}
    </Link>
  ) : (
    <div className={rowClass}>{content}</div>
  );
}

/** A reading taken at most once a day, in a small card. */
function ReadingCard({
  title,
  icon,
  value,
  unit,
  note,
}: {
  title: string;
  icon: LucideIcon;
  value: string | null;
  unit?: string;
  note?: string | undefined;
}) {
  return (
    <Card title={title} icon={icon} className="col-span-1 lg:col-span-3">
      <Figure value={value} unit={unit} />
      {note ? <Note>{note}</Note> : null}
    </Card>
  );
}

function CaloriesEatenCard({
  health,
  day,
  today,
}: {
  health: DailyHealth | null;
  day: string;
  today: string;
}) {
  const eaten = health?.consumedCaloriesKcal;
  const progress = goalProgress(eaten, health?.calorieGoalKcal);
  const note = health ? caloriesEatenNote(eaten, health.calorieGoalKcal, day, today) : undefined;

  return (
    // Not stretched to the height of the GitHub card beside it.
    <Card title="Calories eaten" icon={Utensils} className="col-span-2 lg:col-span-5 lg:self-start">
      <Figure value={known(eaten, formatCount)} unit="kcal" />
      {progress !== null ? (
        <div
          role="progressbar"
          aria-label="Calories eaten against goal"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full rounded-full bg-primary" style={{ width: `${progress * 100}%` }} />
        </div>
      ) : null}
      {note ? <Note>{note}</Note> : null}
    </Card>
  );
}
