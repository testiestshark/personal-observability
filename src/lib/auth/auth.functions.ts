// Server functions for authentication. This module ships RPC stubs to the client
// bundle, so the server-only Supabase client is imported dynamically inside each
// handler rather than at the top level.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type { AuthenticatorSetup, CodeResult } from "./authenticator";
import { endSession, SIGN_OUT_SCOPES, type SignOutResult, type SignOutScope } from "./end-session";
import type { PasswordResult, SignInState } from "./sign-in-state";
import { SIGNUP_CLOSED_MESSAGE, SIGNUP_ENABLED } from "./signup-policy";

export type AuthUser = {
  id: string;
  email: string | null;
  hasAuthenticator: boolean;
};

const credentialsSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters."),
});

export type Credentials = z.infer<typeof credentialsSchema>;

/**
 * Resolve the signed-in user, or null. Null also while the authenticator code is still
 * to come. Safe to call on every render.
 */
export const getCurrentUser = createServerFn({ method: "GET" }).handler(
  async (): Promise<AuthUser | null> => {
    const { createSupabaseRequestClient } = await import("./supabase-request.server");
    const { hasAuthenticator, readSignInState } = await import("./sign-in-state");
    const state = await readSignInState(createSupabaseRequestClient());
    if (state.step !== "signed-in") return null;

    const { user } = state;
    return { id: user.id, email: user.email ?? null, hasAuthenticator: hasAuthenticator(user) };
  },
);

/** Which form the login page opens on: a sign-in left at the code step resumes there. */
export const getSignInStep = createServerFn({ method: "GET" }).handler(
  async (): Promise<SignInState["step"]> => {
    const { createSupabaseRequestClient } = await import("./supabase-request.server");
    const { readSignInState } = await import("./sign-in-state");
    return (await readSignInState(createSupabaseRequestClient())).step;
  },
);

export const signIn = createServerFn({ method: "POST" })
  .validator((data: Credentials) => credentialsSchema.parse(data))
  .handler(async ({ data }): Promise<PasswordResult> => {
    const { createSupabaseRequestClient } = await import("./supabase-request.server");
    const { signInWithPassword } = await import("./sign-in-state");
    return signInWithPassword(createSupabaseRequestClient(), data);
  });

const codeSchema = z.object({ code: z.string().max(20) });

/** The second half of signing in, for an account with an authenticator. */
export const submitSignInCode = createServerFn({ method: "POST" })
  .validator((data: { code: string }) => codeSchema.parse(data))
  .handler(async ({ data }): Promise<CodeResult> => {
    const { createSupabaseRequestClient } = await import("./supabase-request.server");
    const { finishSignIn } = await import("./authenticator");
    return finishSignIn(createSupabaseRequestClient(), data.code);
  });

export const startAuthenticator = createServerFn({ method: "POST" }).handler(
  async (): Promise<AuthenticatorSetup> => {
    const { requireUser } = await import("./require-user.server");
    const { supabase } = await requireUser();
    const { startAuthenticatorSetup } = await import("./authenticator");
    return startAuthenticatorSetup(supabase);
  },
);

export const confirmAuthenticator = createServerFn({ method: "POST" })
  .validator((data: { code: string }) => codeSchema.parse(data))
  .handler(async ({ data }): Promise<CodeResult> => {
    const { requireUser } = await import("./require-user.server");
    const { supabase } = await requireUser();
    const { confirmAuthenticatorSetup } = await import("./authenticator");
    return confirmAuthenticatorSetup(supabase, data.code);
  });

export type LocalDevInfo = {
  /** Whether the one-tap dev sign-in will work. */
  devLogin: boolean;
  /** The branch `bun run local` is serving, for the on-screen badge. */
  branch: string | null;
};

async function readDevLogin() {
  // Statically false in a production build, so the bundler drops everything below
  // and no hosted deployment can perform a dev sign-in whatever its environment.
  if (!import.meta.env.DEV) return null;

  const { resolveDevLogin } = await import("./dev-login");
  return resolveDevLogin({
    supabaseUrl: process.env["SUPABASE_URL"] || import.meta.env["VITE_SUPABASE_URL"],
    email: process.env["DEV_LOGIN_EMAIL"],
    password: process.env["DEV_LOGIN_PASSWORD"],
  });
}

/** What `bun run local` set up for this server. All-off everywhere else. */
export const getLocalDevInfo = createServerFn({ method: "GET" }).handler(
  async (): Promise<LocalDevInfo> => {
    const devLogin = await readDevLogin();
    return {
      devLogin: devLogin !== null,
      branch: devLogin ? (process.env["LOCAL_DEV_BRANCH"] ?? null) : null,
    };
  },
);

/** Sign in as the local dev account, through the same call as the real form. */
export const signInAsDev = createServerFn({ method: "POST" }).handler(
  async (): Promise<PasswordResult> => {
    const devLogin = await readDevLogin();
    if (!devLogin) {
      const { DEV_LOGIN_UNAVAILABLE_MESSAGE } = await import("./dev-login");
      return { error: DEV_LOGIN_UNAVAILABLE_MESSAGE, needsCode: false };
    }

    const { createSupabaseRequestClient } = await import("./supabase-request.server");
    const { signInWithPassword } = await import("./sign-in-state");
    return signInWithPassword(createSupabaseRequestClient(), devLogin);
  },
);

export const signUp = createServerFn({ method: "POST" })
  .validator((data: Credentials) => credentialsSchema.parse(data))
  .handler(async ({ data }): Promise<{ error: string | null; needsEmailConfirmation: boolean }> => {
    // Refuse before touching Supabase. Hiding the UI alone would not close signup:
    // this handler is a POST endpoint that anyone can call directly.
    if (!SIGNUP_ENABLED) {
      return { error: SIGNUP_CLOSED_MESSAGE, needsEmailConfirmation: false };
    }

    const { createSupabaseRequestClient } = await import("./supabase-request.server");
    const supabase = createSupabaseRequestClient();

    const { data: result, error } = await supabase.auth.signUp({
      email: data.email,
      password: data.password,
    });

    if (error) return { error: error.message, needsEmailConfirmation: false };

    // With email confirmations on, signUp succeeds but returns no session —
    // the account is not usable until the emailed link is followed.
    return { error: null, needsEmailConfirmation: result.session === null };
  });

export const signOut = createServerFn({ method: "POST" })
  .validator((data: { scope: SignOutScope }) =>
    z.object({ scope: z.enum(SIGN_OUT_SCOPES) }).parse(data),
  )
  .handler(async ({ data }): Promise<SignOutResult> => {
    const { createSupabaseRequestClient } = await import("./supabase-request.server");
    return endSession(createSupabaseRequestClient(), data.scope);
  });
