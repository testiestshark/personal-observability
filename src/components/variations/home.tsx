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
import type { Look, LookRoute } from "@/lib/variations/load";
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
  look: Look;
  to: LookRoute;
  days: PublicDay[];
  selected: string;
  newest: string;
  unavailable: PublicSource[];
};

/** A count for a section link, split so a look can show the number alone. */
type Stat = { count: number; rest: string } | null;

function trainingStat(log: PublicLog, source: "runs" | "workouts"): Stat {
  if (log.days.length === 0 || log.unavailable.includes(source)) return null;
  const count = log.days.reduce((sum, day) => sum + day[source].length, 0);
  return { count, rest: `in ${log.days.length} days` };
}

/** Lets a look's backdrop follow the mouse: where the pointer is, measured from the element. */
function trackPointer(event: PointerEvent<HTMLDivElement>) {
  if (event.pointerType !== "mouse") return;
  const box = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty("--mx", `${event.clientX - box.left}px`);
  event.currentTarget.style.setProperty("--my", `${event.clientY - box.top}px`);
}

/**
 * The public home page in the "Signal" look (0), or one of the variations on it. The
 * layout, the data and the words are the home page's own; only the class names differ, so
 * a stylesheet can restyle all of it.
 */
export function LookHome({
  look,
  to,
  log,
  reading,
  wanted,
}: {
  look: Look;
  to: LookRoute;
  log: PublicLog;
  reading: CurrentBook[] | null;
  wanted: string | undefined;
}) {
  const selected = pickDay(log.days, wanted);
  return (
    <main className={`vh vh-s vh-${look}${look === 0 ? "" : " vh-v"}`}>
      <div className="vh-head" onPointerMove={look === 1 || look === 4 ? trackPointer : undefined}>
        <div aria-hidden="true" className="vh-backdrop">
          {look === 3 && selected ? <Skyline days={log.days} selected={selected.day} /> : null}
        </div>
        <header className="vh-top vh-wrap">
          <h1 className="vh-name">{SITE_NAME}</h1>
          <div className="vh-tools">
            <nav aria-label="Sections" className="vh-nav">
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
      <Reading books={reading} />
      <DayLog look={look} to={to} log={log} wanted={wanted} />
    </main>
  );
}

/** A link to one of the site's sections. Look 0 shows only its name. */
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
    <Link to={to}>
      <span className="vh-navicon">
        <Icon aria-hidden="true" />
      </span>
      <span className="vh-navtext">
        <span className="vh-navname">{name}</span>
        {stat ? (
          <span className="vh-navstat">
            {" "}
            <span className="vh-navcount">{stat.count}</span>
            <span className="vh-navrest"> {stat.rest}</span>
          </span>
        ) : null}
      </span>
      <ArrowUpRight aria-hidden="true" className="vh-navarrow" />
    </Link>
  );
}

/** The steps of every day in the log as a skyline: behind the name in look 3, and along
 * the top edge of the day log in look 5. */
function Skyline({ days, selected }: { days: PublicDay[]; selected: string }) {
  const oldestFirst = [...days].reverse();
  const shares = barShares(
    oldestFirst.map(({ steps }) => steps),
    false,
  );
  return (
    <div className="vh-sky">
      {oldestFirst.map((day, position) => (
        <span
          key={day.day}
          data-selected={day.day === selected || undefined}
          style={{ height: `${(shares[position] ?? 0) * 100}%` }}
        />
      ))}
    </div>
  );
}

