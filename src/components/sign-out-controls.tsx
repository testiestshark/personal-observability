import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { SignOutResult, SignOutScope } from "@/lib/auth/end-session";

export function SignOutControls({
  onSignOut,
}: {
  onSignOut: (scope: SignOutScope) => Promise<SignOutResult>;
}) {
  const [pending, setPending] = useState<SignOutScope | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSignOut(scope: SignOutScope) {
    setPending(scope);
    setError(null);
    try {
      setError((await onSignOut(scope)).error);
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => handleSignOut("this-device")}
          disabled={pending !== null}
        >
          {pending === "this-device" ? "Signing out…" : "Sign out"}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => handleSignOut("everywhere")}
          disabled={pending !== null}
        >
          {pending === "everywhere" ? "Signing out everywhere…" : "Sign out everywhere"}
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Sign out is for this device only. If you have lost a device, sign out everywhere: it ends
        every session, though another device may keep access for up to an hour.
      </p>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
