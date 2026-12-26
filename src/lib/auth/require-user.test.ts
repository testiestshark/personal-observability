import { afterEach, describe, expect, it, vi } from "vitest";

import { getGithubMaking, getGithubStatus } from "@/lib/github/github.functions";
import {
  getDailyHealth,
  getFitnessActivitiesForDay,
  getFitnessActivity,
  getGarminSyncStatus,
  getHevySyncStatus,
  getWorkerRun,
} from "@/lib/health/health.functions";
import { getDayPublished, setDayPublished } from "@/lib/public-site/unpublished-days.functions";
import {
  addWeightEntry,
  deleteWeightEntry,
  listMonthWeights,
  listWeightEntries,
} from "@/lib/weight/weight.functions";

import { requireUser } from "./require-user.server";

// The request's Supabase client is the boundary: it needs a live request's cookies and an
// auth server. Its `from` is a spy so a test can see whether any data was asked for.
const { getUser, from } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn() }));
const client = { auth: { getUser }, from };
vi.mock("./supabase-request.server", () => ({ createSupabaseRequestClient: () => client }));

// A server function needs TanStack Start's compiler and runtime. Here it is what the server
// does with one: validate the input, then run the handler.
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

const signedOut = { data: { user: null }, error: null };

afterEach(() => {
  vi.resetAllMocks();
});

describe("requireUser", () => {
  it("gives a signed-in request its user and the client to read as them", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "owner-id" } }, error: null });

    const { supabase, userId } = await requireUser();

    expect(userId).toBe("owner-id");
    expect(supabase).toBe(client);
  });

  it("refuses a signed-out request", async () => {
    getUser.mockResolvedValue(signedOut);

    await expect(requireUser()).rejects.toThrow("Not signed in.");
  });

  it("refuses a request whose session the auth server rejects", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: new Error("invalid JWT") });

    await expect(requireUser()).rejects.toThrow("Not signed in.");
  });
});

describe("private server functions, signed out", () => {
  const day = "2026-06-01";
  const id = "3f2b8c1e-6d4a-4b7e-9c55-0a1b2c3d4e5f";

  it.each<[string, () => Promise<unknown>]>([
    ["getGithubMaking", () => getGithubMaking({ data: { day } })],
    ["getGithubStatus", () => getGithubStatus()],
    ["getDailyHealth", () => getDailyHealth({ data: { day } })],
    ["getFitnessActivitiesForDay", () => getFitnessActivitiesForDay({ data: { day } })],
    ["getFitnessActivity", () => getFitnessActivity({ data: { id } })],
    ["getGarminSyncStatus", () => getGarminSyncStatus()],
    ["getHevySyncStatus", () => getHevySyncStatus()],
    ["getWorkerRun", () => getWorkerRun({ data: { source: "garmin" } })],
    ["getDayPublished", () => getDayPublished({ data: { day } })],
    ["setDayPublished", () => setDayPublished({ data: { day, published: false } })],
    ["listWeightEntries", () => listWeightEntries()],
    ["listMonthWeights", () => listMonthWeights({ data: { month: "2026-06" } })],
    ["addWeightEntry", () => addWeightEntry({ data: { weight: 80, day } })],
    ["deleteWeightEntry", () => deleteWeightEntry({ data: { id } })],
  ])("%s refuses and reads nothing", async (_name, call) => {
    getUser.mockResolvedValue(signedOut);

    await expect(call()).rejects.toThrow("Not signed in.");
    expect(from).not.toHaveBeenCalled();
  });
});
