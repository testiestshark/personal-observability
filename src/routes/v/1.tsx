import { createFileRoute } from "@tanstack/react-router";

import {
  CONTACT_HREF,
  CONTACT_LABEL,
  loadVariation,
  variationHead,
  variationSearch,
} from "@/lib/variations/route";
import {
  booksByYear,
  clockTime,
  daysBetween,
  fiveKBest,
  fiveKEfforts,
  FIVE_K_TARGET_S,
  LIFTS_PER_WEEK,
  londonDay,
  longDate,
  newestDay,
  plateau,
  recentWeeks,
  RUNS_PER_WEEK,
  shortDate,
  shortTitle,
  thousands,
  weekdayName,
  type SiteData,
  type Week,
} from "@/lib/variations/site-data";

import css from "./-v1.css?url";

const FONTS =
  "https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500&display=swap";

export const Route = createFileRoute("/v/1")({
  validateSearch: variationSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadVariation(deps),
  head: () =>
    variationHead(
      "Rhys Frampton — software for vehicle logistics",
      "Rhys Frampton builds software for vehicle logistics. This site is the case study.",
      css,
      FONTS,
    ),
  component: Builder,
});

const SECTIONS = [
  { id: "work", label: "The work" },
  { id: "system", label: "The system" },
  { id: "output", label: "Its output" },
  { id: "experiments", label: "Experiments" },
  { id: "contact", label: "Contact" },
] as const;

