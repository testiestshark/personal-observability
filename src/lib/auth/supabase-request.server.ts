// Server-only. Request-scoped Supabase client whose auth session lives in cookies
// rather than localStorage, so SSR loaders and top-level browser navigations
// (e.g. an OAuth/App-installation callback) can both see who the user is.
//
// The generated client in @/integrations/supabase/client.ts stores its session in
// localStorage, which is invisible to the server. That client is unused by app
// code; this module is the one auth actually runs on.
import { createServerClient } from "@supabase/ssr";
import { getCookies, setCookie, setResponseHeader } from "@tanstack/react-start/server";

import type { Database } from "@/integrations/supabase/types";
import { createSupabaseFetch, supabasePublicConfig } from "@/lib/supabase-config.server";

import { sessionCookieOptions, withUnchangedChunks } from "./session-cookies";

/**
 * Build a Supabase client bound to the current request's cookies.
 *
 * Must be called once per request — never cached in a module-level variable, or
 * one visitor's session would leak into another's render.
 */
export function createSupabaseRequestClient() {
  const { url, publishableKey } = supabasePublicConfig();

  return createServerClient<Database>(url, publishableKey, {
    global: { fetch: createSupabaseFetch(publishableKey) },
    cookies: {
      getAll() {
        return Object.entries(getCookies()).map(([name, value]) => ({ name, value }));
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value, options } of withUnchangedChunks(cookiesToSet, getCookies())) {
          setCookie(
            name,
            value,
            sessionCookieOptions({ supabaseUrl: url, requestedMaxAge: options.maxAge }),
          );
        }
        // Supabase asks us to mark responses that set auth cookies as uncacheable,
        // so a CDN can never serve one user's session token to somebody else.
        for (const [name, value] of Object.entries(headers)) {
          setResponseHeader(name as Parameters<typeof setResponseHeader>[0], value);
        }
      },
    },
  });
}
