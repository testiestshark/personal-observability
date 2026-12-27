import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Route } from "./integrations";

// The request's Supabase client is the boundary, as in require-user.test.ts. This one holds
// rows and answers the few query steps the page's server functions use.
type Row = Record<string, unknown>;
const { tables } = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]> }));

function query(rows: Row[]) {
  return {
    select: () => query(rows),
    eq: (column: string, value: unknown) => query(rows.filter((row) => row[column] === value)),
    // Stable, so rows that tie keep their stored order.
    order: (column: string, { ascending = true }: { ascending?: boolean } = {}) =>
      query(
        [...rows].sort(
          (a, b) => String(a[column]).localeCompare(String(b[column])) * (ascending ? 1 : -1),
        ),
      ),
    limit: (count: number) => query(rows.slice(0, count)),
    maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
  };
}

vi.mock("@/lib/auth/supabase-request.server", () => ({
  createSupabaseRequestClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "owner-id" } }, error: null }) },
    from: (table: string) => query(tables[table] ?? []),
  }),
}));

// GitHub has its own status logic, tested in making.test.ts.
vi.mock("@/lib/github/github.functions", () => ({
  getGithubStatus: async () => ({ accounts: [], contributions: [] }),
}));

vi.mock("@tanstack/react-start", () => {
  type Validate = (data: unknown) => unknown;
  const serverFn = (validate: Validate = (data) => data) => ({
    validator: serverFn,
    inputValidator: serverFn,
    handler: (run: (ctx: { data: unknown }) => unknown) => async (options?: { data: unknown }) =>
      run({ data: validate(options?.data) }),
  });
  return { createServerFn: () => serverFn() };
});

const run = (source: string, last_succeeded_at: string) => ({
  user_id: "owner-id",
  source,
  last_succeeded_at,
});
const garminDay = (day: string, synced_at: string) => ({
  user_id: "owner-id",
  source: "garmin",
  day,
  synced_at,
});

async function renderPage() {
  const load = Route.options.loader as unknown as () => Promise<never>;
  vi.spyOn(Route, "useLoaderData").mockReturnValue(await load());
  const Page = Route.options.component as React.ComponentType;
  render(<Page />);
}

const rowFor = (label: string) => screen.getByText(label).parentElement;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T14:30:00Z") });
  for (const table of Object.keys(tables)) delete tables[table];
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Sources page", () => {
  it("shows Garmin as Stale after Failed runs that still stored fresh daily rows (#193)", async () => {
    tables["sync_runs"] = [run("garmin", "2026-12-26T08:08:00Z")];
    tables["daily_health_metrics"] = [garminDay("2026-12-26", "2026-12-26T14:08:00Z")];

    await renderPage();

    expect(rowFor("Garmin health & activities")).toHaveTextContent("Stale · last ran 6h ago");
    expect(screen.getByText(/no recent successful sync; latest Garmin day/)).toBeInTheDocument();
  });

  it("names the newest Garmin day when one run stored several with the same time", async () => {
    const syncedAt = "2026-12-26T14:08:00Z";
    tables["sync_runs"] = [run("garmin", syncedAt)];
    tables["daily_health_metrics"] = ["2026-12-24", "2026-12-26", "2026-12-25"].map((day) =>
      garminDay(day, syncedAt),
    );

    await renderPage();

    expect(screen.getByText(/sync is active; latest Garmin day is 2026-12-26/)).toBeInTheDocument();
  });

  it("shows when Hevy last synced, or that it is Stale", async () => {
    tables["sync_runs"] = [run("hevy", "2026-12-26T14:17:00Z")];
    await renderPage();
    expect(rowFor("Hevy workouts")).toHaveTextContent(/Last synced .*14:17/);

    cleanup();
    tables["sync_runs"] = [run("hevy", "2026-12-24T14:17:00Z")];
    await renderPage();
    expect(rowFor("Hevy workouts")).toHaveTextContent("Stale · last ran 2d ago");
  });

  it("shows when Goodreads last synced, or that it is Stale past 3 hours (#222)", async () => {
    tables["sync_runs"] = [run("goodreads", "2026-12-26T14:27:00Z")];
    await renderPage();
    expect(rowFor("Goodreads reading")).toHaveTextContent(/Last synced .*14:27/);

    cleanup();
    tables["sync_runs"] = [run("goodreads", "2026-12-26T11:27:00Z")];
    await renderPage();
    expect(rowFor("Goodreads reading")).toHaveTextContent("Stale · last ran 3h ago");
  });

  it("does not ask for setup when Garmin has stored days but every run Failed", async () => {
    tables["daily_health_metrics"] = [garminDay("2026-12-26", "2026-12-26T14:08:00Z")];

    await renderPage();

    expect(rowFor("Garmin health & activities")).toHaveTextContent("Stale · never ran");
    expect(screen.getByText(/latest Garmin day is 2026-12-26/)).toBeInTheDocument();
  });

  it("asks for setup when Garmin has no run and no data", async () => {
    await renderPage();

    expect(screen.getByText(/one-time Garmin setup/)).toBeInTheDocument();
  });
});
