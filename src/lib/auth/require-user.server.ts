// Server-only. The one check that a request is signed in; RLS decides whose rows it sees.
// Every server function that reads or writes private data calls it before anything else.
//
// Server functions ship browser RPC stubs, so import this inside the handler, never at
// the top of a `*.functions.ts` module.
import { readSignInState } from "./sign-in-state";
import { createSupabaseRequestClient } from "./supabase-request.server";

/** The signed-in user and a client that acts as them. Throws when nobody is fully signed in. */
export async function requireUser() {
  const supabase = createSupabaseRequestClient();
  const state = await readSignInState(supabase);
  if (state.step !== "signed-in") throw new Error("Not signed in.");
  return { supabase, userId: state.user.id };
}

/** The client `requireUser` hands back, for helpers that take it as an argument. */
export type RequestClient = Awaited<ReturnType<typeof requireUser>>["supabase"];
