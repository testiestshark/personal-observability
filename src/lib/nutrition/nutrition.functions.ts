import { createServerFn } from "@tanstack/react-start";

/** When the phone last delivered nutrition, for any day, or null if it never has. */
export const getNutritionReceivedAt = createServerFn({ method: "GET" }).handler(
  async (): Promise<string | null> => {
    const { requireUser } = await import("@/lib/auth/require-user.server");
    const { supabase, userId } = await requireUser();
    const { data: row, error } = await supabase
      .from("daily_nutrition")
      .select("received_at")
      .eq("user_id", userId)
      .order("received_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw new Error(error.message);
    return row?.received_at ?? null;
  },
);
