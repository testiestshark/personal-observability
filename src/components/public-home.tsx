import { Link } from "@tanstack/react-router";
import {
  Activity,
  ArrowUpRight,
  BookCheck,
  BookOpen,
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
import { type PointerEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";

import { BookCover } from "@/components/book-cover";
import { ThemeSwitch } from "@/components/theme-switch";
import { searchFor } from "@/lib/days/day-window";
import {
  formatActivityTime,
  formatActivityType,
  formatCalories,
  formatSleep,
  goalProgress,
} from "@/lib/health/format";
import { workoutHeader } from "@/lib/health/workout";
import { SITE_NAME } from "@/lib/public-site/brand";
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
import type { CurrentBook } from "@/lib/public-site/published-reading";
import { runSummaryLine, workoutSummaryLine } from "@/lib/public-site/summary-lines";
import { formatWeight } from "@/lib/weight/units";

const UNAVAILABLE = "Can't be shown right now.";

function formatCount(value: number): string {
  return Math.round(value).toLocaleString("en-GB");
}

function formatOneDecimal(value: number): string {
  return value.toLocaleString("en-GB", { maximumFractionDigits: 1 });
}

/** What every card needs to draw its chart and to say that its source failed. */
type Context = {
  days: PublicDay[];
  selected: string;
  newest: string;
  unavailable: PublicSource[];
};

/** A count for a section link, split so the number can stand on its own. */
type Stat = { count: number; rest: string } | null;

function trainingStat(log: PublicLog, source: "runs" | "workouts"): Stat {
  if (log.days.length === 0 || log.unavailable.includes(source)) return null;
  const count = log.days.reduce((sum, day) => sum + day[source].length, 0);
  return { count, rest: `in ${log.days.length} days` };
}

/** Lets a backdrop follow the mouse: where the pointer is, measured from the element. */
function trackPointer(event: PointerEvent<HTMLDivElement>) {
  if (event.pointerType !== "mouse") return;
  const box = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty("--mx", `${event.clientX - box.left}px`);
  event.currentTarget.style.setProperty("--my", `${event.clientY - box.top}px`);
}

/**
 * The public home page. Anyone can open it, so it is given only what the published views
 * hold. Its look is in public-home.css, which the route loads.
 */
export function PublicHome({
  log,
  reading,
  wanted,
}: {
  log: PublicLog;
  reading: CurrentBook[] | null;
  wanted: string | undefined;
}) {
  return (
    <main className="ph">
      <div className="ph-head" onPointerMove={trackPointer}>
        <div aria-hidden="true" className="ph-backdrop" />
        <header className="ph-top ph-wrap">
          <h1 className="ph-name">{SITE_NAME}</h1>
          <div className="ph-tools">
            <nav aria-label="Sections" className="ph-nav">
              <SectionLink
                to="/runs"
                name="Runs"
                icon={Footprints}
                stat={trainingStat(log, "runs")}
              />
              <SectionLink
                to="/workouts"
                name="Workouts"
                icon={Dumbbell}
                stat={trainingStat(log, "workouts")}
              />
              <SectionLink
                to="/reading"
                name="Reading"
                icon={BookOpen}
                stat={reading?.length ? { count: reading.length, rest: "on the go" } : null}
              />
            </nav>
            <ThemeSwitch />
          </div>
        </header>
      </div>
      <CurrentlyReading books={reading} />
      <DayLog log={log} wanted={wanted} />
    </main>
  );
}

/** A link to one of the site's sections, with a count where there is one. */
function SectionLink({
  to,
  name,
  icon: Icon,
  stat,
}: {
  to: "/runs" | "/workouts" | "/reading";
  name: string;
  icon: LucideIcon;
  stat: Stat;
}) {
  return (
    <Link to="/">
      <span className="ph-navicon">
        <Icon aria-hidden="true" />
      </span>
      <span className="ph-navtext">
        <span className="ph-navname">{name}</span>
        {stat ? (
          <span className="ph-navstat">
            {" "}
            <span className="ph-navcount">{stat.count}</span>
            <span className="ph-navrest"> {stat.rest}</span>
          </span>
        ) : null}
      </span>
      <ArrowUpRight aria-hidden="true" className="ph-navarrow" />
    </Link>
  );
}

/**
 * The books being read now. Nothing at all when there are none; null means they could not
 * be read, which is said instead.
 */
export function CurrentlyReading({ books }: { books: CurrentBook[] | null }) {
  if (books?.length === 0) return null;
  return (
    <section aria-labelledby="currently-reading" className="ph-reading ph-wrap">
      <h2 id="currently-reading" className="ph-label">
        Currently reading
      </h2>
      {books === null ? (
        <p className="ph-note">{UNAVAILABLE}</p>
      ) : (
        <ul>
          {books.map((book, index) => (
            <li key={index}>
              <BookCover
                key={book.coverUrl}
                title={book.title}
                coverUrl={book.coverUrl}
                className="ph-cover"
              />
              <div>
                <p className="ph-book">{book.title}</p>
                <p className="ph-author">{book.author}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DayLog({ log, wanted }: { log: PublicLog; wanted: string | undefined }) {
  const { days, unavailable } = log;
  const selected = pickDay(days, wanted);
  const newest = days[0];

  if (!selected || !newest) {
    return (
      <p className="ph-wrap ph-note">
        {unavailable.length > 0 ? "The log can't be shown right now." : "Nothing is published yet."}
      </p>
    );
  }

  const index = days.indexOf(selected);
  const older = days[index + 1];
  const newer = days[index - 1];
  const context: Context = {
    days,
    selected: selected.day,
    newest: newest.day,
    unavailable,
  };

  return (
    <div className="ph-log" onPointerMove={trackPointer}>
      <div aria-hidden="true" className="ph-logdrop" />
      <Strip context={context} />
      <div className="ph-wrap">
        <div className="ph-dayhead">
          <div>
            <p className="ph-eyebrow">
              {index === 0
                ? "Latest"
                : `${index} ${index === 1 ? "day" : "days"} before the latest`}
            </p>
            <h2 className="ph-date">
              <time dateTime={selected.day}>{formatLongDay(selected.day)}</time>
            </h2>
          </div>
          <div className="ph-steps">
            {index > 0 ? (
              <Link to="/" search={{ day: undefined }} resetScroll={false} className="ph-latest">
                Latest
              </Link>
            ) : null}
            <Step context={context} day={older?.day} label="Earlier day" icon={ChevronLeft} />
            <Step context={context} day={newer?.day} label="Later day" icon={ChevronRight} />
          </div>
        </div>
        {isEmptyDay(selected) ? (
          <p className="ph-note">Nothing is published for this day.</p>
        ) : null}
        <FinishedOnDay day={selected} unavailable={unavailable} />

        <div className="ph-grid">
          <TrainingCard day={selected} unavailable={unavailable} />
          <StepsCard day={selected} context={context} />
          <ReadingCard
            title="Sleep"
            kind="sleep"
            icon={Moon}
            day={selected}
            pick={(day) => day.health?.totalSleepSeconds ?? null}
            format={formatSleep}
            context={context}
          />
          <ReadingCard
            title="Resting heart rate"
            kind="heart"
            icon={HeartPulse}
            day={selected}
            pick={(day) => day.health?.restingHeartRateBpm ?? null}
            format={formatCount}
            unit="bpm"
            context={context}
          />
          <ReadingCard
            title="Weight"
            kind="weight"
            icon={Scale}
            day={selected}
            pick={(day) => day.health?.weightKg ?? null}
            format={(kilograms) => formatWeight(kilograms, "kg").replace(/ kg$/, "")}
            unit="kg"
            context={context}
          />
          <ReadingCard
            title="VO2 max"
            kind="vo2"
            icon={Wind}
            day={selected}
            pick={(day) => day.health?.vo2Max ?? null}
            format={formatOneDecimal}
            context={context}
          />
          <CaloriesCard day={selected} context={context} />
          <GithubCard day={selected} context={context} />
        </div>
      </div>
    </div>
  );
}

/** The days as a row of buttons, newest at the right-hand end. */
function Strip({ context: { days, selected, newest } }: { context: Context }) {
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
    <nav aria-label="Days" className="ph-strip">
      {/* Reversed, so the list starts scrolled to the newest day and reads left to right. */}
      <ol ref={list} className="ph-wrap">
        {days.map((day) => {
          const isSelected = day.day === selected;
          const marked = day.runs.length > 0 || day.workouts.length > 0;
          const { weekday, dayOfMonth } = dayParts(day.day);
          return (
            <li key={day.day}>
              <Link
                ref={isSelected ? current : undefined}
                to="/"
                search={searchFor(day.day, newest)}
                resetScroll={false}
                aria-current={isSelected ? "date" : undefined}
                data-selected={isSelected || undefined}
                aria-label={`${formatLongDay(day.day)}${marked ? ", trained" : ""}`}
                data-faint={isEmptyDay(day) || undefined}
                data-marked={marked || undefined}
              >
                <span className="ph-weekday">{weekday}</span>
                <span className="ph-dom">{dayOfMonth}</span>
                <span className="ph-mark" />
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function Step({
  context: { newest },
  day,
  label,
  icon: Icon,
}: {
  context: Context;
  day: string | undefined;
  label: string;
  icon: LucideIcon;
}) {
  if (!day) {
    return (
      <span aria-hidden="true" className="ph-step" data-inert>
        <Icon />
      </span>
    );
  }
  return (
    <Link
      to="/"
      search={searchFor(day, newest)}
      resetScroll={false}
      aria-label={label}
      className="ph-step"
    >
      <Icon aria-hidden="true" />
    </Link>
  );
}

function FinishedOnDay({ day, unavailable }: { day: PublicDay; unavailable: PublicSource[] }) {
  if (unavailable.includes("finishedBooks")) {
    return <p className="ph-note">Finished books can't be shown right now.</p>;
  }
  if (day.finishedBooks.length === 0) return null;
  return (
    <ul className="ph-finished">
      {day.finishedBooks.map((book, index) => (
        <li key={index}>
          <BookCheck aria-hidden="true" />
          <span>
            Finished{" "}
            <Link to="/reading">
              <cite>{book.title}</cite>
            </Link>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Card({
  title,
  kind,
  icon: Icon,
  children,
}: {
  title: string;
  /** Names the card to the stylesheet: its place in the grid. */
  kind: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={`ph-card ph-card-${kind}`}>
      <h3 id={id} className="ph-label">
        <Icon aria-hidden="true" />
        {title}
      </h3>
      {children}
    </section>
  );
}

/** A card's headline number. Without a value it is a dash, which is not a 0. */
function Figure({ value, unit }: { value: string | null; unit?: string | undefined }) {
  return (
    <p className="ph-fig">
      {value === null ? (
        <span className="ph-none">—</span>
      ) : (
        <>
          {value}
          {unit ? (
            <>
              {" "}
              <span className="ph-unit">{unit}</span>
            </>
          ) : null}
        </>
      )}
    </p>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="ph-note">{children}</p>;
}

/**
 * One value across every day of the log, oldest on the left, with the selected day
 * marked and the average drawn across. Decoration for a sighted reader: each column goes
 * to its day, which the strip already offers by keyboard, so the columns are kept out of
 * the tab order. Pointing at a column names its day and value below.
 */
function Trend({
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
  /** What the chart shows, when it is not the card's headline figure. */
  caption?: string;
}) {
  const oldestFirst = [...days].reverse();
  const values = oldestFirst.map(pick);
  const usual = average(values);
  // The average sits between the lowest and highest value, so adding it moves no bar.
  const scaled = barShares(usual === null ? values : [...values, usual], relative);
  const shares = scaled.slice(0, values.length);
  const usualShare = usual === null ? null : (scaled[values.length] ?? null);
  const first = oldestFirst[0];
  const [pointed, setPointed] = useState<number | null>(null);
  const pointedDay = pointed === null ? undefined : oldestFirst[pointed];
  const pointedValue = pointed === null ? null : (values[pointed] ?? null);

  return (
    <div aria-hidden="true" className="ph-chart">
      <div className="ph-plot" onMouseLeave={() => setPointed(null)}>
        {usualShare === null ? null : (
          <span className="ph-avg" style={{ bottom: `${usualShare * 100}%` }} />
        )}
        {oldestFirst.map((day, position) => {
          const value = values[position] ?? null;
          const share = shares[position] ?? null;
          return (
            <Link
              key={day.day}
              to="/"
              search={searchFor(day.day, newest)}
              resetScroll={false}
              tabIndex={-1}
              onMouseEnter={() => setPointed(position)}
              title={`${formatShortDay(day.day)}: ${value === null ? "nothing recorded" : format(value)}`}
              className="ph-col"
              data-selected={day.day === selected || undefined}
              data-empty={share === null || undefined}
            >
              <span
                className="ph-bar"
                style={share === null ? undefined : { ["--h" as string]: `${share * 100}%` }}
              />
            </Link>
          );
        })}
      </div>
      <div className="ph-axis">
        <span>{first ? formatShortDay(first.day) : null}</span>
        {pointedDay ? (
          <span className="ph-readout">
            {formatShortDay(pointedDay.day)} ·{" "}
            {pointedValue === null ? "nothing recorded" : format(pointedValue)}
          </span>
        ) : caption ? (
          <span>{caption}</span>
        ) : null}
        <span>{formatShortDay(newest)}</span>
      </div>
    </div>
  );
}

function StepsCard({ day, context }: { day: PublicDay; context: Context }) {
  const usual = average(context.days.map(({ steps }) => steps));
  return (
    <Card title="Steps" kind="steps" icon={Footprints}>
      {context.unavailable.includes("steps") ? (
        <Note>{UNAVAILABLE}</Note>
      ) : (
        <>
          <Figure value={day.steps === null ? null : formatCount(day.steps)} unit="steps" />
          {usual === null ? null : <Note>{formatCount(usual)} a day on average</Note>}
          <Trend context={context} pick={({ steps }) => steps} format={formatCount} />
        </>
      )}
    </Card>
  );
}

/** A reading taken at most once a day: its value, its usual level, and its last month. */
function ReadingCard({
  title,
  kind,
  icon,
  day,
  pick,
  format,
  unit,
  context,
}: {
  title: string;
  kind: string;
  icon: LucideIcon;
  day: PublicDay;
  pick: (day: PublicDay) => number | null;
  format: (value: number) => string;
  unit?: string;
  context: Context;
}) {
  const value = pick(day);
  const usual = average(context.days.map(pick));
  return (
    <Card title={title} kind={kind} icon={icon}>
      {context.unavailable.includes("health") ? (
        <Note>{UNAVAILABLE}</Note>
      ) : (
        <>
          <Figure value={value === null ? null : format(value)} unit={unit} />
          {usual === null ? null : (
            <Note>{[format(usual), unit, "on average"].filter(Boolean).join(" ")}</Note>
          )}
          <Trend context={context} pick={pick} format={format} relative />
        </>
      )}
    </Card>
  );
}

function Pairs({ items, columns }: { items: { name: string; value: string }[]; columns: number }) {
  return (
    <dl className="ph-pairs" style={{ ["--columns" as string]: columns }}>
      {items.map(({ name, value }) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function CaloriesCard({ day, context }: { day: PublicDay; context: Context }) {
  const calories = day.calories;
  const progress = goalProgress(calories?.caloriesEatenKcal, calories?.calorieGoalKcal);
  const macros = [
    { name: "Protein", grams: calories?.proteinEatenG },
    { name: "Carbohydrates", grams: calories?.carbohydratesEatenG },
    { name: "Fat", grams: calories?.fatEatenG },
  ].flatMap(({ name, grams }) => (grams == null ? [] : { name, value: `${formatCount(grams)} g` }));

  return (
    <Card title="Calories" kind="calories" icon={Flame}>
      {context.unavailable.includes("calories") ? (
        <Note>{UNAVAILABLE}</Note>
      ) : (
        <>
          {calories?.untrackedFoodDay ? (
            <p className="ph-aside">Rhys was being lazy and didn't track his food.</p>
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
                <div className="ph-meter">
                  <div style={{ width: `${progress * 100}%` }} />
                </div>
              )}
              {macros.length > 0 ? <Pairs items={macros} columns={3} /> : null}
            </>
          )}
          {calories ? (
            <Pairs
              columns={2}
              items={[
                { name: "Expended", value: formatCalories(calories.caloriesExpendedKcal) },
                { name: "Goal", value: formatCalories(calories.calorieGoalKcal) },
              ]}
            />
          ) : null}
          <Trend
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
    <Card title="GitHub" kind="github" icon={GitCommitHorizontal}>
      {context.unavailable.includes("github") ? (
        <Note>{UNAVAILABLE}</Note>
      ) : (
        <>
          <Figure
            value={total === null ? null : formatCount(total)}
            unit={total === 1 ? "contribution" : "contributions"}
          />
          {day.github.length > 0 ? (
            <Pairs
              columns={2}
              items={day.github.map(({ name, total: count }) => ({
                name,
                value: formatCount(count),
              }))}
            />
          ) : null}
          <Trend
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

function RowText({ title, detail }: { title: string; detail: string }) {
  return (
    <>
      <span className="ph-rowtext">
        <span className="ph-rowtitle">{title}</span>
        <span className="ph-rowdetail">{detail}</span>
      </span>
      <ChevronRight aria-hidden="true" className="ph-chevron" />
    </>
  );
}

/** The day's runs and workouts, each a link to its own page. */
function TrainingCard({ day, unavailable }: { day: PublicDay; unavailable: PublicSource[] }) {
  const noRuns = unavailable.includes("runs");
  const noWorkouts = unavailable.includes("workouts");
  const nothing = day.runs.length === 0 && day.workouts.length === 0;

  return (
    <Card title="Training" kind="training" icon={Activity}>
      {nothing && !noRuns && !noWorkouts ? (
        <p className="ph-aside ph-quiet">No run or workout on this day.</p>
      ) : (
        <ul className="ph-rows">
          {day.runs.map((run) => (
            <li key={run.id}>
              <Link to="/runs/$id" params={{ id: run.id }}>
                <span className="ph-badge">
                  <Footprints aria-hidden="true" />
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
              <Link to="/workouts/$id" params={{ id: workout.id }}>
                <span className="ph-badge">
                  <Dumbbell aria-hidden="true" />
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
      <div className="ph-all">
        <Link to="/runs">All runs</Link>
        <Link to="/workouts">All workouts</Link>
      </div>
    </Card>
  );
}
