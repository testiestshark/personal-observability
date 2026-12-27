import { afterEach, describe, expect, it, vi } from "vitest";

import { receiveNutrition } from "./receive-nutrition.server";

// The database holds the rules on days and values, and scripts/verify-nutrition.sql tests
// them there. These tests cover what the site adds: reading the request, and an answer a
// Shortcut can read whatever happens.
const TOKEN = "a-secret-token";
const DAYS = [
  { day: "2026-12-27", calories_kcal: 2000, protein_g: 150, carbohydrates_g: 200, fat_g: 60 },
];

function post(body: string, authorization: string | null = `Bearer ${TOKEN}`) {
  return new Request("https://example.test/api/nutrition", {
    method: "POST",
    body,
    headers: authorization === null ? {} : { Authorization: authorization },
  });
}

async function answer(request: Request, store = vi.fn()) {
  const response = await receiveNutrition(request, store);
  return { status: response.status, body: await response.json(), store, response };
}

afterEach(() => vi.restoreAllMocks());

describe("receiveNutrition", () => {
  it("hands the token and days to the database and says how many were stored", async () => {
    const store = vi.fn().mockResolvedValue({ data: { ok: true, stored: 1 }, error: null });

    const { status, body, response } = await answer(post(JSON.stringify({ days: DAYS })), store);

    expect(store).toHaveBeenCalledWith(TOKEN, DAYS);
    expect(status).toBe(200);
    expect(body).toEqual({ ok: true, stored: 1 });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("reads the word Bearer in any case, and ignores space around a pasted token", async () => {
    const store = vi.fn().mockResolvedValue({ data: { ok: true, stored: 1 }, error: null });

    await answer(post(JSON.stringify({ days: DAYS }), `bearer   ${TOKEN} `), store);

    expect(store).toHaveBeenCalledWith(TOKEN, DAYS);
  });

  // Postgres cannot read "\u0000" or half a surrogate pair, and logs the text around it when it
  // fails: the token is next to the days, so they must never reach it.
  it.each([
    ["days that are text", "\u0000", null],
    ["a day", [{ ...DAYS[0], day: "\u0000" }], [{ ...DAYS[0], day: null }]],
    ["a value", [{ ...DAYS[0], fat_g: "\ud800" }], [{ ...DAYS[0], fat_g: null }]],
    ["another field", [{ ...DAYS[0], "\u0000": "\u0000" }], DAYS],
    ["an entry that is text", ["\u0000"], [null]],
    ["a list too long to let in", Array(5000).fill(DAYS[0]), Array(11).fill(DAYS[0])],
  ])("passes on nothing but dates and numbers from %s", async (_, days, passedOn) => {
    const store = vi
      .fn()
      .mockResolvedValue({ data: { ok: false, reason: "day", message: "No." }, error: null });

    await answer(post(JSON.stringify({ days })), store);

    expect(store).toHaveBeenCalledWith(TOKEN, passedOn);
  });

  it.each([null, "", "Bearer", "Bearer ", TOKEN, `Basic ${TOKEN}`])(
    "refuses the Authorization header %j without asking the database",
    async (authorization) => {
      const { status, body, store } = await answer(
        post(JSON.stringify({ days: DAYS }), authorization),
      );

      expect(status).toBe(401);
      expect(body).toEqual({ ok: false, error: expect.stringContaining("token") });
      expect(store).not.toHaveBeenCalled();
    },
  );

  it.each(["", "not json", "null", "[]", "7", "{}"])(
    "refuses the body %j without asking the database",
    async (text) => {
      const { status, body, store } = await answer(post(text));

      expect(status).toBe(400);
      expect(body).toEqual({ ok: false, error: expect.stringContaining("days") });
      expect(store).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["token", 401],
    ["days", 400],
    ["day", 400],
    ["value", 400],
  ])("passes on why the database refused: %s", async (reason, expected) => {
    const store = vi
      .fn()
      .mockResolvedValue({ data: { ok: false, reason, message: "Because." }, error: null });

    const { status, body } = await answer(post(JSON.stringify({ days: DAYS })), store);

    expect(status).toBe(expected);
    expect(body).toEqual({ ok: false, error: "Because." });
  });

  it.each([
    [
      "answers with an error",
      () => Promise.resolve({ data: null, error: { code: "X1", message: `bad ${TOKEN}` } }),
    ],
    ["cannot be reached", () => Promise.reject(new Error(`fetch failed ${TOKEN}`))],
    ["answers with something else", () => Promise.resolve({ data: null, error: null })],
  ])("says nothing was stored when the database %s, and logs no token", async (_, store) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const { status, body } = await answer(post(JSON.stringify({ days: DAYS })), vi.fn(store));

    expect(status).toBe(503);
    expect(body).toEqual({ ok: false, error: expect.stringContaining("not stored") });
    expect(log).toHaveBeenCalledOnce();
    expect(JSON.stringify([log.mock.calls, body])).not.toContain(TOKEN);
  });
});
