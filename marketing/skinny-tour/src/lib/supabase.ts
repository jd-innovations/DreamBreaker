import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// PickleballApp's public Supabase address and anon key (both safe to ship to the
// browser: every table is behind row-level security). Set in Vercel as
// VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.
const url = import.meta.env["VITE_SUPABASE_URL"] as string | undefined;
const anonKey = import.meta.env["VITE_SUPABASE_ANON_KEY"] as string | undefined;

export const supabase: SupabaseClient | null =
  url && anonKey ? createClient(url, anonKey, { auth: { persistSession: false } }) : null;
