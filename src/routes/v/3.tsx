import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import {
  CONTACT_HREF,
  CONTACT_LABEL,
  loadVariation,
  variationHead,
  variationSearch,
} from "@/lib/variations/route";
import {
  average,
  booksByYear,
  clockTime,
  fiveKEfforts,
  FIVE_K_TARGET_S,
  hoursMinutes,
  LIFTS_PER_WEEK,
  londonClock,
  londonDay,
  longDate,
  recentWeeks,
  RUNS_PER_WEEK,
  shortDate,
  shortTitle,
  weekdayName,
  type SiteData,
} from "@/lib/variations/site-data";
import { staleLine, todaySentences, type FactKey } from "@/lib/variations/today";

import css from "./-v3.css?url";

const FONTS =
  "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,500;12..96,700&display=swap";

export const Route = createFileRoute("/v/3")({
  validateSearch: variationSearch,
  loaderDeps: ({ search }) => ({ at: search.at, empty: search.empty }),
  loader: ({ deps }) => loadVariation(deps),
  head: () =>
    variationHead(
      "Rhys Frampton, today",
      "Rhys Frampton builds software for vehicle logistics. This page is written each day from his own data.",
      css,
      FONTS,
    ),
  component: Today,
});

const FACTS: FactKey[] = ["training", "sleep", "reading", "shipped", "goal"];

function Today() {
  const data = Route.useLoaderData();
  const wanted = Route.useSearch().open;
  const [open, setOpen] = useState<FactKey | null>(
    FACTS.includes(wanted as FactKey) ? (wanted as FactKey) : null,
  );
  const today = londonDay(data.now);
  const sentences = todaySentences(data);
  const stale = staleLine(data);

  return (
    <div className="v3">
      <header className="v3-top">
        <p className="v3-name">Rhys Frampton</p>
        <a className="v3-contact" href={CONTACT_HREF}>
          Get in touch
        </a>
      </header>

      <main className="v3-main">
        <h1 className="v3-who">
          I&rsquo;m Rhys. I build software for vehicle logistics, an industry still run largely on
          emailed jobs and old systems, and I built the system that writes the rest of this page.
        </h1>

        <p className="v3-dateline">
          <time dateTime={data.now}>
            {weekdayName(today)} {longDate(today, true)}, {londonClock(data.now)}
          </time>
          <span> · underlined facts open their history</span>
        </p>
        {stale ? <p className="v3-stale">{stale}</p> : null}

        {sentences.map((sentence) => {
          const isOpen = open === sentence.key;
          const hasFact = sentence.parts.some((part) => typeof part !== "string");
          return (
            <section key={sentence.key} className="v3-sentence" data-open={isOpen}>
              <p>
                {sentence.parts.map((part, index) =>
                  typeof part === "string" ? (
                    <span key={index}>{part}</span>
                  ) : (
                    // Not a <button>: that is one unbreakable box, and a fact has to wrap
                    // mid-phrase and keep its comma on the same line.
                    <span
                      key={index}
                      role="button"
                      tabIndex={0}
                      className="v3-fact"
                      aria-expanded={isOpen}
                      aria-controls={`history-${sentence.key}`}
                      onClick={() => setOpen(isOpen ? null : sentence.key)}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter" && event.key !== " ") return;
                        event.preventDefault();
                        setOpen(isOpen ? null : sentence.key);
                      }}
                    >
                      {part.text}
                    </span>
                  ),
                )}
              </p>
              {hasFact ? (
                <div
                  id={`history-${sentence.key}`}
                  className="v3-history"
                  role="region"
                  aria-label={`History: ${sentence.key}`}
                  hidden={!isOpen}
                >
                  {isOpen ? <History fact={sentence.key} data={data} /> : null}
                </div>
              ) : null}
            </section>
          );
        })}
      </main>

      <footer className="v3-foot">
        <div>
          <h2>The rest, which doesn&rsquo;t change daily</h2>
          <p>
            I&rsquo;m 23, from Wellingborough, with a First in Economics with Econometrics from
            Exeter and about six months of travelling after it. At work I remove manual steps from
            how vehicles get moved, and I count it a success only when people choose to use the
            result.
          </p>
          <p>
            I switched from QWERTY to the Workman keyboard layout in early 2025. Was it worth it?
            Absolutely no idea. I read about Rome, Buffett and Munger, the 1992 Dream Team and Mr
            Olympia for one reason: how people get to the top, and then hold on or fall.
          </p>
        </div>
        <div>
          <h2>How this page is written</h2>
          <p>
            Fixed sentence templates, filled from a record of my training, sleep, reading and code
            that I built and keep running. No language model is involved, which is why it is this
            terse on a rest day.
          </p>
          <p>
            <a className="v3-contact" href={CONTACT_HREF}>
              {CONTACT_LABEL}
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}

