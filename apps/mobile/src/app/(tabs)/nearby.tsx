import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, TextInput,
  ScrollView, Animated, Image, ActivityIndicator, Modal, Pressable, Switch,
} from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
import { facilityAccessColors } from '@/lib/facilityAccessColors';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import {
  fetchFacilities,
  searchFacilitiesTiered,
  facilityAccessType,
  type FacilityWithPrimaryPhoto,
} from '@/lib/supabase/facilities';
import {
  fetchNearbyPlayEvents,
  type PlayEventWithMapFacility,
  type PlayEventType,
} from '@/lib/supabase/playEvents';
import {
  fetchNearbyTournaments,
  type TournamentWithMapFacility,
} from '@/lib/supabase/tournaments';
import { FALLBACK_LOCATION_LABEL, useCurrentLocation, type Coordinates } from '@/lib/location';
import { ExploreMap } from '@/components/ExploreMap';
import type { Region } from '@/components/ExploreMap.types';
import { PickleballIcon, AppIcon, PressableCTA } from '@/components';
import { useSession } from '@/hooks/useSession';
import { useTournamentBookmarks } from '@/hooks/useTournamentBookmarks';
import { usePlayEventBookmarks } from '@/hooks/usePlayEventBookmarks';
import { useSlideMenu } from '@/components/SlideMenu';
import { SKILL_RANGES, DISTANCE_STEPS } from '@/components/FindGamesFilterModal';
import { tabBarClearance } from '@/constants/tabBar';
import { setEventShell } from '@/lib/eventShellCache';   // F7 fix
import { eventCoverSource } from '@/lib/eventCover';

const SHEET_H = 230;
const DEFAULT_RADIUS_MILES = 20;
// Below this, a query is too broad to be worth a round trip — a single
// character matches most of the directory through the RPC's ilike, so we stay
// on the plain proximity fetch until there's something to actually search for.
const MIN_SEARCH_LEN = 2;
const DEFAULT_REGION_DELTA = 0.22;

// Theme-backed alias

type Category = 'community' | 'tournament' | 'court';
type AccessFilter = 'all' | 'public' | 'membership' | 'private';

type ExplorePin = {
  id: string;
  category: Category;
  name: string;
  photo: string;
  datetime: string;
  distance: string;
  skillLevel: string;
  skillMin?: number | null;
  skillMax?: number | null;
  distanceMi?: number;
  players: number;
  maxPlayers: number;
  courts?: number;
  latitude: number;
  longitude: number;
  detailRoute: string;
  facilityData?: FacilityWithPrimaryPhoto;
  eventType?: PlayEventType;
};

function locationToRegion(coords: Coordinates): Region {
  return {
    latitude: coords.lat,
    longitude: coords.lng,
    latitudeDelta: DEFAULT_REGION_DELTA,
    longitudeDelta: DEFAULT_REGION_DELTA,
  };
}

function distanceMiles(from: Coordinates, to: Coordinates): number {
  const toRad = (deg: number) => deg * Math.PI / 180;
  const earthMiles = 3958.8;
  const dLat = toRad(to.lat - from.lat);
  const dLng = toRad(to.lng - from.lng);
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * earthMiles * Math.asin(Math.sqrt(a));
}

function formatEventDateTime(e: PlayEventWithMapFacility): string {
  const shortDate = e.event_date
    ? new Date(e.event_date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    : '';
  const timeStr = e.start_time
    ? new Date(`1970-01-01T${e.start_time}`).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    : '';
  return [shortDate, timeStr].filter(Boolean).join(' • ');
}

function playEventToPin(e: PlayEventWithMapFacility, origin: Coordinates): ExplorePin | null {
  if (!e.facility) return null;
  const skillStr = e.skill_min != null && e.skill_max != null
    ? `${e.skill_min} – ${e.skill_max}`
    : e.skill_min != null ? `${e.skill_min}+` : 'All Levels';
  const eventCoords = { lat: Number(e.facility.latitude), lng: Number(e.facility.longitude) };
  const distMi = distanceMiles(origin, eventCoords);
  return {
    id: e.id,
    category: 'community',
    name: e.name,
    // Deliberately NOT eventCoverSource(): PinPhoto already has its own
    // fallback for a missing photo — player initials on a small map pin — and
    // routing a cover-less event through the bundled stock court photo would
    // replace that working design with a less useful one for this surface.
    photo: e.cover_url ?? '',
    datetime: formatEventDateTime(e),
    distance: `${distMi.toFixed(1)} mi away`,
    distanceMi: distMi,
    skillLevel: skillStr,
    skillMin: e.skill_min ?? null,
    skillMax: e.skill_max ?? null,
    players: e._participantCount,
    maxPlayers: e.max_players,
    latitude: eventCoords.lat,
    longitude: eventCoords.lng,
    detailRoute: `/community/${e.id}`,
    eventType: e.event_type,
  };
}

function tournamentToPin(t: TournamentWithMapFacility, origin: Coordinates): ExplorePin | null {
  if (!t.facility) return null;
  const skillStr = t.skillMin > 0 && t.skillMax > 0
    ? `${t.skillMin} – ${t.skillMax}`
    : t.skillMin > 0 ? `${t.skillMin}+` : 'All Levels';
  const tCoords = { lat: t.facility.latitude, lng: t.facility.longitude };
  const distMi = distanceMiles(origin, tCoords);
  return {
    id: t.id,
    category: 'tournament',
    name: t.name,
    photo: t.coverImgUrl ?? '',
    datetime: t.date,
    distance: `${distMi.toFixed(1)} mi away`,
    distanceMi: distMi,
    skillLevel: skillStr,
    skillMin: t.skillMin > 0 ? t.skillMin : null,
    skillMax: t.skillMax > 0 ? t.skillMax : null,
    players: t.spotsFilled,
    maxPlayers: t.drawSize,
    latitude: tCoords.lat,
    longitude: tCoords.lng,
    detailRoute: `/tournament/${t.id}`,
  };
}

function facilityToPin(f: FacilityWithPrimaryPhoto): ExplorePin {
  const access = facilityAccessType(f);
  const distMi = f.distanceMeters != null ? f.distanceMeters / 1609.344 : null;
  // Out-of-radius search results can be a thousand miles out, where "1266.0 mi
  // away" is both hard to read and less useful than knowing where it actually
  // is — so far results lead with the place and round the distance off.
  const distLabel = distMi == null
    ? `${f.city}, ${f.state}`
    : distMi >= 100
      ? `${f.city}, ${f.state} · ${Math.round(distMi).toLocaleString()} mi`
      : `${distMi.toFixed(1)} mi away`;
  const accessLabel = access === 'public' ? 'Public' : access === 'membership' ? 'Membership' : 'Private';
  return {
    id:          f.id,
    category:    'court',
    name:        f.name,
    photo:       f.primaryPhotoUrl ?? '',
    datetime:    accessLabel,
    distance:    distLabel,
    // Both search tiers now come from the proximity RPC, so a court always has
    // a real distance to sort and label with — including out-of-radius ones.
    distanceMi:  distMi ?? undefined,
    skillLevel:  `${f.court_count} Court${f.court_count !== 1 ? 's' : ''}`,
    players:     0,
    maxPlayers:  0,
    courts:      f.court_count,
    latitude:    Number(f.latitude),
    longitude:   Number(f.longitude),
    detailRoute: `/facility/${f.id}`,
    facilityData: f,
  };
}

const TABS: { key: Category; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'community',  label: 'Community Play', icon: 'people-outline'  },
  { key: 'court',      label: 'Courts',         icon: 'apps-outline'    },
  { key: 'tournament', label: 'Tournaments',    icon: 'trophy-outline'  },
];

