import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Image, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
import { formatCents } from '@shared/money';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { goBack } from '@/lib/navigation';
import { PickleballIcon } from '@/components';
import {
  fetchFacilities,
  type FacilityWithPrimaryPhoto,
} from '@/lib/supabase/facilities';
import { fetchCourts } from '@/lib/supabase/courts';
import { fetchBallMachines } from '@/lib/supabase/ballMachines';
import { fetchFlashDealsForFacility } from '@/lib/supabase/flashDeals';
import { getBookingSearch, setBookingFacility } from '@/lib/bookingStore';
import { isFeatureEnabled } from '@/lib/featureFlags';

const bookingFiltersEnabled = isFeatureEnabled('bookingFilters');


const SEARCH_RADIUS_MILES = 25;
const RESULTS_LIMIT = 20;

type ResultFacility = FacilityWithPrimaryPhoto & {
  courtsCount:        number;
  ballMachinesCount:  number;
  startingPriceCents: number | null;
  hasFlashDeal:       boolean;
};

function formatPrice(cents: number | null): string {
  if (cents == null) return 'Pricing unavailable';
  // omitZeroCents keeps "From $25/hr" for a round rate while showing real
  // cents when a facility prices at $27.50 -- Math.round made that "$28".
  return `From ${formatCents(cents, { omitZeroCents: true })}/hr`;
}

function formatDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

// ─── Result card ────────────────────────────────────────────────────────────

function ResultCard({ facility, onPress }: { facility: ResultFacility; onPress: () => void }) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <TouchableOpacity style={s.card} activeOpacity={0.88} onPress={onPress}>
      {facility.hasFlashDeal && (
        <View style={s.dealBar}>
          <Ionicons name="flash" size={13} color={th.accent} />
          <Text style={s.dealBarText}>FLASH DEAL</Text>
        </View>
      )}

      {facility.primaryPhotoUrl ? (
        <Image source={{ uri: facility.primaryPhotoUrl }} style={s.cardPhoto} resizeMode="cover" />
      ) : (
        <View style={[s.cardPhoto, s.cardPhotoFallback]}>
          <PickleballIcon size={32} color={th.accent} />
        </View>
      )}

      <View style={s.cardBody}>
        <Text style={s.cardName} numberOfLines={1}>{facility.name}</Text>

        <View style={s.cardMetaRow}>
          {facility.google_rating != null && (
            <>
              <Ionicons name="star" size={12} color={th.accent} />
              <Text style={s.cardMetaText}>
                {facility.google_rating.toFixed(1)}
                {facility.google_rating_count ? ` (${facility.google_rating_count})` : ''}
              </Text>
              <Text style={s.cardDot}>·</Text>
            </>
          )}
          {facility.distanceMeters != null && (
            <>
              <Text style={s.cardMetaText}>{(facility.distanceMeters / 1609.344).toFixed(1)} mi</Text>
              <Text style={s.cardDot}>·</Text>
            </>
          )}
          <Text style={s.cardMetaText} numberOfLines={1}>{facility.city}, {facility.state}</Text>
        </View>

        <Text style={s.cardInventory}>
          {facility.courtsCount} {facility.courtsCount === 1 ? 'Court' : 'Courts'}
          {facility.ballMachinesCount > 0 ? `  ·  ${facility.ballMachinesCount} Ball Machine${facility.ballMachinesCount === 1 ? '' : 's'}` : ''}
        </Text>

        <Text style={s.cardPrice}>{formatPrice(facility.startingPriceCents)}</Text>
      </View>
    </TouchableOpacity>
  );
}

// ─── Screen ─────────────────────────────────────────────────────────────────

