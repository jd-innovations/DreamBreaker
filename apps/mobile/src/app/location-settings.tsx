import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  ScrollView, Switch, ActivityIndicator, TextInput, Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { goBack } from '@/lib/navigation';
import { StatusBar } from 'expo-status-bar';

import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { useCurrentLocation, FALLBACK_LOCATION_LABEL } from '@/lib/location';
import { useLocationSettings } from '@/hooks/useLocationSettings';
import { useSession } from '@/hooks/useSession';
import { describeCoords, searchPlace, type PlaceEstimate } from '@/lib/geocode';
import { fetchProfile, updateProfile } from '@/lib/services/profile';

// Theme-backed alias — brand values resolve from @/theme.

// ─── Section header ───────────────────────────────────────────────────────────

function SectionHeader({ label }: { label: string }) {
  const s = useThemedStyles(sStyles);
  return <Text style={s.sectionHeader}>{label}</Text>;
}

// ─── Group container ──────────────────────────────────────────────────────────

function Group({ children, style }: { children: React.ReactNode; style?: object }) {
  const s = useThemedStyles(sStyles);
  return <View style={[s.group, style]}>{children}</View>;
}

// ─── Thin divider ─────────────────────────────────────────────────────────────

function Div() {
  const s = useThemedStyles(sStyles);
  return <View style={s.div} />;
}

// ─── Full-width radius segmented control ─────────────────────────────────────

