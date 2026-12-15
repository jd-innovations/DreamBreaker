import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { spacing } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { OnboardingCTA, OnboardingProgressBar } from '@/lib/onboarding/components';
import { useOnboarding } from '@/lib/onboarding/state';
import { supabase } from '@/lib/supabase';
import { fetchFacilities, type FacilityWithPrimaryPhoto } from '@/lib/supabase/facilities';
import { fetchNearbyPlayEvents } from '@/lib/supabase/playEvents';
import { fetchTournaments } from '@/lib/supabase/tournaments';
import { useCurrentLocation } from '@/lib/location';
// describeCoords/estimateFromIp used to live here. Location Settings needs
// them too, now that onboarding is no longer the only writer of a profile's
// coordinates — see src/lib/geocode.ts.
import { describeCoords, estimateFromIp, type PlaceEstimate } from '@/lib/geocode';
import { useOnboardingColors, useOnboardingStyles, type OnboardingColors } from '@/lib/onboarding/palette';

const RADIUS_MILES = 25;

type IpEstimate = PlaceEstimate;

type AreaStats = {
  players: number | null;
  courts: number | null;
  gamesThisWeek: number | null;
  tournamentsOpen: number | null;
};

export default function AreaRecommendationsScreen() {
  const s = useOnboardingStyles(styles);
  const { t } = useOnboardingColors();
  const insets = useSafeAreaInsets();
  const { draft, update } = useOnboarding();
  // Same source as select-home-court, the very next screen -- which is how the
  // two came to disagree about where the user was, seconds apart on the same
  // device. The hook REQUESTS permission (not just checks), so this screen is
  // where onboarding actually asks: enable-location.tsx is unreachable
  // (nothing routes to date-of-birth, its only entry point) and this is the
  // first screen that needs a location at all.
  const location = useCurrentLocation();
  const [area, setArea] = useState<IpEstimate>({
    city: draft.estimatedCity,
    state: draft.estimatedState,
    lat: draft.estimatedLat,
    lng: draft.estimatedLng,
  });
  const [stats, setStats] = useState<AreaStats>({ players: null, courts: null, gamesThisWeek: null, tournamentsOpen: null });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Wait for the fix before deciding. Acting while the hook is still
    // resolving would read isFallback === true (its initial value) and take the
    // IP branch every time -- reintroducing the bug this screen is being fixed
    // for, but only as a race, which is worse than the original.
    if (location.loading) return;

    let cancelled = false;

    async function load() {
      setLoading(true);
      // IP only when there is no real fix -- permission denied, or no provider.
      const estimated = location.isFallback
        ? await estimateFromIp()
        : await describeCoords(location.lat, location.lng);
      if (cancelled) return;

      setArea(estimated);
      update('estimatedCity', estimated.city);
      update('estimatedState', estimated.state);
      update('estimatedLat', estimated.lat);
      update('estimatedLng', estimated.lng);

      const nextStats = await loadAreaStats(estimated);
      if (!cancelled) {
        setStats(nextStats);
        setLoading(false);
      }
    }

    load();
    return () => { cancelled = true; };
  }, [update, location.loading, location.isFallback, location.lat, location.lng]);

  const areaLabel = useMemo(() => {
    if (area.city && area.state) return `${area.city}, ${area.state}`;
    if (area.city) return area.city;
    return 'your area';
  }, [area.city, area.state]);

  function next() {
    router.push('/onboarding/select-home-court');
  }

  return (
    <View style={[s.root, { paddingTop: insets.top + 8 }]}> 
      <View style={s.header}>
        <TouchableOpacity style={s.headerBtn} activeOpacity={0.7} onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="chevron-back" size={24} color={t.textPrimary} />
        </TouchableOpacity>
        <TouchableOpacity style={s.skipBtn} activeOpacity={0.7} onPress={next}>
          <Text style={s.skipText}>Skip</Text>
        </TouchableOpacity>
      </View>

      <View style={s.content}>
        <View style={s.titleBlock}>
          <Text style={s.locationLine}>{"You're near"}</Text>
          <Text style={s.areaTitle}>{areaLabel}</Text>
          <Text style={s.subtitle}>{"We'll use this area to personalize your experience."}</Text>
        </View>

        <View style={s.statsCard}>
          {loading ? (
            <View style={s.loadingRow}>
              <ActivityIndicator color={t.accent} />
              <Text style={s.loadingText}>Finding courts near you...</Text>
            </View>
          ) : (
            <>
              <InfoRow icon="map-marker-outline" text={areaLabel} emphasized />
              <InfoRow icon="account-group-outline" text={`${formatStat(stats.players)} players`} />
              <InfoRow icon="view-grid-outline" text={`${formatStat(stats.courts)} courts`} />
              <InfoRow icon="tennis-ball" text={`${formatStat(stats.gamesThisWeek)} games this week`} />
              <InfoRow icon="trophy-outline" text={`${formatStat(stats.tournamentsOpen)} tournaments open`} />
            </>
          )}
        </View>
      </View>

      <View style={[s.footer, { paddingBottom: insets.bottom + 16 }]}>
        <OnboardingProgressBar progress={36} />
        <OnboardingCTA label="Continue" onPress={next} />
      </View>
    </View>
  );
}

