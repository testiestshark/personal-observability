// Server-only. The one client the public site reads through (ADR 0002).
import { createClient } from "@supabase/supabase-js";

import { createSupabaseFetch, supabasePublicConfig } from "@/lib/supabase-config.server";

import type { PublishedStepsDay } from "./published-steps";

/**
 * The generated `Database` type covers `public` only, so the `published` schema is
 * described here. The view leaves out days with no reading, so `steps` is never null.
 */
type PublishedDatabase = {
  published: {
    Tables: Record<string, never>;
    Views: {
      daily_steps: { Row: PublishedStepsDay; Relationships: [] };
    };
    Functions: Record<string, never>;
  };
};

/**
 * A Supabase client that is always `anon` and defaults to the `published` schema. It
 * reads no cookies, so what it returns cannot depend on who is asking.
 */
export function createPublishedClient() {
  const { url, publishableKey } = supabasePublicConfig();

  return createClient<PublishedDatabase, "published">(url, publishableKey, {
    db: { schema: "published" },
    global: { fetch: createSupabaseFetch(publishableKey) },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
