import { useState } from "react";

import { Switch } from "@/components/ui/switch";

/**
 * The switch that hides one Local day from the public site, or republishes it.
 * `published` is null when it could not be read. `onChange` returns an error message, or
 * null once the change is stored and `published` is up to date.
 */
export function DayPublishing({
  day,
  published,
  onChange,
}: {
  day: string;
  published: boolean | null;
  onChange: (day: string, published: boolean) => Promise<string | null>;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleChange(next: boolean) {
    setPending(true);
    setError(null);
    try {
      setError(await onChange(day, next));
    } catch {
      setError("Could not change this day. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="mb-5 rounded-2xl border border-border bg-card px-5 py-4">
      {published === null ? (
        <p className="text-sm text-muted-foreground">
          Can't tell whether this day is published right now.
        </p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="day-published" className="text-sm font-medium text-foreground">
              Show this day on the public site
            </label>
            <Switch
              id="day-published"
              checked={published}
              disabled={pending}
              onCheckedChange={handleChange}
            />
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {published
              ? "Turning this off hides the whole day. Your own record keeps it."
              : "Hidden. The public page can take a few minutes to catch up."}
          </p>
        </>
      )}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  );
}
