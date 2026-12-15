import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { playStyleSummary } from '@shared/play-profile';
import { computeMatch } from '@shared/match';
import { haversineMiles } from '@shared/geo';
import { useCurrentLocation, type Coordinates } from './location';
import { useLocationSettings } from '@/hooks/useLocationSettings';

export type FinderCandidate = {
  id: string;
  name: string;
  dupr: number;
  location: string;
  // Miles from the viewer to this candidate, or null when either side has no
  // known coordinates (or location permission was denied).
  distance: number | null;
  lookingFor: string;
  skillRange: string;
  tags1: { icon: string; label: string }[];
  bio: string;
  photos: string[];
  compatibility: number;
  // Source of the `dupr` number above: a verified DUPR, the player's own
  // self-rating, or no rating at all. Drives the card's rating label.
  ratingType: 'dupr' | 'self' | 'none';
};

type ProfileRow = {
  id: string;
  full_name: string;
  avatar_url: string | null;
  bio: string | null;
  location_city: string | null;
  location_state: string | null;
  location_lat: number | null;
  location_lng: number | null;
  dupr: number | null;
  self_rating: string | null;
  skill_level: string | null;
  hand: string | null;
  // text[] since the 2026-08-27 migration, NOT text. This type said `string`
  // until 2026-08-31 and that is precisely what hid the crash below from the
  // compiler.
  play_style: string[] | null;
  availability: string | null;
  availability_schedule: unknown;
};

type LookingFor = { activelyLooking: boolean; gameTypes: string[] };

// `availability` (text) is kept only for the card's human label. Matching
// reads availability_schedule — see packages/shared/src/availability.ts.
type Mine = { dupr: number | null; availability: string | null; schedule: unknown };

// Turns raw enum-ish DB values into display text: "actively_looking" →
// "Actively Looking", "right" → "Right". Replaces underscores with spaces and
// title-cases each word. Leaves digits/hyphens intact so skill ranges like
// "4.0-4.5" survive unchanged.
/**
 * Turns a snake_case enum value into a label.
 *
 * Guards its input type. It used to declare `string` and call .replace()
 * immediately, so passing an array crashed the app during render — see the
 * play_style note above. A formatter has no business being the thing that
 * takes the process down, so anything that is not a string returns '' now.
 */
function humanize(value: unknown): string {
  if (typeof value !== 'string' || !value) return '';
  return value.replace(/_+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).trim();
}

// Great-circle distance in miles between two lat/lng points.
// Exported 2026-09-14 for My Connections, which was hardcoding distance to 0
// and rendering every connection as "0 mi".
// Re-exported rather than moved outright: My Connections imports it from here
// (2026-09-14) and the maths now lives in @shared/geo, beside computeMatch,
// which is the only other place that cares about distance.
export { haversineMiles };

// Parses a radius label like "25 mi" → 25. Non-numeric options ("Statewide",
// "Unlimited") mean "no distance cap" → Infinity.
function parseRadiusMiles(label: string): number {
  const n = parseFloat(label);
  return Number.isFinite(n) ? n : Infinity;
}

// Caps the card's "looking for" line at 2 game types plus a "+N" suffix, so
// a player who selected every option doesn't render an unbounded comma list.
function summarizeGameTypes(gameTypes: string[]): string {
  if (gameTypes.length === 0) return 'Partner';
  if (gameTypes.length <= 2) return gameTypes.join(', ');
  return `${gameTypes.slice(0, 2).join(', ')} +${gameTypes.length - 2}`;
}

function mapProfile(row: ProfileRow, mine: Mine, distance: number | null, lookingFor: LookingFor | undefined): FinderCandidate {
  // Prefer a verified DUPR; fall back to the player's self-rating. Track which
  // one we used so the card doesn't mislabel a self-rating as a DUPR.
  const selfNum = row.self_rating ? parseFloat(row.self_rating) : NaN;
  const ratingType: 'dupr' | 'self' | 'none' =
    row.dupr != null ? 'dupr' : Number.isFinite(selfNum) ? 'self' : 'none';
  const duprNum = row.dupr != null ? row.dupr : Number.isFinite(selfNum) ? selfNum : 0;

  const location =
    [row.location_city, row.location_state].filter(Boolean).join(', ') ||
    'Location unknown';

  const photos = row.avatar_url ? [row.avatar_url] : [];

  const tags1: { icon: string; label: string }[] = [];
  if (row.hand) tags1.push({ icon: 'hand-left-outline', label: humanize(row.hand) });
  // playStyleSummary, not humanize. play_style is a text[] of CHECK-constrained
  // keys, and every other screen already formats it this way — this file was
  // missed when 7177bee swept the rest, and calling .replace() on an array is
  // what produced "TypeError: undefined is not a function" during render.
  const styleSummary = playStyleSummary(row.play_style);
  if (styleSummary) tags1.push({ icon: 'heart-outline', label: styleSummary });
  if (row.availability) tags1.push({ icon: 'calendar-outline', label: humanize(row.availability) });

  const { pct } = computeMatch(
    { dupr: duprNum || null, schedule: row.availability_schedule, distanceMi: distance },
    { dupr: mine.dupr, schedule: mine.schedule },
  );

  return {
    id: row.id,
    name: row.full_name,
    dupr: duprNum,
    location,
    distance,
    lookingFor: summarizeGameTypes(lookingFor?.gameTypes ?? []),
    skillRange: row.skill_level || '',
    tags1,
    bio: row.bio || '',
    photos,
    compatibility: pct,
    ratingType,
  };
}