function Reading({ books }: { books: CurrentBook[] | null }) {
  if (books?.length === 0) return null;
  return (
    <section aria-labelledby="currently-reading" className="vh-reading vh-wrap">
      <h2 id="currently-reading" className="vh-label">
        Currently reading
      </h2>
      {books === null ? (
        <p className="vh-note">{UNAVAILABLE}</p>
      ) : (
        <ul>
          {books.map((book, index) => (
            <li key={index}>
              <BookCover
                key={book.coverUrl}
                title={book.title}
                coverUrl={book.coverUrl}
                className="vh-cover"
              />
              <div>
                <p className="vh-book">{book.title}</p>
                <p className="vh-author">{book.author}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DayLog({
  look,
  to,
  log,
  wanted,
}: {
  look: Look;
  to: LookRoute;
  log: PublicLog;
  wanted: string | undefined;
}) {
  const { days, unavailable } = log;
  const selected = pickDay(days, wanted);
  const newest = days[0];

  if (!selected || !newest) {
    return (
      <p className="vh-wrap vh-note">
        {unavailable.length > 0 ? "The log can't be shown right now." : "Nothing is published yet."}
      </p>
    );
  }

  const index = days.indexOf(selected);
  const older = days[index + 1];
  const newer = days[index - 1];
  const context: Context = {
    look,
    to,
    days,
    selected: selected.day,
    newest: newest.day,
    unavailable,
  };

  return (
    <div className="vh-log" onPointerMove={look === 4 ? trackPointer : undefined}>
      <div aria-hidden="true" className="vh-logdrop">
        {look === 5 ? <Skyline days={days} selected={selected.day} /> : null}
      </div>
      <Strip context={context} />
      <div className="vh-wrap">
        <div className="vh-dayhead">
          <div>
            <p className="vh-eyebrow">
              {index === 0
                ? "Latest"
                : `${index} ${index === 1 ? "day" : "days"} before the latest`}
            </p>
            <h2 className="vh-date">
              <time dateTime={selected.day}>{formatLongDay(selected.day)}</time>
            </h2>
          </div>
          <div className="vh-steps">
            {look !== 0 && index > 0 ? (
              <Link to={to} search={{ day: undefined }} resetScroll={false} className="vh-latest">
                Latest
              </Link>
            ) : null}
            <Step context={context} day={older?.day} label="Earlier day" icon={ChevronLeft} />
            <Step context={context} day={newer?.day} label="Later day" icon={ChevronRight} />
          </div>
        </div>
        {isEmptyDay(selected) ? (
          <p className="vh-note">Nothing is published for this day.</p>
        ) : null}
        <FinishedOnDay day={selected} unavailable={unavailable} />

        <div className="vh-grid">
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
function Strip({ context: { to, days, selected, newest } }: { context: Context }) {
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
    <nav aria-label="Days" className="vh-strip">
      {/* Reversed, so the list starts scrolled to the newest day and reads left to right. */}
      <ol ref={list} className="vh-wrap">
        {days.map((day) => {
          const isSelected = day.day === selected;
          const marked = day.runs.length > 0 || day.workouts.length > 0;
          const { weekday, dayOfMonth } = dayParts(day.day);
          return (
            <li key={day.day}>
              <Link
                ref={isSelected ? current : undefined}
                to={to}
                search={searchFor(day.day, newest)}
                resetScroll={false}
                aria-current={isSelected ? "date" : undefined}
                data-selected={isSelected || undefined}
                aria-label={`${formatLongDay(day.day)}${marked ? ", trained" : ""}`}
                data-faint={isEmptyDay(day) || undefined}
                data-marked={marked || undefined}
              >
                <span className="vh-weekday">{weekday}</span>
                <span className="vh-dom">{dayOfMonth}</span>
                <span className="vh-mark" />
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function Step({
  context: { to, newest },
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
      <span aria-hidden="true" className="vh-step" data-inert>
        <Icon />
      </span>
    );
  }
  return (
    <Link
      to={to}
      search={searchFor(day, newest)}
      resetScroll={false}
      aria-label={label}
      className="vh-step"
    >
      <Icon aria-hidden="true" />
    </Link>
  );
}

function FinishedOnDay({ day, unavailable }: { day: PublicDay; unavailable: PublicSource[] }) {
  if (unavailable.includes("finishedBooks")) {
    return <p className="vh-note">Finished books can't be shown right now.</p>;
  }
  if (day.finishedBooks.length === 0) return null;
  return (
    <ul className="vh-finished">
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
    <section aria-labelledby={id} className={`vh-card vh-card-${kind}`}>
      <h3 id={id} className="vh-label">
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
    <p className="vh-fig">
      {value === null ? (
        <span className="vh-none">—</span>
      ) : (
        <>
          {value}
          {unit ? (
            <>
              {" "}
              <span className="vh-unit">{unit}</span>
            </>
          ) : null}
        </>
      )}
    </p>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="vh-note">{children}</p>;
}

/**
 * One value across every day of the log, oldest on the left, with the selected day
 * marked and the average drawn across. Decoration for a sighted reader: each column goes
 * to its day, which the strip already offers by keyboard, so the columns are kept out of
 * the tab order. Outside look 0, pointing at a column names its day and value below.
 */
function Trend({
  context: { look, to, days, selected, newest },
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
    <div aria-hidden="true" className="vh-chart">
      <div className="vh-plot" onMouseLeave={() => setPointed(null)}>
        {usualShare === null ? null : (
          <span className="vh-avg" style={{ bottom: `${usualShare * 100}%` }} />
        )}
        {oldestFirst.map((day, position) => {
          const value = values[position] ?? null;
          const share = shares[position] ?? null;
          return (
            <Link
              key={day.day}
              to={to}
              search={searchFor(day.day, newest)}
              resetScroll={false}
              tabIndex={-1}
              onMouseEnter={look === 0 ? undefined : () => setPointed(position)}
              title={`${formatShortDay(day.day)}: ${value === null ? "nothing recorded" : format(value)}`}
              className="vh-col"
              data-selected={day.day === selected || undefined}
              data-empty={share === null || undefined}
            >
              <span
                className="vh-bar"
                style={share === null ? undefined : { ["--h" as string]: `${share * 100}%` }}
              />
            </Link>
          );
        })}
      </div>
      <div className="vh-axis">
        <span>{first ? formatShortDay(first.day) : null}</span>
        {pointedDay ? (
          <span className="vh-readout">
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
    <dl className="vh-pairs" style={{ ["--columns" as string]: columns }}>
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
            <p className="vh-aside">Rhys was being lazy and didn't track his food.</p>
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
                <div className="vh-meter">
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
      <span className="vh-rowtext">
        <span className="vh-rowtitle">{title}</span>
        <span className="vh-rowdetail">{detail}</span>
      </span>
      <ChevronRight aria-hidden="true" className="vh-chevron" />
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
        <p className="vh-aside vh-quiet">No run or workout on this day.</p>
      ) : (
        <ul className="vh-rows">
          {day.runs.map((run) => (
            <li key={run.id}>
              <Link to="/runs/$id" params={{ id: run.id }}>
                <span className="vh-badge">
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
                <span className="vh-badge">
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
      <div className="vh-all">
        <Link to="/runs">All runs</Link>
        <Link to="/workouts">All workouts</Link>
      </div>
    </Card>
  );
}