const RADIUS_OPTIONS = [5, 10, 20, 50] as const;

// ─── Saving a pin ─────────────────────────────────────────────────────────────
//
// Both card layouts showed a bookmark icon with no onPress — decoration, and
// with no saved state read it could never even render filled.
//
// Two of the three categories have real backing: tournament_bookmarks and
// saved_play_events, through the same shared hooks the detail screens use, so
// a save made here shows up in Saved Events and (for tournaments) on the web.
// COURTS HAVE NO SAVE CONCEPT ANYWHERE — no table, no lib, no other surface —
// so a court pin renders no icon at all rather than an inert or greyed one.
// A present-but-dead control is the defect this change exists to remove.
//
// The hooks are called ONCE, in ExploreScreen, and handed down. Calling them
// per card would fetch the whole bookmark set once per row.

type PinBookmarks = {
  /** False when signed out: the hooks no-op without a session, so the icon hides. */
  enabled: boolean;
  isSaved: (pin: ExplorePin) => boolean;
  toggle: (pin: ExplorePin) => void;
};

function usePinBookmarks(): PinBookmarks {
  const { user } = useSession();
  const tournaments = useTournamentBookmarks();
  const playEvents = usePlayEventBookmarks();

  const isSaved = useCallback((pin: ExplorePin) => (
    pin.category === 'tournament' ? tournaments.isBookmarked(pin.id)
      : pin.category === 'community' ? playEvents.isBookmarked(pin.id)
        : false
  ), [tournaments, playEvents]);

  const toggle = useCallback((pin: ExplorePin) => {
    if (pin.category === 'tournament') void tournaments.toggleBookmark(pin.id);
    else if (pin.category === 'community') void playEvents.toggleBookmark(pin.id);
  }, [tournaments, playEvents]);

  return { enabled: !!user?.id, isSaved, toggle };
}

function PinBookmarkButton({
  pin, bookmarks, size, containerStyle,
}: {
  pin: ExplorePin;
  bookmarks: PinBookmarks;
  size: number;
  /** Layout within the parent row — goes on the animated wrapper, not the
   *  inner Pressable, which is inert for positioning. */
  containerStyle?: StyleProp<ViewStyle>;
}) {
  const { roles: th } = useTheme();
  if (!bookmarks.enabled || pin.category === 'court') return null;

  const saved = bookmarks.isSaved(pin);
  return (
    <PressableCTA
      containerStyle={containerStyle}
      onPress={() => bookmarks.toggle(pin)}
      // A toggle, so the pulse fires only on the false -> true edge: saving
      // bounces, un-saving does not. The selection haptic fires either way.
      hapticType="light"
      pulseOn={saved}
      hitSlop={8}
      accessibilityLabel={saved ? `Remove ${pin.name} from saved` : `Save ${pin.name}`}
    >
      <Ionicons
        name={saved ? 'bookmark' : 'bookmark-outline'}
        size={size}
        color={saved ? th.accent : th.textSecondary}
      />
    </PressableCTA>
  );
}

function PinPhoto({
  uri, name, style,
}: {
  uri: string;
  name: string;
  style: object;
}) {
  const ph = useThemedStyles(phStyles);
  const { roles: th } = useTheme();
  if (uri) {
    return <Image source={{ uri }} style={style} resizeMode="cover" />;
  }
  const initials = name
    .split(' ')
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <View style={[style, ph.wrap]}>
      <PickleballIcon size={22} color={th.accent} style={{ marginBottom: 4 }} />
      <Text style={ph.initials}>{initials}</Text>
    </View>
  );
}

const phStyles = (th: ThemeRoles) => StyleSheet.create({
  wrap: { backgroundColor: th.primary, alignItems: 'center', justifyContent: 'center' },
  initials: { color: th.accent, fontSize: 13, fontWeight: '900', letterSpacing: 0.5 },
});


// ─── Facility bottom sheet ──────────────────────────────────────────────────────

const ACCESS_BADGE: Record<string, { label: string; bg: string; color: string }> = {
  public: { label: 'PUBLIC',     bg: '#DCFCE7', color: '#16A34A' },
  membership: { label: 'MEMBERSHIP', bg: '#FEF9C3', color: '#CA8A04' },
  private: { label: 'PRIVATE',    bg: '#FEE2E2', color: '#DC2626' },
};

