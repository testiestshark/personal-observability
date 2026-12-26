import { useState } from "react";

import { AuthenticatorCodeForm } from "@/components/authenticator-code-form";
import { Button } from "@/components/ui/button";
import type { AuthenticatorSetup as Setup, CodeResult } from "@/lib/auth/authenticator";

/** The Settings section. Once set up there is deliberately no way to remove it here. */
export function AuthenticatorSetup({
  isSetUp,
  onStart,
  onConfirm,
}: {
  isSetUp: boolean;
  onStart: () => Promise<Setup>;
  onConfirm: (code: string) => Promise<CodeResult>;
}) {
  const [setup, setSetup] = useState<Extract<Setup, { error: null }> | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleStart() {
    setPending(true);
    setError(null);
    try {
      const result = await onStart();
      if (result.error === null) setSetup(result);
      else setError(result.error);
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <h2 className="text-sm font-medium">Authenticator</h2>
      {isSetUp ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Set up. Every new sign-in asks for a code from your authenticator app.
        </p>
      ) : (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            Ask for a code from an authenticator app, as well as the password, at every new sign-in.
            Your other devices will have to sign in again.
          </p>
          {setup ? (
            <div className="mt-4 grid max-w-sm gap-4">
              <p className="text-sm">Scan this with your authenticator app.</p>
              {/* White behind it in both themes: the image has no background of its own. */}
              <img
                src={setup.qrCode}
                alt="QR code for your authenticator app"
                className="size-48 rounded-lg bg-white p-3"
              />
              <div>
                <p className="text-sm">
                  Or enter this setup key. Save it in your password manager: it is not shown again.
                </p>
                <code className="mt-2 block rounded-lg bg-muted p-3 text-sm break-all select-all">
                  {setup.setupKey}
                </code>
              </div>
              <AuthenticatorCodeForm submitLabel="Confirm" onSubmit={onConfirm} />
            </div>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={handleStart}
              disabled={pending}
            >
              {pending ? "Starting…" : "Set up authenticator"}
            </Button>
          )}
          {error ? (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
