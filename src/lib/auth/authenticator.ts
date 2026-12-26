// Setting up an authenticator app, and checking the codes it shows.
import type { AuthError, SupabaseClient } from "@supabase/supabase-js";

import { readSignInState } from "./sign-in-state";

type AuthClient = Pick<SupabaseClient, "auth">;

export type AuthenticatorSetup =
  | { error: string }
  | {
      error: null;
      /** An SVG image as a data URL. */
      qrCode: string;
      setupKey: string;
    };

export type CodeResult = { error: string | null };

const START_FAILED = "Could not start the setup. Try again.";

/** Begin a setup, discarding any earlier one that was never confirmed. */
export async function startAuthenticatorSetup(supabase: AuthClient): Promise<AuthenticatorSetup> {
  const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
  if (listError) return { error: START_FAILED };
  if (factors.all.some(({ status }) => status === "verified")) {
    return { error: "An authenticator is already set up. Reload this page." };
  }

  // The setup key is only ever shown once, so an abandoned setup cannot be resumed.
  for (const { id } of factors.all) {
    const { error } = await supabase.auth.mfa.unenroll({ factorId: id });
    if (error) return { error: START_FAILED };
  }

  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    issuer: "Personal Observability",
  });
  if (error) return { error: START_FAILED };
  return { error: null, qrCode: data.totp.qr_code, setupKey: data.totp.secret };
}

/** Finish a setup. From here on, every new sign-in needs a code. */
export async function confirmAuthenticatorSetup(
  supabase: AuthClient,
  code: string,
): Promise<CodeResult> {
  return checkCode(supabase, code, "unverified");
}

/** Finish a sign-in whose password was right. */
export async function finishSignIn(supabase: AuthClient, code: string): Promise<CodeResult> {
  const { step } = await readSignInState(supabase);
  if (step === "signed-in") return { error: null };
  if (step === "signed-out") {
    return { error: "This sign-in has ended. Start again with your password." };
  }
  return checkCode(supabase, code, "verified");
}

async function checkCode(
  supabase: AuthClient,
  typed: string,
  status: "verified" | "unverified",
): Promise<CodeResult> {
  // Authenticator apps show the code as "123 456".
  const code = typed.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { error: "Enter the six digits from your authenticator app." };

  const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
  if (listError) return { error: CHECK_FAILED };
  const factor = factors.all.find((each) => each.factor_type === "totp" && each.status === status);
  if (!factor) return { error: "There is no authenticator to check this against. Start again." };

  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
  return { error: error ? codeErrorMessage(error) : null };
}

const CHECK_FAILED = "Could not check the code. Try again.";

function codeErrorMessage(error: AuthError): string {
  if (error.code === "mfa_verification_failed") {
    return "That code is not right. Enter the one your app shows now.";
  }
  if (error.status === 429) return "Too many tries. Wait a minute, then try again.";
  return CHECK_FAILED;
}