function FacilityBottomSheet({
  facility, onDismiss, sheetY,
}: {
  facility: FacilityWithPrimaryPhoto;
  onDismiss: () => void;
  sheetY: Animated.Value;
}) {
  const fbs = useThemedStyles(fbsStyles);
  const bs = useThemedStyles(bsStyles);
  const { roles: th, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const access = facilityAccessType(facility);
  const badge  = ACCESS_BADGE[access];
  const ac     = facilityAccessColors(access, th, scheme);
  const dist   = facility.distanceMeters != null
    ? `${(facility.distanceMeters / 1609.344).toFixed(1)} mi`
    : null;

  const amenities: { icon: keyof typeof Ionicons.glyphMap; label: string; active: boolean }[] = [
    { icon: 'bulb-outline',    label: 'Lights',    active: facility.lighting  },
    { icon: 'man-outline',     label: 'Restrooms', active: facility.restrooms },
    { icon: 'water-outline',   label: 'Water',     active: facility.water     },
    { icon: 'car-outline',     label: 'Parking',   active: facility.parking   },
  ];

  return (
    <Animated.View
      style={[bs.wrap, { paddingBottom: tabBarClearance(insets.bottom), transform: [{ translateY: sheetY }] }]}
    >
      <View style={bs.handleWrap}><View style={bs.handle} /></View>
      <View style={[bs.card, { flexDirection: 'column' }]}>
        <View style={{ padding: 14, gap: 8 }}>
          {/* Top row */}
          <View style={bs.topRow}>
            <View style={[fbs.badge, { backgroundColor: ac.bg }]}>
              <Text style={[fbs.badgeText, { color: ac.color }]}>{badge.label}</Text>
            </View>
            <View style={bs.iconGroup}>
              {facility.verified && (
                <View style={fbs.verifiedBadge}>
                  <Ionicons name="shield-checkmark" size={12} color={th.info} />
                  <Text style={fbs.verifiedText}>VERIFIED</Text>
                </View>
              )}
              <TouchableOpacity style={bs.closeBtn} onPress={onDismiss} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel="Close">
                <Ionicons name="close" size={15} color={th.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Name */}
          <Text style={bs.title} numberOfLines={2}>{facility.name}</Text>

          {/* Location + distance */}
          <View style={bs.metaRow}>
            <View style={bs.metaItem}>
              <Ionicons name="location-outline" size={12} color={th.textSecondary} />
              <Text style={bs.metaText}>{facility.city}, {facility.state}</Text>
            </View>
            {dist && (
              <>
                <View style={bs.metaDot} />
                <Text style={bs.metaText}>{dist} away</Text>
              </>
            )}
          </View>

          {/* Court count */}
          <View style={bs.metaRow}>
            <View style={bs.metaItem}>
              <PickleballIcon size={12} color={th.textSecondary} />
              <Text style={bs.metaText}>
                {facility.court_count} courts
                {facility.indoor_courts > 0 && ` (${facility.indoor_courts} indoor)`}
                {facility.outdoor_courts > 0 && ` (${facility.outdoor_courts} outdoor)`}
              </Text>
            </View>
            {facility.surface_type && (
              <>
                <View style={bs.metaDot} />
                <Text style={bs.metaText}>{facility.surface_type}</Text>
              </>
            )}
          </View>

          {/* Amenities */}
          <View style={fbs.amenitiesRow}>
            {amenities.map(a => (
              <View key={a.label} style={[fbs.amenityChip, !a.active && fbs.amenityInactive]}>
                <Ionicons name={a.icon} size={13} color={a.active ? th.textPrimary : th.textSecondary} />
                <Text style={[fbs.amenityLabel, !a.active && fbs.amenityLabelInactive]}>{a.label}</Text>
              </View>
            ))}
          </View>

          {/* CTA */}
          {/* Deliberately does NOT dismiss the sheet first. onDismiss() clears
              selectedId, which re-renders every custom <Marker> on the live
              MKMapView at the same instant router.push() covers this screen --
              tearing down a marker view mid-update hard-crashes MapKit on iOS.
              PinSheet's equivalent CTA below already navigates without
              dismissing; this now matches it. The sheet stays open behind the
              pushed screen, which also preserves context on the way back. */}
          <TouchableOpacity
            style={bs.cta}
            activeOpacity={0.85}
            onPress={() => router.push(`/facility/${facility.id}` as never)}
          >
            <Text style={bs.ctaText}>View Details</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Animated.View>
  );
}

const fbsStyles = (th: ThemeRoles) => StyleSheet.create({
  badge: { flexDirection: 'row', borderRadius: shape.pill, paddingHorizontal: 9, paddingVertical: 3 },
  badgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  verifiedBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: th.infoBg, borderRadius: shape.pill, paddingHorizontal: 8, paddingVertical: 3 },
  verifiedText: { fontSize: 9, fontWeight: '800', color: th.info, letterSpacing: 0.4 },
  amenitiesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  // Was border-colour icon + text at 35% opacity: two fades stacked, so the
  // chips were nearly invisible (owner, 2026-11-25). "Inactive" usually means
  // "not listed yet", not "no" — so it reads as quieter, not as gone.
  amenityChip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: th.accentBorder, backgroundColor: th.accentBg, borderRadius: shape.pill, paddingHorizontal: 8, paddingVertical: 4 },
  amenityInactive: { borderColor: th.border, backgroundColor: 'transparent' },
  amenityLabel: { fontSize: 11, fontWeight: '700', color: th.textPrimary },
  amenityLabelInactive: { color: th.textSecondary, fontWeight: '600' },
});


// ─── Bottom sheet ───────────────────────────────────────────────────────────────

function BottomSheet({
  pin, onDismiss, sheetY, bookmarks,
}: {
  pin: ExplorePin;
  onDismiss: () => void;
  sheetY: Animated.Value;
  bookmarks: PinBookmarks;
}) {
  const bs = useThemedStyles(bsStyles);
  const { roles: th } = useTheme();
  const catLabel =
    pin.category === 'community'  ? 'COMMUNITY PLAY' :
    pin.category === 'tournament' ? 'TOURNAMENT'      : 'COURT';
  const catIcon: keyof typeof Ionicons.glyphMap =
    pin.category === 'community'  ? 'people-outline'  :
    pin.category === 'tournament' ? 'trophy-outline'   : 'apps-outline';
  const insets = useSafeAreaInsets();

  return (
    <Animated.View
      style={[bs.wrap, { paddingBottom: tabBarClearance(insets.bottom), transform: [{ translateY: sheetY }] }]}
    >
      {/* Drag handle */}
      <View style={bs.handleWrap}>
        <View style={bs.handle} />
      </View>

      {/* Card */}
      <View style={bs.card}>
        {/* Photo */}
        <PinPhoto uri={pin.photo} name={pin.name} style={bs.photo} />

        {/* Content */}
        <View style={bs.content}>
          {/* Category + bookmark */}
          <View style={bs.topRow}>
            <View style={bs.catRow}>
              <Ionicons name={catIcon} size={13} color={th.accent} />
              <Text style={bs.catLabel}>{catLabel}</Text>
            </View>
            <View style={bs.iconGroup}>
              <PinBookmarkButton pin={pin} bookmarks={bookmarks} size={20} />
              <TouchableOpacity style={bs.closeBtn} onPress={onDismiss} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel="Close">
                <Ionicons name="close" size={15} color={th.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Title */}
          <Text style={bs.title} numberOfLines={2}>{pin.name}</Text>

          {/* Date + distance */}
          <View style={bs.metaRow}>
            <View style={bs.metaItem}>
              <Ionicons name="calendar-outline" size={12} color={th.textSecondary} />
              <Text style={bs.metaText}>{pin.datetime}</Text>
            </View>
            <View style={bs.metaDot} />
            <View style={bs.metaItem}>
              <Ionicons name="location-outline" size={12} color={th.textSecondary} />
              <Text style={bs.metaText}>{pin.distance}</Text>
            </View>
          </View>

          {/* Skill + players/courts */}
          <View style={bs.detailRow}>
            <View style={bs.skillPill}>
              <Text style={bs.skillText}>{pin.skillLevel}</Text>
            </View>
            <View style={bs.playersRow}>
              <AppIcon
                name={pin.category === 'court' ? 'pickleball' : 'people-outline'}
                size={12} color={th.textSecondary}
              />
              <Text style={bs.playersText}>
                {pin.category === 'court'
                  ? `${pin.courts} Courts`
                  : `${pin.players} / ${pin.maxPlayers} Players`}
              </Text>
            </View>
          </View>

          {/* CTA */}
          <TouchableOpacity
            style={bs.cta}
            activeOpacity={0.85}
            onPress={() => router.push(pin.detailRoute as never)}
          >
            <Text style={bs.ctaText}>View Details</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Animated.View>
  );
}

