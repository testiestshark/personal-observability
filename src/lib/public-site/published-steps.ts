/** One Local day of the published owner's steps. */
export type PublishedSteps = { day: string; steps: number };

/**
 * The generated `Database` type covers `public` only, so the `published` schema is
 * described here. The view leaves out days with no reading, so `steps` is never null.
 */
export type PublishedDatabase = {
  published: {
    Tables: Record<string, never>;
    Views: {
      daily_steps: { Row: PublishedSteps; Relationships: [] };
    };
    Functions: Record<string, never>;
  };
};

/** How many of the most recent days with steps the public page lists. */
export const PUBLISHED_STEPS_DAYS = 30;