/**
 * Reverse-geocodes a real GPS fix into the { city, state, lat, lng } this
 * screen shows and, via draftToProfileFields, writes to the profile.
 *
 * The screen used to be IP-only (estimateFromIp below). On a cellular
 * connection that reports the CARRIER'S egress hub rather than the user --
 * observed 2026-09-09/10 giving Orlando, then Miami twice, for a user in
 * Lakewood Ranch. Not a lookup failure to retry: ipapi.co answers correctly,
 * it is answering a different question. The wrong city then rode into
 * location_city on every account created this way.
 *
 * Coordinates are the part that matters -- the stats query below and
 * location_lat/lng both use them -- so a failed reverse geocode still returns
 * the fix and only the label falls back.
 */
async function loadAreaStats(area: IpEstimate): Promise<AreaStats> {
  const [facilities, players, gamesThisWeek, tournamentsOpen] = await Promise.all([
    loadFacilities(area),
    loadPlayerCount(area),
    loadGamesThisWeek(area),
    loadOpenTournamentCount(area),
  ]);

  return {
    players,
    courts: facilities.reduce((sum, f) => sum + (f.court_count ?? 0), 0),
    gamesThisWeek,
    tournamentsOpen,
  };
}

async function loadFacilities(area: IpEstimate): Promise<FacilityWithPrimaryPhoto[]> {
  if (area.lat != null && area.lng != null) {
    return fetchFacilities({ lat: area.lat, lng: area.lng, radiusMiles: RADIUS_MILES, limit: 50, publicOnly: true });
  }
  return fetchFacilities({ city: area.city ?? undefined, state: area.state ?? undefined, limit: 50, publicOnly: true });
}

async function loadPlayerCount(area: IpEstimate): Promise<number> {
  let query = supabase
    .from('profiles')
    .select('id', { count: 'exact', head: true })
    .eq('is_discoverable', true);

  if (area.city) query = query.ilike('location_city', area.city);
  if (area.state) query = query.eq('location_state', area.state.toUpperCase());

  const { count, error } = await query;
  if (error) return 0;
  return count ?? 0;
}

async function loadGamesThisWeek(area: IpEstimate): Promise<number> {
  try {
    const rows = await fetchNearbyPlayEvents(100);
    const today = startOfDay(new Date());
    const weekOut = new Date(today);
    weekOut.setDate(today.getDate() + 7);

    return rows.filter(row => {
      const date = new Date(`${row.event_date}T00:00:00`);
      if (date < today || date > weekOut) return false;
      if (area.lat == null || area.lng == null || row.facility?.latitude == null || row.facility?.longitude == null) {
        return area.city ? row.city?.toLowerCase() === area.city.toLowerCase() : true;
      }
      return distanceMiles(area.lat, area.lng, row.facility.latitude, row.facility.longitude) <= RADIUS_MILES;
    }).length;
  } catch {
    return 0;
  }
}