const bsStyles = (th: ThemeRoles) => StyleSheet.create({
  wrap: {
    position: 'absolute', left: 0, right: 0,
    bottom: 0,
    paddingHorizontal: 12,
    // paddingBottom is applied inline from tabBarClearance(insets.bottom).
  },
  handleWrap: { alignItems: 'center', paddingVertical: 8 },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: th.border },
  iconGroup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  closeBtn: {
    width: 26, height: 26, borderRadius: 13,
    backgroundColor: th.background, borderWidth: 1, borderColor: th.border,
    alignItems: 'center', justifyContent: 'center',
  },
  card: {
    backgroundColor: th.surface,
    borderRadius: shape.card,
    flexDirection: 'row',
    overflow: 'hidden',
    shadowColor: th.shadow, shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12, shadowRadius: 16, elevation: 8,
    borderWidth: 1, borderColor: th.border,
  },
  photo: { width: 110, height: 140 },
  content: { flex: 1, padding: 12, gap: 6 },

  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  catLabel: { color: th.accent, fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },

  title: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800', lineHeight: 20, marginTop: 2 },

  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  metaText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  metaDot: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: th.border },

  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  skillPill: {
    borderWidth: 1.5, borderColor: th.accent, borderRadius: shape.pill,
    paddingHorizontal: 9, paddingVertical: 3,
  },
  skillText: { color: th.accent, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },
  playersRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  playersText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  cta: {
    backgroundColor: th.primary, borderRadius: shape.cta,
    paddingVertical: 10, alignItems: 'center', marginTop: 4,
  },
  ctaText: { color: th.onPrimary, fontSize: text.action.size, fontWeight: '800' },
});

// ─── List card ──────────────────────────────────────────────────────────────────

