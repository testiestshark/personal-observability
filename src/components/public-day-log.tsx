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
import { type ReactNode, useEffect, useId, useRef } from "react";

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
  dayParts,
  formatLongDay,
  formatShortDay,
  isEmptyDay,
  pickDay,
  type PublicDay,
  type PublicLog,
  type PublicSource,
} from "@/lib/public-site/public-days";
import { runSummaryLine, workoutSummaryLine } from "@/lib/public-site/summary-lines";
import { cn } from "@/lib/utils";
import { formatWeight } from "@/lib/weight/units";

const UNAVAILABLE = "Can't be shown right now.";

/** The URL of a day. The newest day is the page with no day in its address. */
function searchFor(day: string, newest: string): { day: string | undefined } {
  return { day: day === newest ? undefined : day };
}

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
      <DayStrip days={days} selected={selected.day} newest={newest.day} />
      <div className="mx-auto w-full max-w-5xl px-5">
        <div className="mt-10 flex items-end justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-primary">
              {index === 0
                ? "Latest"
                : `${index} ${index === 1 ? "day" : "days"} before the latest`}
            </p>
            <h2 className="mt-1 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
              <time dateTime={selected.day}>{formatLongDay(selected.day)}</time>
            </h2>
          </div>
          <div className="flex shrink-0 gap-2">
            <StepLink day={older?.day} newest={newest.day} label="Earlier day" icon={ChevronLeft} />
            <StepLink day={newer?.day} newest={newest.day} label="Later day" icon={ChevronRight} />
          </div>
        </div>
        {isEmptyDay(selected) ? (
          <p className="mt-3 text-muted-foreground">Nothing is published for this day.</p>
        ) : null}
        <FinishedOnDay day={selected} unavailable={unavailable} />

        <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-12">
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

/** The days as a row of buttons, newest at the right-hand end. */
function DayStrip({
  days,
  selected,
  newest,
}: {
  days: PublicDay[];
  selected: string;
  newest: string;
}) {
  const list = useRef<HTMLOListElement>(null);
  const current = useRef<HTMLAnchorElement>(null);

  // Keep the selected day in view, moving only the strip and never the page.
  useEffect(() => {
    const strip = list.current;
    const button = current.current;
    if (!strip || !button) return;
    const stripBox = strip.getBoundingClientRect();
    const buttonBox = button.getBoundingClientRect();
    strip.scrollBy({
      left: buttonBox.left + buttonBox.width / 2 - (stripBox.left + stripBox.width / 2),
    });
  }, [selected]);

  return (
    <nav
      aria-label="Days"
      className="sticky top-0 z-10 border-y border-border bg-background/80 backdrop-blur-xl"
    >
      {/* Reversed, so the list starts scrolled to the newest day and reads left to right. */}
      <ol
        ref={list}
        className="hide-scrollbar mx-auto flex w-full max-w-5xl flex-row-reverse gap-1 overflow-x-auto px-5 py-3"
      >
        {days.map((day) => {
          const isSelected = day.day === selected;
          const trained = day.runs.length > 0 || day.workouts.length > 0;
          const { weekday, dayOfMonth } = dayParts(day.day);
          return (
            <li key={day.day} className="shrink-0">
              <Link
                ref={isSelected ? current : undefined}
                to="/"
                search={searchFor(day.day, newest)}
                resetScroll={false}
                aria-current={isSelected ? "date" : undefined}
                aria-label={`${formatLongDay(day.day)}${trained ? ", trained" : ""}`}
                className={cn(
                  "flex w-11 flex-col items-center rounded-2xl py-2 transition-colors",
                  isSelected
                    ? "bg-foreground text-background"
                    : isEmptyDay(day)
                      ? "text-muted-foreground/60 hover:bg-muted"
                      : "text-foreground hover:bg-muted",
                )}
              >
                <span className="text-[11px] font-medium opacity-70">{weekday}</span>
                <span className="mt-0.5 text-base font-semibold tabular-nums">{dayOfMonth}</span>
                <span
                  className={cn(
                    "mt-1 size-1 rounded-full",
                    !trained ? "bg-transparent" : isSelected ? "bg-background" : "bg-primary",
                  )}
                />
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** A round button to the day before or after. At either end of the log it is inert. */
function StepLink({
  day,
  newest,
  label,
  icon: Icon,
}: {
  day: string | undefined;
  newest: string;
  label: string;
  icon: LucideIcon;
}) {
  const shape =
    "flex size-10 items-center justify-center rounded-full border border-border bg-card transition-colors";
  if (!day) {
    return (
      <span aria-hidden="true" className={cn(shape, "text-muted-foreground/40")}>
        <Icon className="size-4" />
      </span>
    );
  }
  return (
    <Link
      to="/"
      search={searchFor(day, newest)}
      resetScroll={false}
      aria-label={label}
      className={cn(shape, "hover:bg-muted")}
    >
      <Icon aria-hidden="true" className="size-4" />
    </Link>
  );
}

function Card({
  title,
  icon: Icon,
  className,
  children,
}: {
  title: string;
  icon: LucideIcon;
  className: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={cn(
        "flex min-w-0 flex-col rounded-3xl border border-border bg-card p-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] sm:p-6",
        className,
      )}
    >
      <h3 id={id} className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        {title}
      </h3>
      {children}
    </section>
  );
}

/** A card's headline number. Without a value it is a dash, which is not a 0. */
function Figure({ value, unit }: { value: string | null; unit?: string | undefined }) {
  return (
    <p className="mt-3 text-3xl font-semibold tracking-[-0.03em] tabular-nums sm:text-4xl">
      {value === null ? (
        <span className="text-muted-foreground/50">—</span>
      ) : (
        <>
          {value}
          {unit ? (
            <>
              {" "}
              <span className="text-base font-medium tracking-normal text-muted-foreground">
                {unit}
              </span>
            </>
          ) : null}
        </>
      )}
    </p>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="mt-1 text-sm text-muted-foreground">{children}</p>;
}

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

const rowClass = "group flex items-center gap-4 py-3";
const badgeClass =
  "flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground";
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
                <span className={badgeClass}>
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
                <span className={badgeClass}>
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
