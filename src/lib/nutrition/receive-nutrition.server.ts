// Server-only. The site's side of the way in for the phone (#238, ADR 0003). It carries a
// request to the database function `receive_nutrition`, which checks the token and holds
// every rule on days and values. Nothing here knows whether a token is right.
import { createClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/integrations/supabase/types";
import { createSupabaseFetch, supabasePublicConfig } from "@/lib/supabase-config.server";

type Stored = { data: Json; error: { code?: string } | null };
type StoreNutrition = (token: string, days: Json) => PromiseLike<Stored>;

/** What the database answers; see the migration that creates `receive_nutrition`. */
type Verdict =
  | { ok: true; stored: number }
  | { ok: false; reason: "token" | "days" | "day" | "value"; message: string };

/** Calls the database as `anon`: no password, no session and no service-role key. */
export const storeNutrition: StoreNutrition = (token, days) => {
  const { url, publishableKey } = supabasePublicConfig();
  return createClient<Database>(url, publishableKey, {
    global: { fetch: createSupabaseFetch(publishableKey) },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }).rpc("receive_nutrition", { p_token: token, p_days: days });
};

// A Shortcut sees the body far more easily than the status, so `ok` is always in it.
function reply(status: number, body: { ok: true; stored: number } | { ok: false; error: string }) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

async function readDays(request: Request): Promise<Json | undefined> {
  try {
    return (await request.json())?.days;
  } catch {
    return undefined;
  }
}

const VALUES = ["calories_kcal", "protein_g", "carbohydrates_g", "fat_g"] as const;

/**
 * `days` with only dates and numbers left in it; anything else becomes null, which the
 * database refuses. Some text, such as "\u0000", makes Postgres fail before the function runs
 * and log the request around it, and the token is beside it.
 */
function onlyDatesAndNumbers(days: Json): Json {
  if (!Array.isArray(days)) return null;
  // The database takes 10 at most, so 11 is enough for it to refuse a longer list.
  return days.slice(0, 11).map((entry) => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return null;
    const { day } = entry;
    return {
      day: typeof day === "string" && /^[\d-]{10}$/.test(day) ? day : null,
      ...Object.fromEntries(
        VALUES.map((name) => [name, typeof entry[name] === "number" ? entry[name] : null]),
      ),
    };
  });
}

export async function receiveNutrition(
  request: Request,
  store: StoreNutrition = storeNutrition,
): Promise<Response> {
  const token = /^Bearer\s+(\S+)\s*$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return reply(401, { ok: false, error: "No token was sent." });

  const days = await readDays(request);
  if (days === undefined) {
    return reply(400, { ok: false, error: "The request is not JSON with a list of days." });
  }

  let verdict: Verdict | null = null;
  let failure = "no answer";
  try {
    const { data, error } = await store(token, onlyDatesAndNumbers(days));
    verdict = data as Verdict | null;
    if (error) failure = `error ${error.code || "without a code"}`;
  } catch {
    failure = "could not be reached";
  }
  if (!verdict) {
    // Never the error itself: it could quote the request, and the token is in that.
    console.error(`Nutrition was not stored: database ${failure}`);
    return reply(503, { ok: false, error: "The site had a problem, so nutrition was not stored." });
  }

  if (verdict.ok) return reply(200, { ok: true, stored: verdict.stored });
  return reply(verdict.reason === "token" ? 401 : 400, { ok: false, error: verdict.message });
}
