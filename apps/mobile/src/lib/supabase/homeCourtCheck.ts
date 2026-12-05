// Home Court Check (phase 1, 2026-12-05). Design: docs/HOME_COURT_CHECK_DESIGN.md.
//
// A player confirms their own home court's listing, or fixes it through the
// existing Suggest-an-Edit queue. The database decides who may confirm
// (confirm_home_court only accepts the caller's current home court) and hides
// counts below 2 (facility_local_confirmations).

import { supabase } from '@/lib/supabase';

/** How long a confirmation counts before the card asks again (decision 3). */
export const RECHECK_DAYS = 90;

export type LocalConfirmations = { count: number; lastMonth: string | null };

// Newer than the generated database types; call untyped. Methods are called on
// the client object because a detached supabase.rpc loses `this`.
type Untyped = {
  rpc: (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  from: (t: string) => {
    select: (c: string) => {
      eq: (k: string, v: string) => {
        eq: (k: string, v: string) => {
          maybeSingle: () => Promise<{ data: { confirmed_at: string } | null; error: { message: string } | null }>;
        };
      };
    };
  };
};
const db = supabase as unknown as Untyped;

/** When this player last confirmed this court, or null if never. Throws on a read error. */
export async function fetchMyConfirmation(facilityId: string, userId: string): Promise<string | null> {
  const { data, error } = await db
    .from('facility_confirmations')
    .select('confirmed_at')
    .eq('facility_id', facilityId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.confirmed_at ?? null;
}

export function needsCheck(confirmedAt: string | null, now = Date.now()): boolean {
  if (!confirmedAt) return true;
  return now - new Date(confirmedAt).getTime() > RECHECK_DAYS * 24 * 60 * 60 * 1000;
}

/**
 * Confirm the listing as shown. `seenUpdatedAt` is the facility row's
 * updated_at exactly as it was fetched, so a listing that changed meanwhile is
 * refused rather than confirmed unseen. Throws an Error in plain words.
 */
export async function confirmHomeCourt(facilityId: string, seenUpdatedAt: string): Promise<string> {
  const { data, error } = await db.rpc('confirm_home_court', {
    p_facility_id: facilityId,
    p_seen_updated_at: seenUpdatedAt,
  });
  if (error) throw new Error(confirmErrorMessage(error.message));
  return data as string;
}

/** Public count of local confirmations; 0 below 2. Never throws: a missing line is fine. */
export async function fetchLocalConfirmations(facilityId: string): Promise<LocalConfirmations> {
  const { data, error } = await db.rpc('facility_local_confirmations', { p_facility_id: facilityId });
  const row = Array.isArray(data) ? (data[0] as { confirmed_count?: number; last_confirmed_month?: string | null } | undefined) : undefined;
  if (error || !row) return { count: 0, lastMonth: null };
  return { count: row.confirmed_count ?? 0, lastMonth: row.last_confirmed_month ?? null };
}

export const LISTING_CHANGED = 'listing_changed';

function confirmErrorMessage(raw: string): string {
  if (raw.includes('listing_changed')) return LISTING_CHANGED;
  if (raw.includes('not_home_court')) return 'This is no longer your home court.';
  if (raw.includes('sign_in_required')) return 'Please sign in to confirm your home court.';
  if (raw.includes('facility_not_found')) return 'That court no longer exists.';
  return 'Something went wrong. Please try again.';
}

/** "Confirmed by 3 local players · Dec 2026" — null when there is nothing to show. */
export function localConfirmationsLabel(c: LocalConfirmations): string | null {
  if (c.count < 2) return null;
  const month = c.lastMonth
    ? new Date(`${c.lastMonth}T12:00:00`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    : null;
  return `Confirmed by ${c.count} local players${month ? ` · ${month}` : ''}`;
}
