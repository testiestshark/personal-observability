// Server-only. The one client the public site reads through (ADR 0002).
import { createClient } from "@supabase/supabase-js";

import { createSupabaseFetch, supabasePublicConfig } from "@/lib/supabase-config.server";

import type { PublishedDatabase } from "./published-steps";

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
