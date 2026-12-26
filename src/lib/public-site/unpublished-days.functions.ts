// The owner's side of publishing: which Local days are hidden from the public site. These
// run as the signed-in owner, unlike the public reads beside them.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const daySchema = z.string().date();
const changeSchema = z.object({ day: daySchema, published: z.boolean() });

/**
 * Whether a Local day is on the public site, or null when that cannot be read: the day
 * view then says so rather than failing, and never guesses.
 */
export const getDayPublished = createServerFn({ method: "GET" })
  .validator((data: { day: string }) => ({ day: daySchema.parse(data.day) }))
  .handler(async ({ data }): Promise<boolean | null> => {
    const { requireUser } = await import("@/lib/auth/require-user.server");
    const { supabase, userId } = await requireUser();
    const { data: row, error } = await supabase
      .from("unpublished_days")
      .select("day")
      .eq("user_id", userId)
      .eq("day", data.day)
      .maybeSingle();

    if (error) {
      console.error("Could not read whether a day is published:", error.message);
      return null;
    }
    return row === null;
  });

/** Hide a Local day from the public site, or republish it. Repeating either is harmless. */
export const setDayPublished = createServerFn({ method: "POST" })
  .validator((data: { day: string; published: boolean }) => changeSchema.parse(data))
  .handler(async ({ data: { day, published } }): Promise<{ error: string | null }> => {
    const { requireUser } = await import("@/lib/auth/require-user.server");
    const { supabase, userId } = await requireUser();
    const days = supabase.from("unpublished_days");

    const { error } = published
      ? await days.delete().eq("user_id", userId).eq("day", day)
      : await days.upsert(
          { user_id: userId, day },
          { onConflict: "user_id,day", ignoreDuplicates: true },
        );

    return { error: error ? error.message : null };
  });