function RadiusControl({
  label, sub, options, value, onChange,
}: {
  label: string; sub: string;
  options: string[]; value: string; onChange: (v: string) => void;
}) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <View style={s.radiusWrap}>
      <View style={s.radiusHeader}>
        <View style={{ flex: 1 }}>
          <Text style={s.radiusLabel}>{label}</Text>
          <Text style={s.radiusSub}>{sub}</Text>
        </View>
        <Ionicons name="information-circle-outline" size={20} color={th.info} />
      </View>
      <View style={s.segRow}>
        {options.map((opt, i) => {
          const active = opt === value;
          const isFirst = i === 0;
          const isLast  = i === options.length - 1;
          return (
            <TouchableOpacity
              key={opt}
              style={[
                s.segBtn,
                isFirst  && s.segFirst,
                isLast   && s.segLast,
                active   && s.segActive,
              ]}
              onPress={() => onChange(opt)}
              activeOpacity={0.75}
            >
              <Text style={[s.segText, active && s.segTextActive]}>{opt}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

// ─── Toggle row with icon ─────────────────────────────────────────────────────

function IconToggleRow({
  icon, label, sub, value, onChange, last,
}: {
  icon: string; label: string; sub: string;
  value: boolean; onChange: (v: boolean) => void; last?: boolean;
}) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <>
      <View style={s.toggleRow}>
        <View style={s.iconCircle}>
          <Ionicons name={icon as never} size={18} color={th.accent} />
        </View>
        <View style={s.toggleText}>
          <Text style={s.toggleLabel}>{label}</Text>
          <Text style={s.toggleSub}>{sub}</Text>
        </View>
        <Switch
          value={value}
          onValueChange={onChange}
          trackColor={{ false: '#D1D1D6', true: th.success }}
          thumbColor="#FFFFFF"
          ios_backgroundColor="#D1D1D6"
        />
      </View>
      {!last && <Div />}
    </>
  );
}

// ─── Simple toggle row (no icon) ──────────────────────────────────────────────

function ToggleRow({
  label, sub, value, onChange, last,
}: {
  label: string; sub: string; value: boolean; onChange: (v: boolean) => void; last?: boolean;
}) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <>
      <View style={s.toggleRow}>
        <View style={s.toggleText}>
          <Text style={s.toggleLabel}>{label}</Text>
          <Text style={s.toggleSub}>{sub}</Text>
        </View>
        <Switch
          value={value}
          onValueChange={onChange}
          trackColor={{ false: '#D1D1D6', true: th.success }}
          thumbColor="#FFFFFF"
          ios_backgroundColor="#D1D1D6"
        />
      </View>
      {!last && <Div />}
    </>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

// Coarse relative-time label for the "last updated" line.
function relativeTime(date: Date | null): string {
  if (!date) return '—';
  const secs = Math.floor((Date.now() - date.getTime()) / 1000);
  if (secs < 60) return 'Just now';
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? '' : 's'} ago`;
  const days = Math.floor(hrs / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

export default function LocationSettingsScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();

  // ── Live device location ──
  const location = useCurrentLocation();
  const [placeLabel, setPlaceLabel] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt]   = useState<Date | null>(null);

  // Reverse-geocode coordinates → "City, State" and stamp the update time
  // whenever a fresh fix lands.
  useEffect(() => {
    if (location.loading) return;
    setUpdatedAt(new Date());
    let cancelled = false;
    (async () => {
      try {
        const results = await Location.reverseGeocodeAsync({
          latitude: location.lat,
          longitude: location.lng,
        });
        const r = results[0];
        if (!cancelled && r) {
          const label = [r.city ?? r.subregion ?? r.district, r.region].filter(Boolean).join(', ');
          setPlaceLabel(label || null);
        }
      } catch {
        // Reverse geocoding unavailable (offline / no provider) — fall back below.
      }
    })();
    return () => { cancelled = true; };
  }, [location.lat, location.lng, location.loading]);

  const cityLabel = placeLabel
    ?? (location.loading ? 'Locating…' : FALLBACK_LOCATION_LABEL);

  // ── The SAVED area on the profile ─────────────────────────────────────────
  //
  // Distinct from the device reading above, and the distinction is the whole
  // point of this section. `location_lat/lng` on profiles drives every
  // distance in the app — the partner finder's radius, match scoring, "3 mi
  // away" on a card — and until now it had exactly ONE writer, the onboarding
  // area step. Someone who moved, denied permission at signup, or onboarded
  // from the wrong city could never correct it, and this screen's "Refresh
  // Location" button only re-read the device; it never saved anything.
  const { user } = useSession();
  const [savedArea, setSavedArea] = useState<PlaceEstimate | null>(null);
  const [areaLoading, setAreaLoading] = useState(true);
  const [savingArea, setSavingArea] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!user?.id) { setAreaLoading(false); return; }
    let cancelled = false;
    fetchProfile(user.id)
      .then((p) => {
        if (cancelled || !p) return;
        setSavedArea({
          city: p.location_city,
          state: p.location_state,
          lat: p.location_lat,
          lng: p.location_lng,
        });
      })
      .finally(() => { if (!cancelled) setAreaLoading(false); });
    return () => { cancelled = true; };
  }, [user?.id]);

  async function persistArea(place: PlaceEstimate) {
    // Refuses rather than guessing. Writing a fallback city into a profile is
    // how someone ends up permanently listed in a town they have never been to.
    if (!user?.id || place.lat == null || place.lng == null) {
      Alert.alert('Could not set your area', 'No location was found. Try again, or search for a city.');
      return;
    }
    setSavingArea(true);
    try {
      await updateProfile(user.id, {
        location_city: place.city ?? undefined,
        location_state: place.state ?? undefined,
        location_lat: place.lat,
        location_lng: place.lng,
      });
      setSavedArea(place);
      setSearchOpen(false);
      setSearchTerm('');
    } catch {
      Alert.alert('Could not save your area', 'Please try again.');
    } finally {
      setSavingArea(false);
    }
  }

  async function applyDeviceLocation() {
    if (location.isFallback) {
      Alert.alert(
        'Location unavailable',
        'Turn on location access for Pickleball App, or search for your city instead.',
      );
      return;
    }
    setSavingArea(true);
    const place = await describeCoords(location.lat, location.lng);
    await persistArea(place);
  }

  async function runSearch() {
    const term = searchTerm.trim();
    if (term.length < 3) return;
    setSearching(true);
    try {
      const place = await searchPlace(term);
      if (!place) {
        Alert.alert('No match', `Could not find "${term}". Try a city and state, like "Sarasota, FL".`);
        return;
      }
      await persistArea(place);
    } finally {
      setSearching(false);
    }
  }

  const savedLabel = savedArea && (savedArea.city || savedArea.state)
    ? [savedArea.city, savedArea.state].filter(Boolean).join(', ')
    : null;
  const savedHasCoords = savedArea?.lat != null && savedArea?.lng != null;

  // ── Persisted discovery / privacy preferences ──
  const { settings, update } = useLocationSettings();

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <StatusBar style={statusBarStyle} />

      {/* ── Header ── */}
      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={() => goBack()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={20} color={th.info} />
          <Text style={s.backText}>Back</Text>
        </TouchableOpacity>
        <Text style={s.headerTitle}>Location</Text>
        <View style={{ width: 80 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 40 }]}
      >
        {/* ── Current Location ── */}
        <SectionHeader label="CURRENT LOCATION" />
        <Group>
          <View style={s.locationCard}>
            {/* Pin icon */}
            <View style={s.pinCircle}>
              <Ionicons name="location" size={22} color={th.accent} />
            </View>

            {/* City + timestamp */}
            <View style={s.locationInfo}>
              <Text style={s.locationCity}>{cityLabel}</Text>
              <Text style={s.locationTime}>Last updated: {relativeTime(updatedAt)}</Text>
              <TouchableOpacity
                style={s.refreshRow}
                activeOpacity={0.7}
                onPress={() => { void location.refresh(); }}
                disabled={location.loading}
              >
                {location.loading ? (
                  <ActivityIndicator size="small" color={th.info} />
                ) : (
                  <Ionicons name="refresh" size={14} color={th.info} />
                )}
                <Text style={s.refreshText}>
                  {location.loading ? 'Refreshing…' : 'Refresh Location'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Source badge — GPS when a real fix is available, else approximate */}
            {location.isFallback ? (
              <View style={[s.gpsBadge, s.approxBadge]}>
                <Ionicons name="help-circle" size={13} color={th.textSecondary} />
                <Text style={[s.gpsBadgeText, { color: th.textSecondary }]}>APPROX</Text>
              </View>
            ) : (
              <View style={s.gpsBadge}>
                <Ionicons name="checkmark-circle" size={13} color={th.success} />
                <Text style={s.gpsBadgeText}>GPS</Text>
              </View>
            )}
          </View>
        </Group>

        {/* ── Your Area (SAVED, unlike the block above) ── */}
        <SectionHeader label="YOUR AREA" />
        <Group>
          <View style={s.areaCard}>
            <View style={s.areaTop}>
              <View style={s.pinCircle}>
                <Ionicons name="map" size={20} color={th.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.areaLabel}>
                  {areaLoading ? 'Loading…' : savedLabel ?? 'Not set'}
                </Text>
                <Text style={s.areaSub}>
                  {areaLoading
                    ? ' '
                    : savedHasCoords
                      ? 'Used for distances, nearby games and partner matching.'
                      : 'Set this to see distances and be matched with players near you.'}
                </Text>
              </View>
            </View>

            <View style={s.areaActions}>
              <TouchableOpacity
                style={[s.areaBtn, s.areaBtnPrimary]}
                onPress={() => { void applyDeviceLocation(); }}
                disabled={savingArea || location.loading}
                activeOpacity={0.85}
              >
                {savingArea ? (
                  <ActivityIndicator size="small" color={th.textPrimary} />
                ) : (
                  <>
                    <Ionicons name="navigate" size={15} color={th.textPrimary} />
                    <Text style={s.areaBtnPrimaryText}>Use current location</Text>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={s.areaBtn}
                onPress={() => setSearchOpen((v) => !v)}
                disabled={savingArea}
                activeOpacity={0.85}
              >
                <Ionicons name="search" size={15} color={th.textSecondary} />
                <Text style={s.areaBtnText}>Search</Text>
              </TouchableOpacity>
            </View>

            {/* The fallback path, and the one that matters when permission is
                denied or the area wanted is not the one being stood in. */}
            {searchOpen && (
              <View style={s.areaSearchRow}>
                <TextInput
                  style={s.areaSearchInput}
                  placeholder="City, State"
                  placeholderTextColor={th.textSecondary}
                  value={searchTerm}
                  onChangeText={setSearchTerm}
                  autoCapitalize="words"
                  autoCorrect={false}
                  returnKeyType="search"
                  onSubmitEditing={() => { void runSearch(); }}
                  accessibilityLabel="Search for a city"
                />
                <TouchableOpacity
                  style={s.areaSearchGo}
                  onPress={() => { void runSearch(); }}
                  disabled={searching || searchTerm.trim().length < 3}
                  activeOpacity={0.85}
                >
                  {searching
                    ? <ActivityIndicator size="small" color={th.onPrimary} />
                    : <Ionicons name="arrow-forward" size={16} color={th.onPrimary} />}
                </TouchableOpacity>
              </View>
            )}
          </View>
        </Group>

        {/* ── Discovery Preferences ── */}
        <SectionHeader label="DISCOVERY PREFERENCES" />
        <Group>
          <RadiusControl
            label="Tournament Radius"
            sub="Show tournaments within this distance"
            options={['10 mi', '25 mi', '50 mi', '100 mi', 'Unlimited']}
            value={settings.tournamentRadius}
            onChange={(v) => update({ tournamentRadius: v })}
          />
          <Div />
          <RadiusControl
            label="Community Play Radius"
            sub="Show community play within this distance"
            options={['10 mi', '25 mi', '50 mi', '100 mi']}
            value={settings.communityRadius}
            onChange={(v) => update({ communityRadius: v })}
          />
          <Div />
          <RadiusControl
            label="Partner Finder Radius"
            sub="Find partners within this distance"
            options={['10 mi', '25 mi', '50 mi', 'Statewide']}
            value={settings.partnerRadius}
            onChange={(v) => update({ partnerRadius: v })}
          />
          <Div />
          <RadiusControl
            label="Marketplace Radius"
            sub="Find paddles and sellers within this distance"
            options={['Local Only', '25 mi', '50 mi', '100 mi']}
            value={settings.marketplaceRadius}
            onChange={(v) => update({ marketplaceRadius: v })}
          />
          <Div />
          <ToggleRow
            label="Willing to Ship"
            sub="Show listings that offer shipping"
            value={settings.willingToShip}
            onChange={(v) => update({ willingToShip: v })}
            last
          />
        </Group>

        {/* ── Travel Preferences ── */}
        <SectionHeader label="TRAVEL PREFERENCES" />
        <Group>
          <IconToggleRow
            icon="location-outline"
            label="Local Events"
            sub="Events near your area"
            value={settings.localEvents}
            onChange={(v) => update({ localEvents: v })}
          />
          <IconToggleRow
            icon="map-outline"
            label="Regional Events"
            sub="Events in surrounding regions"
            value={settings.regionalEvents}
            onChange={(v) => update({ regionalEvents: v })}
          />
          <IconToggleRow
            icon="airplane-outline"
            label="Major Events"
            sub="Events in major cities"
            value={settings.majorEvents}
            onChange={(v) => update({ majorEvents: v })}
          />
          <IconToggleRow
            icon="globe-outline"
            label="National Events"
            sub="Nationwide events"
            value={settings.nationalEvents}
            onChange={(v) => update({ nationalEvents: v })}
            last
          />
        </Group>

        {/* ── Privacy ── */}
        <SectionHeader label="PRIVACY" />
        <Group>
          <IconToggleRow
            icon="bar-chart-outline"
            label="Show City on Profile"
            sub="Display your city to other players"
            value={settings.showCity}
            onChange={(v) => update({ showCity: v })}
          />
          <IconToggleRow
            icon="locate-outline"
            label="Show Exact Location"
            sub="Display your exact location to other players"
            value={settings.showExactLocation}
            onChange={(v) => update({ showExactLocation: v })}
          />
          <IconToggleRow
            icon="people-outline"
            label="Allow Distance Matching"
            sub="Allow the app to use location for better matches"
            value={settings.allowDistanceMatch}
            onChange={(v) => update({ allowDistanceMatch: v })}
            last
          />
        </Group>

        {/* ── Footer ── */}
        <View style={s.footer}>
          <Ionicons name="lock-closed-outline" size={13} color={th.textSecondary} />
          <Text style={s.footerText}>Changes are saved automatically</Text>
        </View>
      </ScrollView>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.surface },

  // Header
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: th.surface, borderBottomWidth: 1, borderBottomColor: th.border,
    paddingHorizontal: 8, paddingVertical: 12,
  },
  backBtn: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minWidth: 80 },
  backText: { color: th.info, fontSize: 17, fontWeight: '400' },
  headerTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },

  scroll: { padding: 20 },

  // Section header
  sectionHeader: {
    color: th.textSecondary, fontSize: text.sectionLabel.size, fontWeight: '800',
    letterSpacing: text.sectionLabel.letterSpacing, textTransform: 'uppercase',
    marginBottom: 8, marginTop: 24, paddingHorizontal: 4,
  },

  // Group
  group: {
    backgroundColor: th.surface, borderRadius: shape.panel,
    borderWidth: 1, borderColor: th.border, overflow: 'hidden',
  },

  // Divider
  div: { height: StyleSheet.hairlineWidth, backgroundColor: th.border, marginLeft: 16 },

  // Current location card
  // ── Your Area ──
  areaCard: { paddingHorizontal: 16, paddingVertical: 14, gap: 12 },
  areaTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  areaLabel: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700' },
  areaSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 2, lineHeight: 17 },
  areaActions: { flexDirection: 'row', gap: 8 },
  areaBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    height: 40, paddingHorizontal: 14, borderRadius: shape.cta,
    borderWidth: 1.5, borderColor: th.border, backgroundColor: th.background,
  },
  areaBtnPrimary: { flex: 1, borderColor: th.accentBorder, backgroundColor: th.accentBg },
  areaBtnPrimaryText: { color: th.textPrimary, fontSize: text.action.size, fontWeight: '800' },
  areaBtnText: { color: th.textSecondary, fontSize: text.action.size, fontWeight: '700' },
  areaSearchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  areaSearchInput: {
    flex: 1, height: 40, borderRadius: shape.cta, paddingHorizontal: 12,
    borderWidth: 1, borderColor: th.border, backgroundColor: th.background,
    color: th.textPrimary, fontSize: text.body.size, fontWeight: '500',
  },
  areaSearchGo: {
    width: 40, height: 40, borderRadius: shape.cta,
    backgroundColor: th.primary, alignItems: 'center', justifyContent: 'center',
  },

  locationCard: {
    flexDirection: 'row', alignItems: 'flex-start',
    paddingHorizontal: 16, paddingVertical: 16, gap: 12,
  },
  pinCircle: {
    width: 46, height: 46, borderRadius: 23,
    backgroundColor: th.accentBg, borderWidth: 1, borderColor: th.accentBorder,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  locationInfo: { flex: 1, gap: 3 },
  locationCity: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  locationTime: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  refreshRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  refreshText: { color: th.info, fontSize: text.caption.size, fontWeight: '500' },
  gpsBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: th.successBg, borderRadius: shape.pill,
    paddingHorizontal: 10, paddingVertical: 5,
    borderWidth: 1, borderColor: 'rgba(52,199,89,0.25)',
    flexShrink: 0,
  },
  gpsBadgeText: { color: th.success, fontSize: text.chipValue.size, fontWeight: '800' },
  approxBadge: { backgroundColor: th.background, borderColor: th.border },

  // Radius control
  radiusWrap: { paddingHorizontal: 16, paddingVertical: 14 },
  radiusHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 },
  radiusLabel: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', marginBottom: 2 },
  radiusSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  // Segmented row
  segRow: {
    flexDirection: 'row',
    borderWidth: 1, borderColor: th.border, borderRadius: shape.cta, overflow: 'hidden',
  },
  segBtn: {
    flex: 1, paddingVertical: 9, alignItems: 'center', justifyContent: 'center',
    backgroundColor: th.surface, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: th.border,
  },
  segFirst: {},
  segLast: { borderRightWidth: 0 },
  segActive: { backgroundColor: th.accent },
  segText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  segTextActive: { color: th.onGold, fontWeight: '700' },

  // Toggle rows
  toggleRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 12, gap: 12,
  },
  iconCircle: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: th.accentBg, borderWidth: 1, borderColor: th.accentBorder,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  toggleText: { flex: 1 },
  toggleLabel: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', marginBottom: 2 },
  toggleSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  // Footer
  footer: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, marginTop: 28,
  },
  footerText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
});