// Parses a skill-range label like '4.0–4.5' or '5.0+' (as saved by
// match/preferences.tsx) into an inclusive [min, max] bound.
function parseSkillRange(label: string): [number, number] {
  if (label.endsWith('+')) {
    return [parseFloat(label), Infinity];
  }
  const [lo, hi] = label.split(/[–-]/).map(parseFloat);
  return [lo, Number.isFinite(hi) ? hi : Infinity];
}

export type UseFinderCandidatesOptions = {
  /**
   * Overrides the viewer coordinates used for distance/radius filtering.
   * When omitted, falls back to the current device GPS position (existing
   * behavior, unchanged for every pre-existing call site). Pass this to
   * search "near a facility" instead of "near me" -- see
   * useFacilityFinderCandidates.ts.
   */
  origin?: Coordinates;
  /**
   * Leaves out players the viewer has already liked (partner_likes, kind
   * 'like'). The swipe deck sets this so a Connect is not shown again on the
   * next visit; other callers keep every match.
   */
  excludeLiked?: boolean;
};

// How long the list waits for a GPS fix before showing without distances.
// Android's first fix can take several seconds; without a cap the spinner
// would hang, and without waiting at all the list was filtered by distance
// a moment after it appeared, swapping the card under the viewer.
const LOCATION_WAIT_MS = 4000;

