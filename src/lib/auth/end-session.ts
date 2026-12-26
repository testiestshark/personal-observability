import type { SupabaseClient } from "@supabase/supabase-js";

export const SIGN_OUT_SCOPES = ["this-device", "everywhere"] as const;

export type SignOutScope = (typeof SIGN_OUT_SCOPES)[number];

export type SignOutResult = { error: string | null };

/** End this device's session, or every session the owner has. */
export async function endSession(
  supabase: Pick<SupabaseClient, "auth">,
  scope: SignOutScope,
): Promise<SignOutResult> {
  if (scope === "this-device") {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    return { error: error ? "Signing out did not finish. Try again." : null };
  }

  // Supabase's signOut reports success when this device's own session has already
  // ended, although it then ends no others. So check that the session is live first.
  const { error: sessionError } = await supabase.auth.getUser();
  const { error } = sessionError
    ? { error: sessionError }
    : await supabase.auth.signOut({ scope: "global" });

  return {
    error: error
      ? "Could not sign out everywhere, so other devices may still be signed in. Reload this page, sign in again if asked, and retry."
      : null,
  };
}
