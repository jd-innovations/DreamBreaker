import { supabase } from "./supabase";
import type { SignupSubmission } from "./recruitment";
import type { PublicSignup, StateSignups } from "./tour-data";

const SERIES = "skinny-singles";

export type SignupBoard = { counts: StateSignups[]; recent: PublicSignup[] };

/** Real sign-ups from PickleballApp: counts by state and the opt-in public list. */
export async function fetchSignupBoard(): Promise<SignupBoard | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("tour_signup_board", { p_series: SERIES });
  if (error || !data) return null;
  const board = data as SignupBoard;
  return { counts: board.counts ?? [], recent: board.recent ?? [] };
}

const MESSAGES: Record<string, string> = {
  invalid_name: "Please enter your full name.",
  invalid_email: "Please enter a valid email address.",
  invalid_city: "Please enter your city.",
  invalid_state: "Please choose your state.",
  invalid_notes: "Notes can be up to 1,000 characters.",
  invalid_roles: "Choose at least one role.",
  rate_limited: "Too many sign-ups from this network. Please try again in an hour.",
};

/** Saves a sign-up. Returns null on success, or a message to show the person. */
export async function submitSignup(
  submission: SignupSubmission & { showPublic: boolean; website: string },
): Promise<string | null> {
  if (!supabase) return "Sign-ups aren't connected yet. Please try again later.";
  const { error } = await supabase.rpc("tour_signup_submit", {
    p_name: submission.name,
    p_email: submission.email,
    p_city: submission.city,
    p_state: submission.state,
    p_roles: submission.roles,
    p_notes: submission.notes,
    p_show_public: submission.showPublic,
    p_website: submission.website,
    p_series: SERIES,
  });
  if (!error) return null;
  const key = Object.keys(MESSAGES).find((k) => error.message.includes(k));
  return (key && MESSAGES[key]) || "Something went wrong saving your sign-up. Please try again.";
}