async function loadOpenTournamentCount(area: IpEstimate): Promise<number> {
  try {
    const tournaments = await fetchTournaments();
    return tournaments.filter(t => {
      if (t.status !== 'open' && t.status !== 'filling_fast') return false;
      if (area.city && t.city.toLowerCase() === area.city.toLowerCase()) return true;
      if (area.state && t.state.toUpperCase() === area.state.toUpperCase()) return true;
      return false;
    }).length;
  } catch {
    return 0;
  }
}

function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function distanceMiles(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const earthMiles = 3958.8;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * earthMiles * Math.asin(Math.sqrt(h));
}

function formatStat(value: number | null): string {
  if (value == null) return '-';
  return value.toLocaleString();
}

function InfoRow({ icon, text, emphasized }: { icon: keyof typeof MaterialCommunityIcons.glyphMap; text: string; emphasized?: boolean }) {
  const s = useOnboardingStyles(styles);
  const { t } = useOnboardingColors();
  return (
    <View style={s.infoRow}>
      <MaterialCommunityIcons name={icon} size={26} color={t.accent} />
      <Text style={[s.infoText, emphasized && s.infoTextEmphasized]}>{text}</Text>
    </View>
  );
}

const styles = ({ t, o }: OnboardingColors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: t.backgroundWarm },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  headerBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  skipBtn: { minHeight: 36, justifyContent: 'center', paddingHorizontal: spacing.sm },
  skipText: { color: t.accent, fontSize: text.rowValue.size, fontWeight: '800' },
  content: {
    flex: 1,
    paddingHorizontal: spacing.xxl,
    paddingBottom: spacing.xxxl,
    justifyContent: 'center',
  },
  titleBlock: { alignItems: 'center', marginBottom: spacing.xxxl },
  locationLine: { color: t.textPrimary, fontSize: text.pageTitle.size, fontWeight: '900', lineHeight: 36, textAlign: 'center' },
  areaTitle: { color: t.accent, fontSize: text.cardTitle.size, fontWeight: '800', lineHeight: 28, textAlign: 'center', marginTop: spacing.xs },
  title: { color: t.textPrimary, fontSize: text.pageTitle.size, fontWeight: '900', textAlign: 'center', lineHeight: 36 },
  subtitle: { color: t.textBody, fontSize: text.body.size, fontWeight: '500', lineHeight: 22, textAlign: 'center', marginTop: spacing.sm, maxWidth: 300 },
  statsCard: {
    borderWidth: 1.5,
    borderColor: o.line,
    borderRadius: shape.card,
    backgroundColor: o.glass,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    gap: spacing.md,
    shadowColor: t.shadow,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  loadingRow: { minHeight: 176, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  loadingText: { color: t.textBody, fontSize: text.rowTitle.size, fontWeight: '700' },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, minHeight: 30 },
  infoText: { flex: 1, color: t.textPrimary, fontSize: text.body.size, fontWeight: '500' },
  infoTextEmphasized: { fontSize: text.sectionTitle.size, fontWeight: '900' },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: t.backgroundWarm,
    gap: spacing.md,
  },
  progressCard: {
    backgroundColor: o.glass,
    borderRadius: 22,
    paddingHorizontal: spacing.xxxl,
    paddingVertical: spacing.lg,
    shadowColor: t.shadow,
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: o.track,
    justifyContent: 'center',
  },
  progressFill: {
    position: 'absolute',
    left: 0,
    width: '36%',
    height: 8,
    borderRadius: 999,
    backgroundColor: t.accent,
  },
  progressKnob: {
    position: 'absolute',
    left: '36%',
    width: 34,
    height: 34,
    marginLeft: -17,
    borderRadius: 17,
    backgroundColor: t.accent,
    borderWidth: 2,
    borderColor: o.markerRing,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressKnobText: { color: o.onGold, fontSize: text.fieldLabel.size, fontWeight: '800', letterSpacing: -1 },
});