import type { SupabaseClient, User } from "@supabase/supabase-js";

type AuthClient = Pick<SupabaseClient, "auth">;

/**
 * How far a request has got with signing in. "needs-code" is the right password on an
 * account with an authenticator, before its code: everything private treats it as signed out.
 */
export type SignInState =
  { step: "signed-out" } | { step: "needs-code" } | { step: "signed-in"; user: User };

export function hasAuthenticator(user: User): boolean {
  return (user.factors ?? []).some(({ status }) => status === "verified");
}

export async function readSignInState(supabase: AuthClient): Promise<SignInState> {
  // getUser() revalidates the token with the auth server, unlike getSession() which
  // trusts whatever the cookie says. The list of authenticators must come from here too.
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return { step: "signed-out" };

  if (hasAuthenticator(data.user)) {
    // Read from the token getUser() has just had checked. "aal2" means a code was entered.
    const { data: level } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (level?.currentLevel !== "aal2") return { step: "needs-code" };
  }
  return { step: "signed-in", user: data.user };
}

export type PasswordResult = { error: string | null; needsCode: boolean };

export async function signInWithPassword(
  supabase: AuthClient,
  credentials: { email: string; password: string },
): Promise<PasswordResult> {
  const { error } = await supabase.auth.signInWithPassword(credentials);
  if (error) return { error: error.message, needsCode: false };

  const { step } = await readSignInState(supabase);
  if (step === "signed-out") {
    return { error: "Signing in did not finish. Try again.", needsCode: false };
  }
  return { error: null, needsCode: step === "needs-code" };
}
