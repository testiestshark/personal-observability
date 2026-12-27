import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearTables, tables } from "@/test/fake-tables";

import { Route } from "./integrations";

// The request's Supabase client is the boundary, as in require-user.test.ts.
vi.mock("@/lib/auth/supabase-request.server", () => import("@/test/fake-tables"));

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
  clearTables();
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

  it("shows when the phone last delivered nutrition, whichever day it was for (#239)", async () => {
    tables["daily_nutrition"] = [
      { user_id: "owner-id", day: "2026-12-24", received_at: "2026-12-26T14:05:00Z" },
      { user_id: "owner-id", day: "2026-12-25", received_at: "2026-12-26T09:00:00Z" },
    ];

    await renderPage();

    expect(rowFor("Nutrition from the phone")).toHaveTextContent(/Last received .*14:05/);
  });

  it("never calls nutrition Stale, however long the phone has been quiet (#239)", async () => {
    tables["daily_nutrition"] = [
      { user_id: "owner-id", day: "2026-11-01", received_at: "2026-11-01T14:05:00Z" },
    ];

    await renderPage();

    expect(rowFor("Nutrition from the phone")).toHaveTextContent(/Last received .*Nov/);
    expect(rowFor("Nutrition from the phone")).not.toHaveTextContent("Stale");
  });

  it("says when the phone has never delivered nutrition", async () => {
    await renderPage();

    expect(rowFor("Nutrition from the phone")).toHaveTextContent("Nothing received yet");
  });
});