function Builder() {
  const data = Route.useLoaderData();
  const newest = newestDay(data);
  const rows =
    data.runs.length +
    data.counts.laps +
    data.workouts.length +
    data.counts.exercises +
    data.counts.sets +
    data.health.length +
    data.steps.length +
    data.github.length +
    data.finished.length +
    data.reading.length +
    data.wantToRead;

  return (
    <div className="v1">
      <a className="v1-skip" href="#work">
        Skip to content
      </a>
      <aside className="v1-rail">
        <p className="v1-name">Rhys Frampton</p>
        <nav aria-label="Sections">
          <ol>
            {SECTIONS.map((section, index) => (
              <li key={section.id}>
                <a href={`#${section.id}`}>
                  <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                  {section.label}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <p className="v1-rail-status">
          {newest ? (
            <>
              Live data. Newest reading {weekdayName(newest)} {shortDate(newest)}.
            </>
          ) : (
            <>No data has reached this page yet.</>
          )}
        </p>
      </aside>

      <main className="v1-main">
        <header className="v1-hero">
          <p className="v1-eyebrow">Rhys Frampton · 23 · from Wellingborough</p>
          <h1>
            I build software for vehicle logistics, an industry still run largely on emailed jobs
            and old systems.
          </h1>
          <p className="v1-lede">
            I care about two things: removing manual work, and people choosing to use what I make.
            Most of that work I can&rsquo;t show. This site is the part I can: a system I built to
            pull my training, health, reading and code into one place, and the page you are reading
            is its output.
          </p>
          <p className="v1-actions">
            <a className="v1-button" href={CONTACT_HREF}>
              Get in touch
            </a>
            <a className="v1-link" href="#system">
              How this page is made
            </a>
          </p>
          <p className="v1-proof">
            <span className="v1-dot" aria-hidden="true" />
            {rows > 0
              ? `Built from ${thousands(rows)} rows across six sources, read when you opened it.`
              : "The sources are connected but nothing has synced, so the figures below are blank."}
          </p>
        </header>

        <section id="work" aria-labelledby="work-h">
          <SectionHead n="01" id="work-h" title="The work" />
          <div className="v1-cols">
            <div>
              <h3>The problem</h3>
              <p>
                A lot of vehicle movement is still arranged by email. A job arrives as a message,
                and a person copies it into a system older than their career. It works, and everyone
                knows how it works, which is why it has lasted.
              </p>
              <p>
                It is also slow, and every field typed twice is a chance to get one wrong. Nobody
                chose this design. It accumulated.
              </p>
              <p className="v1-gap">
                [RHYS: two sentences on what your software does, in shape only: what goes in, what
                comes out, who uses it. No names or figures.]
              </p>
            </div>
            <div>
              <h3>How I judge it</h3>
              <ol className="v1-rules">
                <li>
                  <strong>Remove the step.</strong> A faster form for retyping an email is still
                  retyping an email.
                </li>
                <li>
                  <strong>Adoption is the test.</strong> If people have to be told to use it, it
                  isn&rsquo;t finished. I studied economics; I believe what people do over what they
                  say.
                </li>
                <li>
                  <strong>Know it&rsquo;s wrong first.</strong> A system should notice its own
                  missing data before a user does. The one below does, mostly.
                </li>
              </ol>
            </div>
          </div>
        </section>

        <section id="system" aria-labelledby="system-h">
          <SectionHead n="02" id="system-h" title="The system behind this page" />
          <p className="v1-intro">
            Since August 2026 I have kept a private record of my own activity and published a
            filtered part of it here. It is small, but it has the problems of the work I can&rsquo;t
            show: sources that disagree, data that arrives late or never, and a hard rule about what
            may leave.
          </p>
          <Flow data={data} />
          <div className="v1-decisions">
            <h3>Four decisions</h3>
            <dl>
              <div>
                <dt>A quiet day is not a fault.</dt>
                <dd>
                  A scheduled pull that finds nothing new still counts as a run: it proves the pipe
                  is alive. A source is only called stale when its worker stops, not when I do.
                </dd>
              </div>
              <div>
                <dt>The public page can only ask for less.</dt>
                <dd>
                  It reads as an anonymous visitor from views that list their columns one by one.
                  New pages are private until added to an allowlist, so a typo fails closed.
                </dd>
              </div>
              <div>
                <dt>Weather without a location.</dt>
                <dd>
                  Each run shows the weather it was run in, but no route or start point is stored.
                  The worker rounds the start to about 11&nbsp;km, asks for that area&rsquo;s
                  weather, and throws the coordinate away.
                </dd>
              </div>
              <div>
                <dt>One definition of a day.</dt>
                <dd>
                  Everything counts towards the London date it started on. GitHub buckets by UTC and
                  won&rsquo;t be argued with, so a commit at half past midnight in summer belongs to
                  yesterday. The page says so rather than pretending.
                </dd>
              </div>
            </dl>
            <p className="v1-meta">
              Five months, about 490 commits, 34 database migrations, four written decision records.{" "}
              <span className="v1-gap">[RHYS: link the repository here?]</span>
            </p>
          </div>
        </section>

        <section id="output" aria-labelledby="output-h">
          <SectionHead n="03" id="output-h" title="What it is for" />
          <p className="v1-intro">
            A record is only worth keeping if it changes what I do. These are the four questions I
            actually ask it.
          </p>
          <FiveK data={data} />
          <Audit data={data} />
          <Code data={data} />
          <Reading data={data} />
        </section>

        <section id="experiments" aria-labelledby="experiments-h">
          <SectionHead n="04" id="experiments-h" title="Long experiments" />
          <p className="v1-intro">
            I run slow experiments on myself. The ones with data attached have verdicts. One does
            not.
          </p>
          <Experiments data={data} />
        </section>

        <section id="contact" aria-labelledby="contact-h" className="v1-contact">
          <SectionHead n="05" id="contact-h" title="Contact" />
          <p>
            If you work somewhere the job is still done by copying things between inboxes and old
            systems, or you just want to argue about any of the above, write to me.
          </p>
          <p>
            <a className="v1-button" href={CONTACT_HREF}>
              {CONTACT_LABEL}
            </a>
          </p>
        </section>
      </main>
    </div>
  );
}

function SectionHead({ n, id, title }: { n: string; id: string; title: string }) {
  return (
    <h2 id={id} className="v1-h2">
      <span aria-hidden="true">{n}</span>
      {title}
    </h2>
  );
}

// ---------------------------------------------------------------- flow

function Flow({ data }: { data: SiteData }) {
  const weighIns = data.health.filter((h) => h.weightKg !== null).length;
  const firstWeighIn = data.health.find((h) => h.weightKg !== null)?.day;
  const sources = [
    {
      name: "Garmin watch",
      what: "Runs, steps, sleep, heart rate",
      count: `${thousands(data.runs.length)} runs · ${thousands(data.counts.laps)} laps`,
    },
    {
      name: "Hevy",
      what: "Every set in the gym",
      count: `${thousands(data.workouts.length)} workouts · ${thousands(data.counts.sets)} sets`,
    },
    {
      name: "GitHub",
      what: "Two accounts, counted per day",
      count: `${thousands(data.github.length)} days`,
    },
    {
      name: "Goodreads",
      what: "Three shelves of books",
      count: `${data.finished.length} finished · ${data.wantToRead} wanted`,
    },
    {
      name: "Phone",
      what: "Food log, posted with a token",
      count: "one request a day",
    },
    {
      name: "Me",
      what: "Weigh-ins, typed in",
      count: firstWeighIn ? `${thousands(weighIns)} since ${firstWeighIn.slice(0, 4)}` : "none yet",
    },
  ];
  const stages = [
    {
      name: "Workers",
      text: "Scheduled pulls, one per source. Each writes what it fetched and when it last succeeded.",
    },
    {
      name: "Private record",
      text: "Postgres. Every row has an owner, and row-level security on every table checks it.",
    },
    {
      name: "Published views",
      text: "Twelve views, each an allowlist of columns. A day I unpublish drops out of all of them at once.",
    },
    {
      name: "This page",
      text: "Rendered on request from the views, as a stranger would read them.",
    },
  ];
  return (
    <figure className="v1-flow">
      <figcaption>From source to page</figcaption>
      <div className="v1-flow-grid">
        <ul className="v1-sources" aria-label="Sources">
          {sources.map((source) => (
            <li key={source.name}>
              <b>{source.name}</b>
              <span>{source.what}</span>
              <em>{source.count}</em>
            </li>
          ))}
        </ul>
        <ol className="v1-stages" aria-label="Stages">
          {stages.map((stage, index) => (
            <li key={stage.name}>
              <span className="v1-stage-n" aria-hidden="true">
                {index + 1}
              </span>
              <b>{stage.name}</b>
              <span>{stage.text}</span>
            </li>
          ))}
        </ol>
      </div>
    </figure>
  );
}

// ---------------------------------------------------------------- output

function Question({
  title,
  answer,
  children,
}: {
  title: string;
  answer: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <article className="v1-q">
      <div className="v1-q-text">
        <h3>{title}</h3>
        <p>{answer}</p>
      </div>
      <div className="v1-q-chart">{children}</div>
    </article>
  );
}

function FiveK({ data }: { data: SiteData }) {
  const efforts = fiveKEfforts(data.runs);
  const best = fiveKBest(data.runs);
  const first = efforts[0];
  if (!best || !first) {
    return (
      <Question
        title="Am I getting faster?"
        answer="I am chasing a 5 km under 20 minutes, with the Cambridge Half in March 2027. No runs have reached the page yet."
      >
        <p className="v1-empty">No 5 km efforts recorded.</p>
      </Question>
    );
  }
  const gap = Math.round(best.seconds - FIVE_K_TARGET_S);
  const W = 520;
  const H = 250;
  const pad = { l: 44, r: 16, t: 14, b: 26 };
  const t0 = Date.parse(first.day);
  const t1 = Math.max(Date.parse(londonDay(data.now)), t0 + 86_400_000);
  const slow = Math.max(...efforts.map((e) => e.seconds), FIVE_K_TARGET_S + 60);
  const lo = FIVE_K_TARGET_S - 45;
  const x = (day: string) => pad.l + ((Date.parse(day) - t0) / (t1 - t0)) * (W - pad.l - pad.r);
  const y = (s: number) => pad.t + ((slow - s) / (slow - lo)) * (H - pad.t - pad.b);
  const records = efforts.filter((e) => e.record);
  let path = "";
  records.forEach((r, i) => {
    path += i === 0 ? `M${x(r.day)},${y(r.seconds)}` : `H${x(r.day)}V${y(r.seconds)}`;
  });
  path += `H${W - pad.r}`;
  const ticks = [];
  for (let s = Math.ceil(lo / 60) * 60; s <= slow; s += 120) ticks.push(s);

  return (
    <Question
      title="Am I getting faster?"
      answer={
        <>
          My first timed 5 km, on {longDate(first.day)}, took {clockTime(first.seconds)}. The best
          is now <strong>{clockTime(best.seconds)}</strong>, set on {longDate(best.day)}.{" "}
          {gap > 0
            ? `The target is 20:00, so ${gap} seconds remain, and they will be the expensive ones.`
            : "That is under the 20:00 I was chasing."}{" "}
          Next: the Cambridge Half, March 2027.
        </>
      }
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`5 km times from ${clockTime(first.seconds)} down to ${clockTime(best.seconds)}, against a 20 minute target.`}
      >
        {ticks.map((s) => (
          <g key={s}>
            <line className="v1-grid" x1={pad.l} x2={W - pad.r} y1={y(s)} y2={y(s)} />
            <text className="v1-axis" x={pad.l - 8} y={y(s) + 4} textAnchor="end">
              {clockTime(s)}
            </text>
          </g>
        ))}
        <line
          className="v1-target"
          x1={pad.l}
          x2={W - pad.r}
          y1={y(FIVE_K_TARGET_S)}
          y2={y(FIVE_K_TARGET_S)}
        />
        <text className="v1-target-label" x={pad.l + 6} y={y(FIVE_K_TARGET_S) - 6}>
          target 20:00
        </text>
        {efforts.map((e) => (
          <circle
            key={e.day + e.seconds}
            className="v1-effort"
            cx={x(e.day)}
            cy={y(e.seconds)}
            r="3"
          />
        ))}
        <path className="v1-record" d={path} />
        {records.map((r) => (
          <circle key={r.day} className="v1-record-dot" cx={x(r.day)} cy={y(r.seconds)} r="4" />
        ))}
        <text className="v1-axis" x={pad.l} y={H - 6}>
          {shortDate(first.day, true)}
        </text>
        <text className="v1-axis" x={W - pad.r} y={H - 6} textAnchor="end">
          {shortDate(londonDay(data.now), true)}
        </text>
      </svg>
      <p className="v1-key">
        <i className="v1-key-line" /> best so far <i className="v1-key-dot" /> every 5 km effort,
        including the fastest 5 km inside longer runs
      </p>
    </Question>
  );
}

function hitBoth(week: Week): boolean {
  return week.lifts >= LIFTS_PER_WEEK && week.runs >= RUNS_PER_WEEK;
}

function Audit({ data }: { data: SiteData }) {
  const weeks = recentWeeks(data, 26);
  const done = weeks.slice(0, -1);
  const hits = done.filter(hitBoth).length;
  const liftHits = done.filter((w) => w.lifts >= LIFTS_PER_WEEK).length;
  const runHits = done.filter((w) => w.runs >= RUNS_PER_WEEK).length;
  const any = weeks.some((w) => w.lifts + w.runs > 0);
  const cell = 15;
  const gap = 3;
  const col = 24;
  const maxLift = 6;
  const maxRun = 4;
  const W = weeks.length * col;
  const liftH = maxLift * (cell + gap);
  const runTop = liftH + 22;
  const H = runTop + maxRun * (cell + gap) + 18;

  return (
    <Question
      title="Do I do what I say I do?"
      answer={
        any ? (
          <>
            I say I lift four times a week and run twice. Over the last 25 full weeks I managed both
            in <strong>{hits}</strong>. Running is the reliable half: {runHits} weeks at two or
            more, against {liftHits} weeks at four lifts. Claims like that are easy to make and I
            would rather the page checked mine.
          </>
        ) : (
          "I say I lift four times a week and run twice. The page would check that claim week by week, if it had any weeks."
        )
      }
    >
      {any ? (
        <>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label={`Lifts and runs for each of the last 26 weeks. Both targets met in ${hits} of 25 full weeks.`}
          >
            {weeks.map((week, i) => (
              <g key={week.start} transform={`translate(${i * col + 4},0)`}>
                {Array.from({ length: Math.min(week.lifts, maxLift) }, (_, n) => (
                  <rect
                    key={n}
                    className={n < LIFTS_PER_WEEK ? "v1-lift" : "v1-lift v1-extra"}
                    x="0"
                    y={liftH - (n + 1) * (cell + gap)}
                    width={cell}
                    height={cell}
                  />
                ))}
                {Array.from({ length: Math.min(week.runs, maxRun) }, (_, n) => (
                  <rect
                    key={n}
                    className={n < RUNS_PER_WEEK ? "v1-run" : "v1-run v1-extra"}
                    x="0"
                    y={runTop + (maxRun - n - 1) * (cell + gap)}
                    width={cell}
                    height={cell}
                  />
                ))}
                {hitBoth(week) ? (
                  <circle className="v1-hit" cx={cell / 2} cy={H - 6} r="2.5" />
                ) : null}
              </g>
            ))}
            <line
              className="v1-target"
              x1="0"
              x2={W}
              y1={liftH - LIFTS_PER_WEEK * (cell + gap) - 1}
              y2={liftH - LIFTS_PER_WEEK * (cell + gap) - 1}
            />
            <line
              className="v1-target"
              x1="0"
              x2={W}
              y1={runTop + (maxRun - RUNS_PER_WEEK) * (cell + gap) - 2}
              y2={runTop + (maxRun - RUNS_PER_WEEK) * (cell + gap) - 2}
            />
          </svg>
          <p className="v1-key">
            <i className="v1-key-lift" /> lifts, target 4 <i className="v1-key-run" /> runs, target
            2 <i className="v1-key-hit" /> both met. One column a week, {shortDate(weeks[0]!.start)}{" "}
            to now; the last is still in progress.
          </p>
        </>
      ) : (
        <p className="v1-empty">No weeks recorded.</p>
      )}
    </Question>
  );
}

function Code({ data }: { data: SiteData }) {
  const weeks = recentWeeks(data, 26);
  const own = weeks.reduce((sum, w) => sum + w.own, 0);
  const work = weeks.reduce((sum, w) => sum + w.work, 0);
  const max = Math.max(...weeks.map((w) => w.own + w.work), 1);
  const W = weeks.length * 24;
  const H = 150;
  const firstOwn = data.github.find((g) => g.own > 0)?.day;

  return (
    <Question
      title="Where does the building go?"
      answer={
        own + work > 0 ? (
          <>
            {thousands(work)} contributions for the day job in the last 26 weeks and{" "}
            <strong>{thousands(own)}</strong> on my own projects, which
            {firstOwn ? ` since ${longDate(firstOwn, true)}` : ""} has mostly meant this system. For
            work the page holds a daily count and nothing else: no repository names, no commit
            messages. That is a setting, not an omission.
          </>
        ) : (
          "The page counts GitHub contributions for two accounts, the day job and my own, and keeps them apart. Neither has reported yet."
        )
      }
    >
      {own + work > 0 ? (
        <>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label={`Weekly GitHub contributions for 26 weeks: ${work} for work, ${own} on my own projects.`}
          >
            {weeks.map((week, i) => {
              const workH = (week.work / max) * (H - 4);
              const ownH = (week.own / max) * (H - 4);
              return (
                <g key={week.start}>
                  <rect
                    className="v1-work"
                    x={i * 24 + 4}
                    y={H - workH}
                    width="15"
                    height={workH}
                  />
                  <rect
                    className="v1-own"
                    x={i * 24 + 4}
                    y={H - workH - ownH}
                    width="15"
                    height={ownH}
                  />
                </g>
              );
            })}
            <line className="v1-base" x1="0" x2={W} y1={H} y2={H} />
          </svg>
          <p className="v1-key">
            <i className="v1-key-own" /> my own projects <i className="v1-key-work" /> day job.
            Commits, pull requests and issues, per week; busiest week {thousands(max)}.
          </p>
        </>
      ) : (
        <p className="v1-empty">No contributions recorded.</p>
      )}
    </Question>
  );
}

function Reading({ data }: { data: SiteData }) {
  const years = booksByYear(data.finished);
  const max = Math.max(...years.map((y) => y.count), 1);
  const reading = data.reading.map((b) => `${shortTitle(b.title)} (${b.author})`);
  return (
    <Question
      title="What am I feeding it?"
      answer={
        <>
          I get obsessive about how people reach the top, and then hold on or fall: Rome, founders,
          Buffett and Munger, the 1992 Dream Team, Mr Olympia. The shelf agrees.{" "}
          {reading.length > 0 ? (
            <>
              Currently: <strong>{reading.join(" and ")}</strong>.
            </>
          ) : (
            "Nothing on the go at the moment."
          )}
        </>
      }
    >
      {years.length > 0 ? (
        <table className="v1-books">
          <caption>Books finished per year</caption>
          <tbody>
            {years.map((y) => (
              <tr key={y.year}>
                <th scope="row">{y.year}</th>
                <td>
                  <span style={{ width: `${(y.count / max) * 100}%` }} />
                </td>
                <td>{y.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="v1-empty">No finished books recorded.</p>
      )}
    </Question>
  );
}

// ---------------------------------------------------------------- experiments

function Experiments({ data }: { data: SiteData }) {
  const efforts = fiveKEfforts(data.runs);
  const best = fiveKBest(data.runs);
  const firstRun = data.runs[0];
  const half = data.runs.find((r) => r.distanceM >= 21_000 && r.distanceM < 22_000);
  const vo2 = plateau(data.health.map((h) => ({ day: h.day, value: h.vo2Max })));
  const years = booksByYear(data.finished);
  const today = londonDay(data.now);

  const rows: { what: string; since: string; measure: string; verdict: React.ReactNode }[] = [
    {
      what: "Workman keyboard layout, in place of QWERTY",
      since: "Early 2025",
      measure: "Nothing",
      verdict: (
        <>
          Was it worth it? Absolutely no idea. It is the only row here with no data behind it.{" "}
          <span className="v1-gap">[RHYS: typing speed before and after, if you kept either]</span>
        </>
      ),
    },
  ];
  if (firstRun && best && efforts[0]) {
    rows.push({
      what: "Running, from nothing",
      since: shortDate(firstRun.day, true),
      measure: "5 km time",
      verdict: (
        <>
          {clockTime(efforts[0].seconds)} to {clockTime(best.seconds)} in{" "}
          {Math.round(daysBetween(efforts[0].day, best.day) / 7)} weeks.
          {half
            ? ` A half marathon in ${clockTime(half.durationS)} turned up ${Math.round(daysBetween(firstRun.day, half.day) / 7)} weeks in.`
            : ""}
        </>
      ),
    });
  }
  if (vo2) {
    const weeksFlat = Math.round(daysBetween(vo2.since, today) / 7);
    rows.push({
      what: "VO2 max",
      since: shortDate(data.health.find((h) => h.vo2Max !== null)!.day, true),
      measure: "The watch's estimate",
      verdict: (
        <>
          Reads {vo2.value} and has done since {shortDate(vo2.since)}: {weeksFlat} weeks without
          moving, while the 5 km time kept falling. One of the two measures is wrong about me.
        </>
      ),
    });
  }
  if (years.length > 1) {
    rows.push({
      what: "Reading more",
      since: years[0]!.year,
      measure: "Books finished a year",
      verdict: (
        <>
          {years.map((y) => y.count).join(", ")}. Counting them is not the same as having understood
          them.
        </>
      ),
    });
  }

  return (
    <div className="v1-table-wrap">
      <table className="v1-table">
        <thead>
          <tr>
            <th scope="col">Experiment</th>
            <th scope="col">Since</th>
            <th scope="col">Measured by</th>
            <th scope="col">Verdict</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.what}>
              <th scope="row">{row.what}</th>
              <td data-label="Since">{row.since}</td>
              <td data-label="Measured by">{row.measure}</td>
              <td data-label="Verdict">{row.verdict}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