export function useFinderCandidates(opts?: UseFinderCandidatesOptions) {
  const [rows, setRows] = useState<ProfileRow[]>([]);
  const [lookingForByUser, setLookingForByUser] = useState<Map<string, LookingFor>>(new Map());
  const [mine, setMine] = useState<Mine>({ dupr: null, availability: null, schedule: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Bumped by reload(); re-runs the fetch below.
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);
  const excludeLiked = opts?.excludeLiked ?? false;

  const location = useCurrentLocation();
  const { settings } = useLocationSettings();

  const [locationWaitOver, setLocationWaitOver] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLocationWaitOver(true), LOCATION_WAIT_MS);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);

      const {
        data: { user },
      } = await supabase.auth.getUser();

      const [{ data, error: err }, { data: myPrefs }, { data: myProfile }, { data: myLikes }] = await Promise.all([
        supabase
          .from('profiles')
          .select(
            'id, full_name, avatar_url, bio, location_city, location_state, location_lat, location_lng, dupr, self_rating, skill_level, hand, play_style, availability, availability_schedule'
          )
          .eq('is_discoverable', true)
          // Profiles with nothing to match on stay out of the finder (but stay
          // in player search / the directory). A finder card needs somewhere
          // and some level: a location (coords or city) AND any rating source.
          // Two .or() calls are ANDed by PostgREST. Keep in step with web's
          // matchmaking/page.tsx. 2026-11-29: an Apple signup who quit
          // onboarding was showing as a bare name card.
          .or('location_lat.not.is.null,location_city.not.is.null')
          .or('dupr.not.is.null,self_rating.not.is.null,skill_level.not.is.null')
          .neq('id', user?.id ?? '')
          .order('updated_at', { ascending: false })
          .limit(50),
        user?.id
          ? supabase.from('partner_preferences').select('skill_ranges').eq('user_id', user.id).maybeSingle()
          : Promise.resolve({ data: null }),
        user?.id
          ? supabase.from('profiles').select('dupr, self_rating, availability, availability_schedule').eq('id', user.id).maybeSingle()
          : Promise.resolve({ data: null }),
        // The viewer's own likes, readable under partner_likes' owner policy.
        excludeLiked && user?.id
          ? supabase.from('partner_likes').select('to_user_id').eq('from_user_id', user.id).eq('kind', 'like')
          : Promise.resolve({ data: null }),
      ]);

      const mineNext: Mine = {
        dupr: myProfile?.dupr ?? (myProfile?.self_rating ? parseFloat(myProfile.self_rating) : null),
        availability: myProfile?.availability ?? null,
        schedule: myProfile?.availability_schedule ?? null,
      };

      if (cancelled) return;
      if (err) {
        setError(err.message);
        setLoading(false);
        return;
      }

      let candidateRows = (data ?? []) as ProfileRow[];

      if (myLikes && myLikes.length > 0) {
        const liked = new Set((myLikes as { to_user_id: string }[]).map((l) => l.to_user_id));
        candidateRows = candidateRows.filter((r) => !liked.has(r.id));
      }

      // Only candidates who are still actively looking (defaults to true when
      // a candidate has never set preferences, per the partner_preferences
      // schema default). partner_preferences' only RLS policy is owner-only,
      // so reading another user's row requires the get_partner_looking_for
      // RPC (migration 20260907181827) -- a direct .from() select here
      // silently returns nothing for anyone but the caller.
      let lookingForNext = new Map<string, LookingFor>();
      if (candidateRows.length > 0) {
        const { data: candidatePrefs } = await (supabase as any).rpc('get_partner_looking_for', {
          candidate_ids: candidateRows.map((r) => r.id),
        });
        const prefRows = (candidatePrefs ?? []) as { user_id: string; actively_looking: boolean; game_types: string[] }[];
        lookingForNext = new Map(
          prefRows.map((p) => [p.user_id, { activelyLooking: p.actively_looking, gameTypes: p.game_types ?? [] }])
        );
        candidateRows = candidateRows.filter((r) => {
          const pref = lookingForNext.get(r.id);
          return pref ? pref.activelyLooking : true;
        });
      }

      // Skill-range filter from the caller's own saved preferences. Other
      // preference dimensions (game_types, days/times, gender) are not applied
      // here — profiles has no comparable field to filter on yet. Distance is
      // applied reactively below (it depends on live GPS + the saved radius).
      const skillRanges = myPrefs?.skill_ranges as string[] | undefined;
      if (skillRanges && skillRanges.length > 0) {
        const bounds = skillRanges.map(parseSkillRange);
        candidateRows = candidateRows.filter((r) => {
          const dupr = r.dupr ?? (r.self_rating ? parseFloat(r.self_rating) : null);
          if (dupr == null) return true; // don't hide candidates with no rating yet
          return bounds.some(([lo, hi]) => dupr >= lo && dupr <= hi);
        });
      }

      setRows(candidateRows);
      setLookingForByUser(lookingForNext);
      setMine(mineNext);
      setLoading(false);
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [reloadKey, excludeLiked]);

  // Viewer coordinates — an explicit origin (e.g. a facility's location)
  // wins; otherwise only trusted when we have a real GPS fix (not the
  // fallback location), so we never hide people based on a guessed position.
  // A recent last-known fix counts (location.ts caps it at 5 min / 1.5 km):
  // waiting for the fresh fix too was what kept Android's list shifting.
  const myCoords: Coordinates | null =
    opts?.origin ?? (!location.isFallback ? { lat: location.lat, lng: location.lng } : null);
  // The list is ready once the rows are in AND the viewer's position is
  // settled: an origin was given, a fix arrived, the lookup finished (denied
  // or failed), or LOCATION_WAIT_MS passed.
  const locationSettled = !!opts?.origin || !location.isFallback || !location.loading || locationWaitOver;
  const radiusMiles = parseRadiusMiles(settings.partnerRadius);

  const candidates = useMemo(() => {
    return rows
      .map((row) => {
        const hasCoords = row.location_lat != null && row.location_lng != null;
        const distance =
          myCoords && hasCoords
            ? Math.round(haversineMiles(myCoords, { lat: row.location_lat!, lng: row.location_lng! }))
            : null;
        return { row, distance };
      })
      // Apply the radius cap only when we can actually measure the distance and
      // the radius is finite. Candidates with unknown coordinates are kept
      // rather than silently hidden on missing data.
      .filter(({ distance }) => distance == null || !Number.isFinite(radiusMiles) || distance <= radiusMiles)
      .map(({ row, distance }) => mapProfile(row, mine, distance, lookingForByUser.get(row.id)));
  }, [rows, mine, myCoords?.lat, myCoords?.lng, radiusMiles, lookingForByUser]);

  return { candidates, loading: loading || !locationSettled, error, reload };
}