// ---------------------------------------------------------------- histories

function History({ fact, data }: { fact: FactKey; data: SiteData }) {
  switch (fact) {
    case "training":
      return <TrainingHistory data={data} />;
    case "sleep":
      return <SleepHistory data={data} />;
    case "reading":
      return <ReadingHistory data={data} />;
    case "shipped":
      return <ShippedHistory data={data} />;
    case "goal":
      return <GoalHistory data={data} />;
  }
}

function Slots({ done, plan, kind }: { done: number; plan: number; kind: "lift" | "run" }) {
  const total = Math.max(done, plan);
  return (
    <span className="v3-slots">
      {Array.from({ length: total }, (_, i) => (
        <i key={i} data-kind={kind} data-done={i < done} data-extra={i >= plan} />
      ))}
    </span>
  );
}

function TrainingHistory({ data }: { data: SiteData }) {
  const weeks = recentWeeks(data, 12).reverse();
  const full = weeks.slice(1);
  const both = full.filter((w) => w.lifts >= LIFTS_PER_WEEK && w.runs >= RUNS_PER_WEEK).length;
  return (
    <>
      <p className="v3-history-line">
        The plan is {LIFTS_PER_WEEK} lifts and {RUNS_PER_WEEK} runs. I hit both in {both} of the
        last {full.length} full weeks.
      </p>
      <table className="v3-weeks">
        <thead>
          <tr>
            <th scope="col">Week of</th>
            <th scope="col">Lifts</th>
            <th scope="col">Runs</th>
            <th scope="col">km</th>
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, index) => (
            <tr key={week.start}>
              <th scope="row">{index === 0 ? "This week" : shortDate(week.start)}</th>
              <td>
                <Slots done={week.lifts} plan={LIFTS_PER_WEEK} kind="lift" />
                <span className="v3-sr">{week.lifts}</span>
              </td>
              <td>
                <Slots done={week.runs} plan={RUNS_PER_WEEK} kind="run" />
                <span className="v3-sr">{week.runs}</span>
              </td>
              <td>{week.runKm > 0 ? week.runKm.toFixed(0) : "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function SleepHistory({ data }: { data: SiteData }) {
  const nights = data.health.filter((h) => h.sleepS !== null).slice(-30);
  const usual = average(nights.map((n) => n.sleepS as number));
  if (!usual) return <p className="v3-history-line">No nights recorded yet.</p>;
  const shortest = nights.reduce((a, b) => ((a.sleepS as number) < (b.sleepS as number) ? a : b));
  const top = 10 * 3600;
  const W = nights.length * 14;
  const H = 120;
  return (
    <>
      <p className="v3-history-line">
        The last {nights.length} recorded nights average {hoursMinutes(usual)}. The shortest was{" "}
        {hoursMinutes(shortest.sleepS as number)}, on {weekdayName(shortest.day)}{" "}
        {longDate(shortest.day)}.
      </p>
      <svg
        className="v3-chart"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Sleep for the last ${nights.length} nights, averaging ${hoursMinutes(usual)}.`}
      >
        {nights.map((night, i) => {
          const h = Math.min((night.sleepS as number) / top, 1) * H;
          return (
            <rect
              key={night.day}
              className={night.day === shortest.day ? "v3-bar v3-bar-mark" : "v3-bar"}
              x={i * 14 + 2}
              y={H - h}
              width="10"
              height={h}
            />
          );
        })}
        <line
          className="v3-usual"
          x1="0"
          x2={W}
          y1={H - (usual / top) * H}
          y2={H - (usual / top) * H}
        />
      </svg>
      <p className="v3-key">
        One bar a night, {shortDate(nights[0]!.day)} to {shortDate(nights.at(-1)!.day)}. The line is
        the average.
      </p>
    </>
  );
}

function ReadingHistory({ data }: { data: SiteData }) {
  const years = booksByYear(data.finished);
  const recent = data.finished
    .filter((b) => b.on !== null)
    .slice(-6)
    .reverse();
  if (recent.length === 0) return <p className="v3-history-line">No finished books recorded.</p>;
  return (
    <>
      <p className="v3-history-line">
        {years.map((y) => `${y.count} in ${y.year}`).join(", ")}. {data.wantToRead} more are
        waiting, which at this rate is about three years of good intentions.
      </p>
      <ol className="v3-books">
        {recent.map((book) => (
          <li key={book.title}>
            <span>{shortDate(book.on as string)}</span>
            <b>{shortTitle(book.title)}</b>
            <em>{book.author}</em>
          </li>
        ))}
      </ol>
    </>
  );
}

function ShippedHistory({ data }: { data: SiteData }) {
  const weeks = recentWeeks(data, 12);
  const max = Math.max(...weeks.map((w) => w.own + w.work), 1);
  const own = weeks.reduce((sum, w) => sum + w.own, 0);
  const work = weeks.reduce((sum, w) => sum + w.work, 0);
  if (own + work === 0) return <p className="v3-history-line">Nothing counted yet.</p>;
  const W = weeks.length * 34;
  const H = 120;
  return (
    <>
      <p className="v3-history-line">
        Twelve weeks: {work.toLocaleString("en-GB")} contributions for the day job, counted but
        otherwise kept private, and {own.toLocaleString("en-GB")} on my own projects.
      </p>
      <svg
        className="v3-chart"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Weekly GitHub contributions for twelve weeks: ${work} for work and ${own} of my own.`}
      >
        {weeks.map((week, i) => {
          const workH = (week.work / max) * H;
          const ownH = (week.own / max) * H;
          return (
            <g key={week.start}>
              <rect
                className="v3-bar v3-bar-dim"
                x={i * 34 + 3}
                y={H - workH}
                width="28"
                height={workH}
              />
              <rect
                className="v3-bar v3-bar-mark"
                x={i * 34 + 3}
                y={H - workH - ownH}
                width="28"
                height={ownH}
              />
            </g>
          );
        })}
      </svg>
      <p className="v3-key">
        One bar a week from {shortDate(weeks[0]!.start)}. Yellow is mine; the rest is work.
      </p>
    </>
  );
}

function GoalHistory({ data }: { data: SiteData }) {
  const records = fiveKEfforts(data.runs).filter((e) => e.record);
  if (records.length === 0) return <p className="v3-history-line">No 5 km recorded yet.</p>;
  const slowest = records[0]!.seconds - FIVE_K_TARGET_S;
  return (
    <>
      <p className="v3-history-line">
        Every time the best has fallen. The bar is what was left above 20:00.
      </p>
      <ol className="v3-records">
        {records.map((record) => {
          const over = Math.max(record.seconds - FIVE_K_TARGET_S, 0);
          return (
            <li key={record.day}>
              <span>{shortDate(record.day)}</span>
              <b>{clockTime(record.seconds)}</b>
              <i style={{ width: `${(over / slowest) * 100}%` }} />
            </li>
          );
        })}
        <li className="v3-records-target">
          <span>Not yet</span>
          <b>19:59</b>
          <i style={{ width: 0 }} />
        </li>
      </ol>
    </>
  );
}