function ListCard({ pin, bookmarks }: { pin: ExplorePin; bookmarks: PinBookmarks }) {
  const lc = useThemedStyles(lcStyles);
  const { roles: th } = useTheme();
  const catLabel =
    pin.category === 'community'  ? 'COMMUNITY PLAY' :
    pin.category === 'tournament' ? 'TOURNAMENT'      : 'COURT';
  const catIcon: keyof typeof Ionicons.glyphMap =
    pin.category === 'community'  ? 'people-outline'  :
    pin.category === 'tournament' ? 'trophy-outline'   : 'apps-outline';

  return (
    <TouchableOpacity
      style={lc.card}
      activeOpacity={0.85}
      onPress={() => router.push(pin.detailRoute as never)}
    >
      <PinPhoto uri={pin.photo} name={pin.name} style={lc.photo} />
      <View style={lc.content}>
        <View style={lc.catRow}>
          <Ionicons name={catIcon} size={12} color={th.accent} />
          <Text style={lc.catLabel}>{catLabel}</Text>
          <PinBookmarkButton pin={pin} bookmarks={bookmarks} size={17} containerStyle={{ marginLeft: 'auto' }} />
        </View>
        <Text style={lc.title} numberOfLines={1}>{pin.name}</Text>
        <View style={lc.metaRow}>
          <View style={lc.metaItem}>
            {/* A court has no date — facilityToPin puts the access type
                ("Public"/"Membership"/"Private") in this slot, so the calendar
                glyph only belongs on the event categories that really do
                carry a datetime here. */}
            {pin.category !== 'court' && (
              <Ionicons name="calendar-outline" size={11} color={th.textSecondary} />
            )}
            <Text style={lc.metaText}>{pin.datetime}</Text>
          </View>
          <View style={lc.metaItem}>
            <Ionicons name="location-outline" size={11} color={th.textSecondary} />
            <Text style={lc.metaText}>{pin.distance}</Text>
          </View>
        </View>
        <View style={lc.bottomRow}>
          <View style={lc.skillPill}>
            <Text style={lc.skillText}>{pin.skillLevel}</Text>
          </View>
          {pin.category === 'court' ? (
            <Text style={lc.sub}>{pin.courts} courts</Text>
          ) : (
            <Text style={lc.sub}>{pin.players} / {pin.maxPlayers} players</Text>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
}

const lcStyles = (th: ThemeRoles) => StyleSheet.create({
  card: {
    flexDirection: 'row', backgroundColor: th.surface,
    borderRadius: shape.card, borderWidth: 1, borderColor: th.border,
    overflow: 'hidden', marginBottom: 12,
  },
  photo: { width: 100, height: 120 },
  content: { flex: 1, padding: 12, gap: 5 },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  catLabel: { color: th.accent, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  title: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  metaRow: { gap: 4 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  bottomRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 },
  skillPill: {
    borderWidth: 1.5, borderColor: th.accent, borderRadius: shape.pill,
    paddingHorizontal: 8, paddingVertical: 2,
  },
  skillText: { color: th.accent, fontSize: text.microLabel.size, fontWeight: '700' },
  sub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
});

// ─── Screen ─────────────────────────────────────────────────────────────────────

// "Can't find a court?" -> the Add a court screen (Phase 4b, 2026-11-25).
// What the player searched for becomes the suggested name.
function AddCourtLink({ search }: { search: string }) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <TouchableOpacity
      style={s.addCourt}
      onPress={() => router.push({ pathname: '/facility/add', params: search.trim() ? { name: search.trim() } : {} } as never)}
      accessibilityRole="button"
    >
      <Ionicons name="add-circle-outline" size={18} color={th.textPrimary} />
      <Text style={s.addCourtText}>Can’t find a court? Add it</Text>
    </TouchableOpacity>
  );
}

export default function ExploreScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const location = useCurrentLocation();
  const { setTriggerVisible } = useSlideMenu();
  // Once for the whole screen, then handed to every card — see usePinBookmarks.
  const bookmarks = usePinBookmarks();

  // Hide the floating hamburger trigger while this screen is focused — the
  // header here has its own dedicated actions (Filters/Map), no menu access
  // needed. Restored on blur.
  useFocusEffect(
    useCallback(() => {
      setTriggerVisible(false);
      return () => setTriggerVisible(true);
    }, [setTriggerVisible]),
  );

  const [category,      setCategory]      = useState<Category>('community');
  const [view,          setView]          = useState<'map' | 'list'>('map');
  const [search,        setSearch]        = useState('');
  // Debounce before the courts search reaches the network — every keystroke
  // used to just re-filter the already-fetched, radius-limited pins, which
  // never found anything outside the current radius. See the facilities
  // fetch below: a query long enough to be worth searching switches to
  // searchFacilitiesTiered (in-radius matches first, then everywhere else).
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedId,    setSelectedId]    = useState<string | null>(null);
  const [accessFilter,  setAccessFilter]  = useState<AccessFilter>('all');
  const [facilities,    setFacilities]    = useState<FacilityWithPrimaryPhoto[]>([]);
  // Tier 2: matches outside radiusMiles, only ever populated while searching.
  // Deliberately kept out of the map (pins thousands of miles away either sit
  // offscreen or force a zoom-out that makes the local results unreadable) —
  // the list surfaces them under their own header instead.
  const [widerFacilities, setWiderFacilities] = useState<FacilityWithPrimaryPhoto[]>([]);
  const [facLoading,    setFacLoading]    = useState(false);
  const [liveCommunity, setLiveCommunity] = useState<ExplorePin[] | null>(null);
  const [liveTournaments, setLiveTournaments] = useState<ExplorePin[] | null>(null);
  const [region,        setRegion]        = useState<Region>(() => locationToRegion(location));
  const refreshLocation = location.refresh;

  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [radiusMiles,        setRadiusMiles]         = useState<number>(DEFAULT_RADIUS_MILES);
  const [selectedSkillLabels, setSelectedSkillLabels] = useState<string[]>([]);
  const [hideFullGames,      setHideFullGames]        = useState(false);
  // Same {0:5, 1:25, 2:50, 3:Any} mapping as the Find Games Customize sheet
  // (index.tsx), so "5 mi / 25 mi / 50 mi / Any distance" means the same
  // thing everywhere in the app.
  const [distanceIdx,        setDistanceIdx]          = useState(DISTANCE_STEPS.length - 1);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  function toggleSkillLabel(label: string) {
    setSelectedSkillLabels(prev => prev.includes(label) ? prev.filter(l => l !== label) : [...prev, label]);
  }

  const hasActiveFilters = category === 'court'
    ? accessFilter !== 'all' || radiusMiles !== DEFAULT_RADIUS_MILES
    : category === 'community'
      ? selectedSkillLabels.length > 0 || hideFullGames || distanceIdx < DISTANCE_STEPS.length - 1
      : false;

  const sheetY = useRef(new Animated.Value(SHEET_H + 60)).current;
  const origin = React.useMemo<Coordinates>(() => ({ lat: location.lat, lng: location.lng }), [location.lat, location.lng]);

  // Zillow-style "search this area": panning the map never refetches by
  // itself (courts are GPS + radiusMiles anchored, see fetchFacilities
  // below) — searchCenter overrides that anchor once the user explicitly
  // asks to search where they've panned to. null means "use GPS origin".
  const [searchCenter, setSearchCenter] = useState<Coordinates | null>(null);
  const [pannedCenter, setPannedCenter] = useState<Coordinates | null>(null);
  const effectiveOrigin = searchCenter ?? origin;
  const showSearchAreaBtn =
    category === 'court' && pannedCenter != null && distanceMiles(pannedCenter, effectiveOrigin) > 2;

  function handleMapRegionChangeComplete(nextRegion: Region) {
    setPannedCenter({ lat: nextRegion.latitude, lng: nextRegion.longitude });
  }

  function handleSearchThisArea() {
    if (!pannedCenter) return;
    setSearchCenter(pannedCenter);
    setPannedCenter(null);
  }

  // Re-center only when we mean to: on the first real GPS fix, and when the
  // locate button is pressed. Recentering on every coords change moved the
  // camera two or three times per visit (fallback → last-known → live fix) and
  // again on any GPS jitter, which read as the map scrolling by itself.
  const followRef = useRef(true);

  useEffect(() => {
    if (!followRef.current || location.isFallback) return;
    followRef.current = false;
    setRegion(locationToRegion(origin));
  }, [origin, location.isFallback]);

  useFocusEffect(
    React.useCallback(() => {
      void refreshLocation();
    }, [refreshLocation]),
  );

  // Courts. Split out from the events/tournaments fetch below so that typing in
  // the search box doesn't also re-request two lists that don't depend on the
  // query — it used to fire all three per keystroke burst, two of them wasted.
  useFocusEffect(
    React.useCallback(() => {
      let active = true;
      setFacLoading(true);
      const trimmedQuery = debouncedSearch.trim();

      // A real query searches in two tiers: matches inside radiusMiles, then
      // the nearest matches beyond it. Both come from the proximity RPC, so
      // both keep distance and distance ordering — the old single-query search
      // dropped lat/lng entirely to reach outside the radius, which cost every
      // result its distance and left them ordered alphabetically instead.
      const request = trimmedQuery.length >= MIN_SEARCH_LEN
        ? searchFacilitiesTiered({
            lat: effectiveOrigin.lat, lng: effectiveOrigin.lng, radiusMiles, query: trimmedQuery, limit: 50,
          })
        : fetchFacilities({ lat: effectiveOrigin.lat, lng: effectiveOrigin.lng, radiusMiles, limit: 50 })
            .then(near => ({ near, wider: [] }));

      request
        .then(({ near, wider }) => {
          if (!active) return;
          setFacilities(near);
          setWiderFacilities(wider);
        })
        .catch(err => console.warn('[Nearby] facilities search error:', err))
        .finally(() => { if (active) setFacLoading(false); });

      return () => { active = false; };
    }, [effectiveOrigin, radiusMiles, debouncedSearch]),
  );

  // Community events + tournaments. Location-anchored only — no query dep, on
  // purpose (see above); their search stays client-side over these pins.
  useFocusEffect(
    React.useCallback(() => {
      let active = true;
      fetchNearbyPlayEvents(20)
        .then(data => {
          if (!active) return;
          const pins = data.map(e => playEventToPin(e, effectiveOrigin)).filter((pin): pin is ExplorePin => pin != null);
          setLiveCommunity(pins.length > 0 ? pins : null);
          // F7 fix: seed the shell cache, same as Home/Events tab, so tapping
          // a community pin here also skips the full-screen loader on
          // community/[id]. No venue on ExplorePin — left blank, degrades
          // gracefully (an empty meta line in the shell hero).
          for (const pin of pins) {
            setEventShell(pin.id, { name: pin.name, photo: eventCoverSource(pin.photo), datetime: pin.datetime, venue: '' });
          }
        })
        .catch(() => { if (active) setLiveCommunity(null); });
      // Nearby's Tournaments filter previously showed two hardcoded
      // placeholder pins with stale dates and was never connected to real
      // data — this replaces that with a real fetch, same pattern as
      // community events above.
      fetchNearbyTournaments(20)
        .then(data => {
          if (!active) return;
          const pins = data.map(t => tournamentToPin(t, effectiveOrigin)).filter((pin): pin is ExplorePin => pin != null);
          setLiveTournaments(pins.length > 0 ? pins : null);
          // F7 fix: seed the shell cache from here too, same as Home.
          for (const pin of pins) {
            setEventShell(pin.id, { name: pin.name, photo: eventCoverSource(pin.photo), datetime: pin.datetime, venue: '' });
          }
        })
        .catch(() => { if (active) setLiveTournaments(null); });
      return () => { active = false; };
    }, [effectiveOrigin]),
  );

  const courtPins: ExplorePin[] = React.useMemo(() => {
    let facs = facilities;
    if (accessFilter !== 'all') {
      facs = facs.filter(f => facilityAccessType(f) === accessFilter);
    }
    return facs.map(facilityToPin);
  }, [facilities, accessFilter]);

  // Tier 2, same access filter. List-only — never merged into `pins`, which is
  // what the map renders.
  const widerCourtPins: ExplorePin[] = React.useMemo(() => {
    let facs = widerFacilities;
    if (accessFilter !== 'all') {
      facs = facs.filter(f => facilityAccessType(f) === accessFilter);
    }
    return facs.map(facilityToPin);
  }, [widerFacilities, accessFilter]);

  const communityPinsRaw = category === 'community'
    ? (liveCommunity ?? [])
    : (liveTournaments ?? []);

  // Skill/hide-full/distance only apply to Community Play, where we have real
  // skill_min/skill_max, live participant counts, and computed distance to
  // filter against. Distance mapping matches the Find Games Customize sheet
  // exactly (index.tsx) for consistency.
  const maxDistanceMi = { 0: 5, 1: 25, 2: 50 }[distanceIdx] as number | undefined;
  const communityPins = category === 'community'
    ? communityPinsRaw.filter(p => {
        if (hideFullGames && p.maxPlayers > 0 && p.players >= p.maxPlayers) return false;
        if (maxDistanceMi != null && p.distanceMi != null && p.distanceMi > maxDistanceMi) return false;
        if (selectedSkillLabels.length > 0) {
          if (p.skillMin == null && p.skillMax == null) return true; // no range set — always show
          const ranges = SKILL_RANGES.filter(r => selectedSkillLabels.includes(r.label));
          const overlaps = ranges.some(r => {
            const pMax = p.skillMax ?? p.skillMin ?? Infinity;
            const pMin = p.skillMin ?? -Infinity;
            const rMax = r.max ?? Infinity;
            return pMin <= rMax && pMax >= r.min;
          });
          if (!overlaps) return false;
        }
        return true;
      })
    : communityPinsRaw;
  const eventPins = communityPins;
  const pins = category === 'court' ? courtPins : eventPins;

  // Courts are already server-filtered by debouncedSearch (name/city/state/
  // postal_code/address — see the facilities fetch above), so re-filtering
  // by name here would wrongly drop matches found by city/state/address.
  // Community/tournament pins have no server-side search, so keep the
  // client-side name filter for those.
  const filteredPins = category === 'court'
    ? pins
    : search.trim()
      ? pins.filter(p => p.name.toLowerCase().includes(search.toLowerCase()))
      : pins;

  // Out-of-radius results exist for courts only; the list shows them under
  // their own header, the map never does.
  const widerPins = category === 'court' ? widerCourtPins : [];

  const selectedPin = filteredPins.find(p => p.id === selectedId) ?? null;

  useEffect(() => {
    if (selectedPin) {
      Animated.spring(sheetY, {
        toValue: 0,
        useNativeDriver: true,
        tension: 70,
        friction: 11,
      }).start();
    } else {
      Animated.timing(sheetY, {
        toValue: SHEET_H + 60,
        duration: 200,
        useNativeDriver: true,
      }).start();
    }
  }, [selectedPin, sheetY]);

  function handleSelectPin(id: string) {
    setSelectedId(prev => (prev === id ? null : id));
  }

  function handleDismissSheet() {
    setSelectedId(null);
  }

  function handleCategoryChange(cat: Category) {
    setCategory(cat);
    setSelectedId(null);
    setAccessFilter('all');
  }

  function handleLocate() {
    // Center on what we already know for instant feedback, then let the effect
    // above land on the fresh fix once it arrives.
    followRef.current = true;
    setSearchCenter(null);
    setPannedCenter(null);
    setRegion(locationToRegion(origin));
    void refreshLocation();
  }

  const locationLabel = location.isFallback
    ? `Using ${FALLBACK_LOCATION_LABEL}`
    : 'Using your location';

  return (
    <View style={s.root}>
      <StatusBar style={statusBarStyle} />

      <View style={[s.header, { paddingTop: insets.top + 10 }]}>
        <View style={s.headerLeft}>
          <Text style={s.title}>Explore</Text>
        </View>

        <View style={s.headerActions}>
          <TouchableOpacity
            style={s.headerBtn}
            activeOpacity={0.75}
            onPress={() => setFilterModalVisible(true)} accessibilityRole="button" accessibilityLabel="Filters">
            <Ionicons name="options-outline" size={20} color={th.accent} />
            {hasActiveFilters && <View style={s.headerBtnDot} />}
          </TouchableOpacity>
          <TouchableOpacity
            style={s.headerBtn}
            activeOpacity={0.75}
            onPress={() => {
              setView(v => v === 'map' ? 'list' : 'map');
              setSelectedId(null);
            }}
          >
            <Ionicons
              name={view === 'map' ? 'map-outline' : 'list-outline'}
              size={20}
              color={th.accent}
            />
            {/* The map deliberately omits out-of-radius matches; without this
                the only cue that they exist is switching to the list. */}
            {view === 'map' && widerPins.length > 0 && <View style={s.headerBtnDot} />}
          </TouchableOpacity>
        </View>
      </View>

      <View style={s.searchWrap}>
        <View style={s.searchBox}>
          <Ionicons name="search-outline" size={18} color={th.accent} />
          <TextInput
            style={s.searchInput}
            placeholder="Search courts and venues"
            placeholderTextColor={th.textSecondary}
            value={search}
            onChangeText={setSearch}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')} accessibilityRole="button" accessibilityLabel="Clear">
              <Ionicons name="close-circle" size={16} color={th.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
        <View style={s.locationStatus}>
          <Ionicons name={location.isFallback ? 'location-outline' : 'navigate-circle-outline'} size={13} color={th.textSecondary} />
          <Text style={s.locationStatusText}>{locationLabel}</Text>
          {location.loading && <ActivityIndicator size="small" color={th.accent} />}
        </View>
      </View>

      <View style={s.tabsWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.tabsRow}
        >
          {TABS.map(tab => {
            const active = category === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[s.tab, active && s.tabActive]}
                onPress={() => handleCategoryChange(tab.key)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name={tab.icon}
                  size={15}
                  color={active ? th.onPrimary : th.accent}
                />
                <Text style={[s.tabLabel, active && s.tabLabelActive]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {category === 'court' && (
        <View style={s.accessFilterWrap}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.accessFilterRow}>
            {(['all', 'public', 'membership', 'private'] as AccessFilter[]).map(f => (
              <TouchableOpacity
                key={f}
                style={[s.accessChip, accessFilter === f && s.accessChipActive]}
                onPress={() => { setAccessFilter(f); setSelectedId(null); }}
                activeOpacity={0.8}
              >
                <Text style={[s.accessChipLabel, accessFilter === f && s.accessChipLabelActive]}>
                  {f === 'all' ? 'All' : f.charAt(0).toUpperCase() + f.slice(1)}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      <View style={s.content}>
        {view === 'map' && (
          <>
            <ExploreMap
              pins={filteredPins}
              selectedId={selectedId}
              onSelectPin={handleSelectPin}
              region={region}
              onRegionChangeComplete={handleMapRegionChangeComplete}
              onLocate={handleLocate}
            />
            {showSearchAreaBtn && (
              <TouchableOpacity
                style={[s.searchAreaBtn, { top: insets.top + 96 }]}
                activeOpacity={0.85}
                onPress={handleSearchThisArea}
              >
                <Ionicons name="search" size={14} color={th.onPrimary} />
                <Text style={s.searchAreaBtnText}>Search this area</Text>
              </TouchableOpacity>
            )}
            {selectedPin?.facilityData ? (
              <FacilityBottomSheet
                facility={selectedPin.facilityData}
                onDismiss={handleDismissSheet}
                sheetY={sheetY}
              />
            ) : selectedPin ? (
              <BottomSheet
                pin={selectedPin}
                onDismiss={handleDismissSheet}
                sheetY={sheetY}
                bookmarks={bookmarks}
              />
            ) : null}

            {category === 'court' && facLoading && (
              <View style={[s.loadingOverlay, { bottom: tabBarClearance(insets.bottom) + 72 }]}>
                <ActivityIndicator size="small" color={th.textPrimary} />
              </View>
            )}
          </>
        )}

        {view === 'list' && (
          <ScrollView
            contentContainerStyle={[s.listContent, { paddingBottom: insets.bottom + 120 }]}
            showsVerticalScrollIndicator={false}
          >
            <Text style={s.listCount}>
              {filteredPins.length}{' '}
              {category === 'community' ? 'EVENTS' : category === 'tournament' ? 'TOURNAMENTS' : 'COURTS'} NEARBY
            </Text>
            {facLoading && category === 'court' ? (
              <ActivityIndicator style={{ marginTop: 40 }} color={th.textPrimary} />
            ) : filteredPins.length === 0 && widerPins.length === 0 ? (
              <View style={s.empty}>
                <Ionicons name="search-outline" size={36} color={th.border} />
                <Text style={s.emptyText}>No results found</Text>
                {category === 'court' && <AddCourtLink search={search} />}
              </View>
            ) : (
              <>
                {filteredPins.length === 0 ? (
                  <Text style={s.listNote}>Nothing within {radiusMiles} miles.</Text>
                ) : filteredPins.map(pin => (
                  <ListCard key={pin.id} pin={pin} bookmarks={bookmarks} />
                ))}
                {widerPins.length > 0 && (
                  <>
                    <Text style={[s.listCount, s.listSectionGap]}>OUTSIDE YOUR AREA</Text>
                    {widerPins.map(pin => (
                      <ListCard key={pin.id} pin={pin} bookmarks={bookmarks} />
                    ))}
                  </>
                )}
                {category === 'court' && <AddCourtLink search={search} />}
              </>
            )}
          </ScrollView>
        )}
      </View>

      <ExploreFilterModal
        visible={filterModalVisible}
        category={category}
        onClose={() => setFilterModalVisible(false)}
        accessFilter={accessFilter}
        onChangeAccessFilter={(f) => { setAccessFilter(f); setSelectedId(null); }}
        radiusMiles={radiusMiles}
        onChangeRadiusMiles={setRadiusMiles}
        selectedSkillLabels={selectedSkillLabels}
        onToggleSkillLabel={toggleSkillLabel}
        hideFullGames={hideFullGames}
        onChangeHideFullGames={setHideFullGames}
        distanceIdx={distanceIdx}
        onChangeDistanceIdx={setDistanceIdx}
      />
    </View>
  );
}

// ─── Filter modal ─────────────────────────────────────────────────────────────

function ExploreFilterModal({
  visible, category, onClose,
  accessFilter, onChangeAccessFilter,
  radiusMiles, onChangeRadiusMiles,
  selectedSkillLabels, onToggleSkillLabel,
  hideFullGames, onChangeHideFullGames,
  distanceIdx, onChangeDistanceIdx,
}: {
  visible: boolean;
  category: Category;
  onClose: () => void;
  accessFilter: AccessFilter;
  onChangeAccessFilter: (f: AccessFilter) => void;
  radiusMiles: number;
  onChangeRadiusMiles: (miles: number) => void;
  selectedSkillLabels: string[];
  onToggleSkillLabel: (label: string) => void;
  hideFullGames: boolean;
  onChangeHideFullGames: (value: boolean) => void;
  distanceIdx: number;
  onChangeDistanceIdx: (idx: number) => void;
}) {
  const fm = useThemedStyles(fmStyles);
  const { roles: th } = useTheme();
  const title =
    category === 'community' ? 'Filter Community Play' :
    category === 'court'     ? 'Filter Courts'         : 'Filter Tournaments';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={fm.backdrop} onPress={onClose}>
        <Pressable style={fm.sheet} onPress={() => {}}>
          <View style={fm.grabber} />

          <View style={fm.headerRow}>
            <Text style={fm.title}>{title}</Text>
            <TouchableOpacity onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={22} color={th.textPrimary} />
            </TouchableOpacity>
          </View>

          {category === 'community' && (
            <>
              <Text style={fm.sectionLabel}>MAX DISTANCE</Text>
              <View style={fm.chipRow}>
                {DISTANCE_STEPS.map((label, idx) => {
                  const active = idx === distanceIdx;
                  return (
                    <TouchableOpacity
                      key={label}
                      style={[fm.chip, active && fm.chipActive]}
                      onPress={() => onChangeDistanceIdx(idx)}
                      activeOpacity={0.8}
                    >
                      <Text style={[fm.chipText, active && fm.chipTextActive]}>{label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={fm.hint}>Same distance ranges used in Find Games.</Text>

              <Text style={fm.sectionLabel}>SKILL LEVEL</Text>
              <View style={fm.chipRow}>
                {SKILL_RANGES.map(range => {
                  const active = selectedSkillLabels.includes(range.label);
                  return (
                    <TouchableOpacity
                      key={range.label}
                      style={[fm.chip, active && fm.chipActive]}
                      onPress={() => onToggleSkillLabel(range.label)}
                      activeOpacity={0.8}
                    >
                      {active && <Ionicons name="checkmark" size={12} color={th.onPrimary} style={{ marginRight: 4 }} />}
                      <Text style={[fm.chipText, active && fm.chipTextActive]}>{range.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={fm.hint}>Leave blank to see all skill levels. Games with no skill range set always show.</Text>

              <View style={fm.toggleRow}>
                <View style={{ flex: 1 }}>
                  <Text style={fm.toggleLabel}>Hide Full Games</Text>
                  <Text style={fm.toggleSub}>Only show games with open spots</Text>
                </View>
                <Switch
                  value={hideFullGames}
                  onValueChange={onChangeHideFullGames}
                  trackColor={{ false: th.border, true: th.accent }}
                  thumbColor="#FFFFFF"
                />
              </View>
            </>
          )}

          {category === 'court' && (
            <>
              <Text style={fm.sectionLabel}>ACCESS TYPE</Text>
              <View style={fm.chipRow}>
                {(['all', 'public', 'membership', 'private'] as AccessFilter[]).map(f => {
                  const active = accessFilter === f;
                  return (
                    <TouchableOpacity
                      key={f}
                      style={[fm.chip, active && fm.chipActive]}
                      onPress={() => onChangeAccessFilter(f)}
                      activeOpacity={0.8}
                    >
                      <Text style={[fm.chipText, active && fm.chipTextActive]}>
                        {f === 'all' ? 'All' : f.charAt(0).toUpperCase() + f.slice(1)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={fm.sectionLabel}>MAX DISTANCE</Text>
              <View style={fm.chipRow}>
                {RADIUS_OPTIONS.map(miles => {
                  const active = radiusMiles === miles;
                  return (
                    <TouchableOpacity
                      key={miles}
                      style={[fm.chip, active && fm.chipActive]}
                      onPress={() => onChangeRadiusMiles(miles)}
                      activeOpacity={0.8}
                    >
                      <Text style={[fm.chipText, active && fm.chipTextActive]}>{miles} mi</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          )}

          {category === 'tournament' && (
            <Text style={fm.hint}>Tournament filters are coming soon.</Text>
          )}

          <TouchableOpacity style={fm.applyBtn} onPress={onClose} activeOpacity={0.88}>
            <Text style={fm.applyBtnText}>Apply</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const fmStyles = (th: ThemeRoles) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: th.surface,
    borderTopLeftRadius: 22, borderTopRightRadius: 22,
    paddingHorizontal: 20, paddingTop: 10, paddingBottom: 32,
  },
  grabber: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: th.border, alignSelf: 'center', marginBottom: 16,
  },
  headerRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: 20,
  },
  title: { color: th.textPrimary, fontSize: text.modalTitle.size, fontWeight: '900' },
  sectionLabel: {
    color: th.textPrimary, fontSize: text.sectionLabel.size, fontWeight: '800',
    letterSpacing: text.sectionLabel.letterSpacing, marginBottom: 10, marginTop: 4,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  chip: {
    flexDirection: 'row', alignItems: 'center',
    borderRadius: shape.pill, borderWidth: 1.5, borderColor: th.border,
    paddingHorizontal: 14, paddingVertical: 9, backgroundColor: th.background,
  },
  chipActive: { backgroundColor: th.primary, borderColor: th.primary },
  chipText: { color: th.textSecondary, fontSize: text.controlLabel.size, fontWeight: '700' },
  chipTextActive: { color: th.onPrimary },
  hint: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginBottom: 20 },
  toggleRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 12, marginBottom: 20,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: th.border,
  },
  toggleLabel: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700' },
  toggleSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 2 },
  applyBtn: {
    backgroundColor: th.accent, borderRadius: shape.cta,
    paddingVertical: 15, alignItems: 'center',
  },
  applyBtnText: { color: th.onAccent, fontSize: text.actionLarge.size, fontWeight: '800' },
});
const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.surface },

  // Header
  header: {
    flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between',
    paddingHorizontal: spacing.screenH, paddingBottom: 14,
    backgroundColor: th.surface,
  },
  headerLeft: { flex: 1 },
  title: { color: th.textPrimary, fontSize: text.pageTitle.size, fontWeight: '900', lineHeight: 32 },
  titleStar: { fontSize: 22 },
  headerActions: { flexDirection: 'row', gap: 8, paddingTop: 4 },
  headerBtn: {
    alignItems: 'center', justifyContent: 'center',
    width: 40, height: 40, borderRadius: 20,
    borderWidth: 1.5, borderColor: th.border,
    backgroundColor: th.surface,
    position: 'relative',
  },
  headerBtnDot: {
    position: 'absolute', top: 6, right: 7,
    width: 8, height: 8, borderRadius: 4,
    backgroundColor: th.accent, borderWidth: 1.5, borderColor: th.surface,
  },

  // Search
  searchWrap: {
    paddingHorizontal: spacing.screenH,
    paddingBottom: 12,
    backgroundColor: th.surface,
  },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: th.surface,
    borderWidth: 1.5, borderColor: th.border,
    borderRadius: shape.cta, paddingHorizontal: 14, height: 48,
  },
  searchInput: { flex: 1, color: th.textPrimary, fontSize: text.body.size, fontWeight: '500' },
  locationStatus: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 8, paddingHorizontal: 4 },
  locationStatusText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  // Category tabs
  tabsWrap: {
    backgroundColor: th.surface,
    borderBottomWidth: 1, borderBottomColor: th.border,
    paddingBottom: 12,
  },
  tabsRow: { paddingHorizontal: spacing.screenH, gap: 8 },
  tab: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 14, paddingVertical: 10,
    borderRadius: shape.pill, borderWidth: 1.5, borderColor: th.border,
    backgroundColor: th.surface,
  },
  tabActive: { backgroundColor: th.primary, borderColor: th.primary },
  tabLabel: { color: th.textPrimary, fontSize: text.controlLabel.size, fontWeight: '700' },
  tabLabelActive: { color: th.onPrimary },

  // Content area
  content: { flex: 1, position: 'relative' },

  // "Search this area" pill (Zillow-style pan-to-search)
  searchAreaBtn: {
    position: 'absolute', alignSelf: 'center', zIndex: 5,
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: th.primary, borderRadius: shape.pill,
    paddingHorizontal: 14, paddingVertical: 9,
    shadowColor: th.shadow, shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2, shadowRadius: 6, elevation: 5,
  },
  searchAreaBtnText: { color: th.onPrimary, fontSize: text.action.size, fontWeight: '800' },

  // List
  listContent: { padding: spacing.screenH },
  listCount: {
    color: th.textSecondary, fontSize: 10, fontWeight: '800',
    letterSpacing: 1.2, marginBottom: 14,
  },
  // Separates the out-of-radius section from the in-radius results above it.
  listSectionGap: {
    marginTop: 10, paddingTop: 18,
    borderTopWidth: 1, borderTopColor: th.border,
  },
  listNote: {
    color: th.textSecondary, fontSize: text.caption.size,
    fontWeight: '500', marginBottom: 4,
  },

  // Empty state
  empty: {
    alignItems: 'center', justifyContent: 'center',
    paddingVertical: 60, gap: 12,
  },
  emptyText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  addCourt: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    alignSelf: 'center', marginTop: 16, paddingVertical: 10, paddingHorizontal: 16,
    borderRadius: 999, borderWidth: 1, borderColor: th.border,
  },
  addCourtText: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '800' },

  // Access filter (courts tab)
  accessFilterWrap: {
    backgroundColor: th.surface,
    borderBottomWidth: 1, borderBottomColor: th.border,
    // Had no paddingTop, so the pills sat flush against the divider under the
    // category tabs. spacing.md matches tabsWrap's own paddingBottom, which
    // keeps one rhythm down the header instead of two.
    paddingTop: spacing.md, paddingBottom: spacing.md,
  },
  accessFilterRow: { paddingHorizontal: spacing.screenH, gap: 8 },
  accessChip: {
    paddingHorizontal: 14, paddingVertical: 7,
    borderRadius: shape.pill, borderWidth: 1.5, borderColor: th.border,
    backgroundColor: th.surface,
  },
  accessChipActive: { backgroundColor: th.accent, borderColor: th.accent },
  accessChipLabel: { color: th.textPrimary, fontSize: text.controlLabel.size, fontWeight: '700' },
  accessChipLabelActive: { color: th.onGold },

  // Loading overlay on map
  loadingOverlay: {
    position: 'absolute', alignSelf: 'center',
    backgroundColor: th.surface, borderRadius: shape.pill, padding: 10,
    shadowColor: th.shadow, shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12, shadowRadius: 6, elevation: 4,
  },
});




