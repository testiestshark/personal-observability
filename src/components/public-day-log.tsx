import { Link } from "@tanstack/react-router";
import {
  Activity,
  BookCheck,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Flame,
  Footprints,
  GitCommitHorizontal,
  HeartPulse,
  type LucideIcon,
  Moon,
  Scale,
  Wind,
} from "lucide-react";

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
} from "@/components/day-cards";
import {
  formatActivityTime,
  formatActivityType,
  formatCalories,
  formatSleep,
  goalProgress,
} from "@/lib/health/format";
import { workoutHeader } from "@/lib/health/workout";
import {
  average,
  barShares,
  formatLongDay,
  formatShortDay,
  isEmptyDay,
  pickDay,
  type PublicDay,
  type PublicLog,
  type PublicSource,
} from "@/lib/public-site/public-days";
import { runSummaryLine, workoutSummaryLine } from "@/lib/public-site/summary-lines";
import { searchFor } from "@/lib/days/day-window";
import { cn } from "@/lib/utils";
import { formatWeight } from "@/lib/weight/units";

const UNAVAILABLE = "Can't be shown right now.";

function formatCount(value: number): string {
  return Math.round(value).toLocaleString("en-GB");
}

function formatOneDecimal(value: number): string {
  return value.toLocaleString("en-GB", { maximumFractionDigits: 1 });
}

/**
 * The public home page's log: a strip of days, and everything published for the one
 * selected. `wanted` is the day in the URL; without one, or with one the log does not
 * cover, the newest day is shown.
 */
export function PublicDayLog({ log, wanted }: { log: PublicLog; wanted: string | undefined }) {
  const { days, unavailable } = log;
  const selected = pickDay(days, wanted);
  const newest = days[0];

  if (!selected || !newest) {
    return (
      <p className="mx-auto w-full max-w-5xl px-5 text-muted-foreground">
        {unavailable.length > 0 ? "The log can't be shown right now." : "Nothing is published yet."}
      </p>
    );
  }

  const index = days.indexOf(selected);
  const older = days[index + 1];
  const newer = days[index - 1];
  const context: Context = { days, selected: selected.day, newest: newest.day, unavailable };

  return (
    <>
      <DayStrip
        to="/"
        days={days.map((day) => ({
          day: day.day,
          marked: day.runs.length > 0 || day.workouts.length > 0,
          faint: isEmptyDay(day),
        }))}
        selected={selected.day}
        newest={newest.day}
      />
      <div className="mx-auto w-full max-w-5xl px-5">
        <div className="mt-10">
          <DayHeading
            eyebrow={
              index === 0 ? "Latest" : `${index} ${index === 1 ? "day" : "days"} before the latest`
            }
            day={selected.day}
          >
            <StepLink
              to="/"
              day={older?.day}
              newest={newest.day}
              label="Earlier day"
              icon={ChevronLeft}
            />
            <StepLink
              to="/"
              day={newer?.day}
              newest={newest.day}
              label="Later day"
              icon={ChevronRight}
            />
          </DayHeading>
        </div>
        {isEmptyDay(selected) ? (
          <p className="mt-3 text-muted-foreground">Nothing is published for this day.</p>
        ) : null}
        <FinishedOnDay day={selected} unavailable={unavailable} />

        <div className={cn("mt-8", dayGridClass)}>
          <TrainingCard day={selected} unavailable={unavailable} />
          <StepsCard day={selected} context={context} />
          <ReadingCard
            title="Sleep"
            icon={Moon}
            source="health"
            day={selected}
            pick={(day) => day.health?.totalSleepSeconds ?? null}
            format={formatSleep}
            context={context}
          />
          <ReadingCard
            title="Resting heart rate"
            icon={HeartPulse}
            source="health"
            day={selected}
            pick={(day) => day.health?.restingHeartRateBpm ?? null}
            format={formatCount}
            unit="bpm"
            context={context}
          />
          <ReadingCard
            title="Weight"
            icon={Scale}
            source="health"
            day={selected}
            pick={(day) => day.health?.weightKg ?? null}
            format={(kilograms) => formatWeight(kilograms, "kg").replace(/ kg$/, "")}
            unit="kg"
            context={context}
          />
          <ReadingCard
            title="VO2 max"
            icon={Wind}
            source="health"
            day={selected}
            pick={(day) => day.health?.vo2Max ?? null}
            format={formatOneDecimal}
            context={context}
          />
          <CaloriesCard day={selected} context={context} />
          <GithubCard day={selected} context={context} />
        </div>
      </div>
    </>
  );
}