export default function BookingResultsScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const search = getBookingSearch();

  const [results, setResults] = useState<ResultFacility[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const base = await fetchFacilities({
          lat:         search.locationLat ?? undefined,
          lng:         search.locationLng ?? undefined,
          radiusMiles: search.locationLat != null ? SEARCH_RADIUS_MILES : undefined,
          query:        search.locationQuery ?? undefined,
          bookableOnly: true,
          limit:        RESULTS_LIMIT,
        });
        if (cancelled) return;

        const enriched = await Promise.all(
          base.map(async (f): Promise<ResultFacility> => {
            const [courts, ballMachines, deals] = await Promise.all([
              fetchCourts(f.id).catch(() => []),
              fetchBallMachines(f.id).catch(() => []),
              fetchFlashDealsForFacility(f.id).catch(() => []),
            ]);

            const priceSource = search.assetTypeFilter === 'ball_machine' ? ballMachines : courts;
            const rates = priceSource.map(a => a.hourly_rate_cents).filter((c): c is number => c != null);

            return {
              ...f,
              courtsCount:        courts.length,
              ballMachinesCount:  ballMachines.length,
              startingPriceCents: rates.length > 0 ? Math.min(...rates) : null,
              hasFlashDeal:       deals.length > 0,
            };
          }),
        );

        if (!cancelled) setResults(enriched);
      } catch (e: unknown) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load results.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => { cancelled = true; };
    // Re-runs only when the underlying search context changes, matching
    // bookingStore's role as the single source of truth for this screen.
  }, [search.locationLat, search.locationLng, search.locationQuery, search.assetTypeFilter]);

  function handleSelectFacility(facility: ResultFacility) {
    setBookingFacility(facility.id, facility.name);
    router.push(`/facility/${facility.id}` as never);
  }

  const contextParts = [
    search.locationQuery || (search.locationLat != null ? 'Near you' : null),
    formatDate(search.date),
    search.assetTypeFilter === 'ball_machine'
      ? 'Ball Machine'
      : `${search.gameFormat === 'doubles' ? 'Doubles' : 'Singles'} (${search.playersInGroup} ${search.playersInGroup === 1 ? 'player' : 'players'})`,
  ].filter(Boolean);

  return (
    <View style={s.root}>
      <StatusBar style={statusBarStyle} />

      {/* Safe-area inset on the HEADER, not the root, so the white header
          colour runs to the top of the screen. Pattern from wallet.tsx. */}
      <View style={[s.header, { paddingTop: insets.top + spacing.screenV }]}>
        <TouchableOpacity style={s.iconBtn} onPress={() => goBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="chevron-back" size={20} color={th.textPrimary} />
        </TouchableOpacity>
        <Text style={s.title}>Results</Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={s.contextBar}>
        <Text style={s.contextText} numberOfLines={1}>{contextParts.join('  ·  ')}</Text>
      </View>

      {/* Filter/Sort are unbuilt (`bookingFilters` is deferred in
          BETA_SCOPE.md) — rendering them only to answer with a "Coming Soon"
          alert is a dead-end CTA, so the row is hidden until they work. */}
      {bookingFiltersEnabled && (
        <View style={s.actionRow}>
          <TouchableOpacity style={s.actionBtn} activeOpacity={0.85}>
            <Ionicons name="options-outline" size={16} color={th.textPrimary} />
            <Text style={s.actionBtnText}>Filters</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.actionBtn} activeOpacity={0.85}>
            <Ionicons name="swap-vertical-outline" size={16} color={th.textPrimary} />
            <Text style={s.actionBtnText}>Sort</Text>
          </TouchableOpacity>
        </View>
      )}

      {loading ? (
        <View style={s.center}>
          <ActivityIndicator size="large" color={th.textPrimary} />
        </View>
      ) : error ? (
        <View style={s.center}>
          <Ionicons name="alert-circle-outline" size={36} color={th.border} />
          <Text style={s.emptyText}>{error}</Text>
        </View>
      ) : results.length === 0 ? (
        <View style={s.center}>
          <Ionicons name="search-outline" size={36} color={th.border} />
          <Text style={s.emptyText}>No facilities found for this search.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }} showsVerticalScrollIndicator={false}>
          {results.map(f => (
            <ResultCard key={f.id} facility={f} onPress={() => handleSelectFacility(f)} />
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.screenH, paddingVertical: spacing.screenV, backgroundColor: th.surface,
  },
  iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  title:   { color: th.textPrimary, fontSize: text.sectionTitle.size, fontWeight: '900' },

  contextBar: { paddingHorizontal: spacing.screenH, paddingBottom: spacing.sm, backgroundColor: th.surface },
  contextText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  actionRow: {
    flexDirection: 'row', gap: spacing.sm,
    paddingHorizontal: spacing.screenH, paddingVertical: spacing.sm, backgroundColor: th.surface,
    borderBottomWidth: 1, borderBottomColor: th.border,
  },
  actionBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderWidth: 1, borderColor: th.border, borderRadius: shape.pill,
    paddingHorizontal: 14, paddingVertical: 8,
  },
  actionBtnText: { color: th.textPrimary, fontSize: text.controlLabel.size, fontWeight: '700' },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 32 },
  // caption, matching the empty state on Choose Time, Players, My Bookings and
  // facility detail. This was 14/500 and took body as the nearest value up.
  emptyText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center' },

  card: {
    backgroundColor: th.surface, borderRadius: shape.card, overflow: 'hidden',
    marginHorizontal: spacing.screenH, marginTop: spacing.lg,
    borderWidth: 1, borderColor: th.border,
  },
  dealBar: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: th.accentBg, borderBottomWidth: 1, borderBottomColor: th.accentBorder,
    paddingHorizontal: spacing.md, paddingVertical: 6,
  },
  dealBarText: { color: th.textPrimary, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: 0.5 },

  cardPhoto:         { width: '100%', height: 140 },
  cardPhotoFallback: { backgroundColor: th.primary, alignItems: 'center', justifyContent: 'center' },

  cardBody: { padding: spacing.lg, gap: 4 },
  cardName: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },

  cardMetaRow:  { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  cardMetaText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  cardDot:      { color: th.border, fontSize: text.caption.size },

  cardInventory: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 2 },
  cardPrice:     { color: th.textPrimary, fontSize: text.rowValue.size, fontWeight: '800', marginTop: 4 },
});
