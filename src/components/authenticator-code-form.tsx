import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CodeResult } from "@/lib/auth/authenticator";

/** Asks for the six-digit code. `onSubmit` also does whatever follows a right one. */
export function AuthenticatorCodeForm({
  submitLabel,
  onSubmit,
}: {
  submitLabel: string;
  onSubmit: (code: string) => Promise<CodeResult>;
}) {
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const result = await onSubmit(code);
      setError(result.error);
      if (result.error) setCode("");
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="authenticator-code">Six-digit code</Label>
        <Input
          id="authenticator-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          // Room for the space apps show in the middle.
          maxLength={7}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          disabled={pending}
        />
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Checking…" : submitLabel}
      </Button>
    </form>
  );
}