/** The books finished on the day. Nothing at all when there are none. */
function FinishedOnDay({ day, unavailable }: { day: PublicDay; unavailable: PublicSource[] }) {
  if (unavailable.includes("finishedBooks")) {
    return <Note>Finished books can't be shown right now.</Note>;
  }
  if (day.finishedBooks.length === 0) return null;
  return (
    <ul className="mt-4 space-y-1.5">
      {day.finishedBooks.map((book, index) => (
        <li key={index} className="flex items-start gap-2">
          <BookCheck aria-hidden="true" className="mt-1 size-4 shrink-0 text-primary" />
          <span className="min-w-0">
            Finished{" "}
            <Link to="/reading" className="font-medium underline-offset-4 hover:underline">
              <cite>{book.title}</cite>
            </Link>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** What every card needs to draw its chart and to say that its source failed. */
type Context = {
  days: PublicDay[];
  selected: string;
  newest: string;
  unavailable: PublicSource[];
};

/**
 * One value across every day of the log, oldest on the left, with the selected day
 * marked. Decoration for a sighted reader: each bar goes to its day, which the strip
 * already offers by keyboard, so the bars are kept out of the tab order.
 */
function TrendBars({
  context: { days, selected, newest },
  pick,
  format,
  relative = false,
  caption,
}: {
  context: Context;
  pick: (day: PublicDay) => number | null;
  format: (value: number) => string;
  relative?: boolean;
  /** What the bars show, when it is not the card's headline figure. */
  caption?: string;
}) {
  const oldestFirst = [...days].reverse();
  const values = oldestFirst.map(pick);
  const shares = barShares(values, relative);
  const first = oldestFirst[0];

  return (
    <div aria-hidden="true" className="mt-auto pt-6">
      <div className="flex h-14 items-end gap-px sm:gap-[2px]">
        {oldestFirst.map((day, position) => {
          const value = values[position] ?? null;
          const share = shares[position] ?? null;
          const isSelected = day.day === selected;
          return (
            <Link
              key={day.day}
              to="/"
              search={searchFor(day.day, newest)}
              resetScroll={false}
              tabIndex={-1}
              title={`${formatShortDay(day.day)}: ${value === null ? "nothing recorded" : format(value)}`}
              className="group flex h-full min-w-0 flex-1 items-end"
            >
              <span
                className={cn(
                  "w-full rounded-t-[3px] transition-colors",
                  share === null && "h-[2px]",
                  isSelected
                    ? "bg-primary"
                    : share === null
                      ? "bg-foreground/10"
                      : "bg-foreground/15 group-hover:bg-foreground/35",
                )}
                style={share === null ? undefined : { height: `${Math.max(share * 100, 4)}%` }}
              />
            </Link>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between gap-2 text-[11px] text-muted-foreground">
        <span>{first ? formatShortDay(first.day) : null}</span>
        {caption ? <span>{caption}</span> : null}
        <span>{formatShortDay(newest)}</span>
      </div>
    </div>
  );
}

function StepsCard({ day, context }: { day: PublicDay; context: Context }) {
  const usual = average(context.days.map(({ steps }) => steps));
  return (
    <Card title="Steps" icon={Footprints} className="col-span-2 lg:col-span-5">
      {context.unavailable.includes("steps") ? (
        <Note>{UNAVAILABLE}</Note>
      ) : (
        <>
          <Figure value={day.steps === null ? null : formatCount(day.steps)} unit="steps" />
          {usual === null ? null : <Note>{formatCount(usual)} a day on average</Note>}
          <TrendBars context={context} pick={({ steps }) => steps} format={formatCount} />
        </>
      )}
    </Card>
  );
}

/** A reading taken at most once a day: its value, its usual level, and its last month. */
function ReadingCard({
  title,
  icon,
  source,
  day,
  pick,
  format,
  unit,
  context,
}: {
  title: string;
  icon: LucideIcon;
  source: PublicSource;
  day: PublicDay;
  pick: (day: PublicDay) => number | null;
  format: (value: number) => string;
  unit?: string;
  context: Context;
}) {
  const value = pick(day);
  const usual = average(context.days.map(pick));
  return (
    <Card title={title} icon={icon} className="col-span-1 lg:col-span-3">
      {context.unavailable.includes(source) ? (
        <Note>{UNAVAILABLE}</Note>
      ) : (
        <>
          <Figure value={value === null ? null : format(value)} unit={unit} />
          {usual === null ? null : (
            <Note>{[format(usual), unit, "on average"].filter(Boolean).join(" ")}</Note>
          )}
          <TrendBars context={context} pick={pick} format={format} relative />
        </>
      )}
    </Card>
  );
}

function CaloriesCard({ day, context }: { day: PublicDay; context: Context }) {
  const calories = day.calories;
  const progress = goalProgress(calories?.caloriesEatenKcal, calories?.calorieGoalKcal);
  const macros = [
    { name: "Protein", grams: calories?.proteinEatenG },
    { name: "Carbohydrates", grams: calories?.carbohydratesEatenG },
    { name: "Fat", grams: calories?.fatEatenG },
  ].flatMap(({ name, grams }) => (grams == null ? [] : { name, grams }));

  return (
    <Card title="Calories" icon={Flame} className="col-span-2 lg:col-span-5">
      {context.unavailable.includes("calories") ? (
        <Note>{UNAVAILABLE}</Note>
      ) : (
        <>
          {calories?.untrackedFoodDay ? (
            <p className="mt-3 text-lg font-medium tracking-tight">
              Rhys was being lazy and didn't track his food.
            </p>
          ) : (
            <>
              <Figure
                value={
                  calories?.caloriesEatenKcal == null
                    ? null
                    : formatCount(calories.caloriesEatenKcal)
                }
                unit="kcal eaten"
              />
              {progress === null ? null : (
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${progress * 100}%` }}
                  />
                </div>
              )}
              {macros.length > 0 ? (
                <dl className="mt-4 grid grid-cols-3 gap-4 text-sm">
                  {macros.map(({ name, grams }) => (
                    <div key={name} className="min-w-0">
                      <dt className="text-muted-foreground">{name}</dt>
                      <dd className="mt-0.5 font-medium tabular-nums">{formatCount(grams)} g</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </>
          )}
          {calories ? (
            <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-muted-foreground">Expended</dt>
                <dd className="mt-0.5 font-medium tabular-nums">
                  {formatCalories(calories.caloriesExpendedKcal)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Goal</dt>
                <dd className="mt-0.5 font-medium tabular-nums">
                  {formatCalories(calories.calorieGoalKcal)}
                </dd>
              </div>
            </dl>
          ) : null}
          <TrendBars
            context={context}
            pick={({ calories: each }) => each?.caloriesExpendedKcal ?? null}
            format={(kcal) => `${formatCalories(kcal)} expended`}
            caption="Calories expended"
          />
        </>
      )}
    </Card>
  );
}

function githubTotal(day: PublicDay): number | null {
  return day.github.length === 0 ? null : day.github.reduce((sum, { total }) => sum + total, 0);
}

function GithubCard({ day, context }: { day: PublicDay; context: Context }) {
  const total = githubTotal(day);

  return (
    <Card title="GitHub" icon={GitCommitHorizontal} className="col-span-2 lg:col-span-7">
      {context.unavailable.includes("github") ? (
        <Note>{UNAVAILABLE}</Note>
      ) : (
        <>
          <Figure
            value={total === null ? null : formatCount(total)}
            unit={total === 1 ? "contribution" : "contributions"}
          />
          {day.github.length > 0 ? (
            <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
              {day.github.map(({ name, total: count }) => (
                <div key={name} className="min-w-0">
                  <dt className="text-muted-foreground">{name}</dt>
                  <dd className="mt-0.5 font-medium tabular-nums">{formatCount(count)}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          <TrendBars
            context={context}
            pick={githubTotal}
            format={(count) =>
              `${formatCount(count)} ${count === 1 ? "contribution" : "contributions"}`
            }
          />
        </>
      )}
    </Card>
  );
}

const allLinkClass =
  "rounded-full border border-border px-3.5 py-1.5 text-sm font-medium transition-colors hover:bg-muted";

function RowText({ title, detail }: { title: string; detail: string }) {
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{title}</span>
        <span className="block truncate text-sm tabular-nums text-muted-foreground">{detail}</span>
      </span>
      <ChevronRight
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
      />
    </>
  );
}

/** The day's runs and workouts, each a link to its own page. */
function TrainingCard({ day, unavailable }: { day: PublicDay; unavailable: PublicSource[] }) {
  const noRuns = unavailable.includes("runs");
  const noWorkouts = unavailable.includes("workouts");
  const nothing = day.runs.length === 0 && day.workouts.length === 0;

  return (
    <Card title="Training" icon={Activity} className="col-span-2 lg:col-span-7">
      {nothing && !noRuns && !noWorkouts ? (
        <p className="mt-3 text-lg font-medium tracking-tight text-muted-foreground">
          No run or workout on this day.
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {day.runs.map((run) => (
            <li key={run.id}>
              <Link to="/runs/$id" params={{ id: run.id }} className={rowClass}>
                <span className={rowBadgeClass}>
                  <Footprints aria-hidden="true" className="size-4" />
                </span>
                <RowText
                  title={formatActivityType(run.type)}
                  detail={[formatActivityTime(run.startedAt), runSummaryLine(run)]
                    .filter(Boolean)
                    .join(" · ")}
                />
              </Link>
            </li>
          ))}
          {day.workouts.map((workout) => (
            <li key={workout.id}>
              <Link to="/workouts/$id" params={{ id: workout.id }} className={rowClass}>
                <span className={rowBadgeClass}>
                  <Dumbbell aria-hidden="true" className="size-4" />
                </span>
                <RowText
                  title={workoutHeader(workout).title}
                  detail={[formatActivityTime(workout.startedAt), workoutSummaryLine(workout)]
                    .filter(Boolean)
                    .join(" · ")}
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {noRuns ? <Note>Runs can't be shown right now.</Note> : null}
      {noWorkouts ? <Note>Workouts can't be shown right now.</Note> : null}
      <div className="mt-auto flex flex-wrap gap-2 pt-6">
        <Link to="/runs" className={allLinkClass}>
          All runs
        </Link>
        <Link to="/workouts" className={allLinkClass}>
          All workouts
        </Link>
      </div>
    </Card>
  );
}
