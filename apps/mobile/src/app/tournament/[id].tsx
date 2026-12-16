import React, { useState, useCallback, useRef } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, Dimensions, Image, Modal, Pressable, Alert, ActivityIndicator,
  LayoutAnimation, Platform, UIManager, Animated,
} from 'react-native';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { fixedColors, spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
import { facilityAccessColors } from '@/lib/facilityAccessColors';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { goBack } from '@/lib/navigation';
import { getEventShell } from '@/lib/eventShellCache';   // F7 fix
import { isTournamentCompleted as fetchHasPublishedResults, hasAnyBracket } from '@/lib/supabase/brackets';
import { StatusChip, AddToCalendarButton, PressableCTA, Avatar, SoftButton } from '@/components';
import { getProfileInitials } from '@/lib/stats/myStats';
import { InfoTooltip } from '@/components/InfoTooltip';
import type { CalendarEventInput } from '@/lib/calendarEvents';
import { withLink } from '@/lib/calendarEvents';
import {
  getTournamentStatus,
  getPlayerRegistrationStatus,
  getTournamentStatusInfo,
  getPlayerRegStatusInfo,
  type TournamentStatusKey,
  type PlayerRegStatusKey,
} from '@/lib/tournamentStatus';
import { useSession } from '@/hooks/useSession';
import { useTournamentBookmarks } from '@/hooks/useTournamentBookmarks';
import { getRegistrationAvailability } from '@/lib/registrationGate';
import { balanceDueCents, effectiveEntryFeeCents } from '@/lib/tournamentFees';
import { fetchTournamentById } from '@/lib/supabase/tournaments';
import { fetchDivisionsForTournament } from '@/lib/supabase/divisions';
import { fetchPlayerHolds, fetchPlayerRegistrations } from '@/lib/supabase/registrations';
import { fetchFacilityById, facilityAccessType, type FacilityDetail } from '@/lib/supabase/facilities';
import LocationCard from '@/components/LocationCard';
import { resolveAmenities } from '@/lib/tournamentAmenities';
import { fetchDirectorStats, type DirectorStats } from '@/lib/supabase/directorStats';
import { fetchProfile, type UserProfile } from '@/lib/services/profile';
import { supabase } from '@/lib/supabase';
import { getOrCreateConversation } from '@/lib/conversationService';
import { useSupportContext } from '@/lib/support/supportContext';
import { appLinks } from '@/lib/appLinks';
import { shareEntity } from '@/lib/share';
import { eventCoverSource, EVENT_COVER_FILL } from '@/lib/eventCover';
import type { Tournament } from '@/lib/tournamentTypes';
import type { DivisionData } from '@/data/divisions';
import { formatLabel } from '@/lib/tournamentFormats';
import { useTournamentLive } from '@/hooks/useTournamentLive';
import { reportSilentFailure } from '@/lib/observability/reportError';

const { width: SW, height: SH } = Dimensions.get('window');
const HERO_H = SH * 0.44;

// Old-architecture Android needs this opt-in for LayoutAnimation; harmless no-op elsewhere.
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// Theme-backed alias — brand values resolve from @/theme.


// ─── Mock data ────────────────────────────────────────────────────────────────
// DIVISIONS imported from @/data/divisions — kept here as a shaped alias so
// DivisionRow props remain unchanged.

// Labels are deliberately short enough to stay on one line each at this width —
// the compact single-row strip below depends on it. Longer copy ("USAP
// Approved", "For All Players") wraps to two lines and makes the row ragged.
function splitHeroName(name: string): [string, string] {
  const idx = name.lastIndexOf(' ');
  if (idx === -1) return ['', name.toUpperCase()];
  return [name.slice(0, idx).toUpperCase(), name.slice(idx + 1).toUpperCase()];
}

function fmt(cents: number) { return `$${Math.round(cents / 100)}`; }

function fmtHeroDate(dateStr: string): string {
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return dateStr;
    return new Date(y, m - 1, d).toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

// registrationOpensAt/registrationClosesAt come back as full timestamptz
// strings — format both the date and local time (with zone abbreviation)
// for the Registration & Fees card. Returns null for an unset date so the
// caller can show a sensible fallback instead of "Invalid Date".
function fmtRegDateTime(iso: string | null | undefined): { date: string; time: string } | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return {
    date: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    time: d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }),
  };
}

// ─── Sub-components ───────────────────────────────────────────────────────────

type DivDisplayStatus = 'available' | 'waitlist' | 'held' | 'registered';

function DivisionRow({
  d, displayStatus, pastEvent, onPress,
}: {
  d: DivisionData;
  displayStatus?: DivDisplayStatus;
  pastEvent?: boolean;
  onPress?: () => void;
}) {
  const dr = useThemedStyles(drStyles);
  const { roles: th } = useTheme();
  const status: DivDisplayStatus = displayStatus ?? (d.status as DivDisplayStatus);
  // A past/completed tournament has nothing left to hold or register for —
  // grey the pill out regardless of what it would otherwise show, except
  // "Registered" which stays as a settled, positive outcome.
  const isPastInactive = !!pastEvent && status !== 'registered';
  const isDisabled = status === 'registered' || isPastInactive;
  // Fill of the registration bar, from the same numbers shown beside it.
  const fillPct = d.capacity > 0 ? Math.min(100, Math.round((d.registered / d.capacity) * 100)) : null;
  const barFill = isPastInactive ? dr.barPast :
    status === 'held'     ? dr.barHeld :
    status === 'waitlist' ? dr.barWait :
                            dr.barAvail;

  const pillStyle = isPastInactive ? [dr.statusBadge, dr.statusPast] :
    status === 'registered' ? [dr.statusBadge, dr.statusRegistered] :
    status === 'held'       ? [dr.statusBadge, dr.statusHeld]       :
    status === 'available'  ? [dr.statusBadge, dr.statusAvail]      :
                              [dr.statusBadge, dr.statusWait];

  const pillTextStyle = isPastInactive ? dr.statusTextPast :
    status === 'registered' ? dr.statusTextRegistered :
    status === 'held'       ? dr.statusTextHeld       :
    status === 'available'  ? dr.statusTextAvail      :
                              dr.statusTextWait;

  const pillText = isPastInactive ? 'Closed' :
    status === 'registered' ? 'Registered ✓' :
    status === 'held'       ? 'Held ✓'        :
    status === 'available'  ? 'Hold My Spot'  :
                              'Waitlist Only';

  const subText = isPastInactive ? 'Tournament Completed' :
    status === 'registered' ? "You're Registered" :
    status === 'held'       ? 'Tap to Register'   :
    status === 'available'  ? 'Spots Available'   :
                              'Join Waitlist';

  return (
    <TouchableOpacity
      style={dr.row}
      activeOpacity={isDisabled ? 1 : 0.75}
      onPress={isDisabled ? undefined : onPress}
    >
      {/* LEFT — name, then level pill + count, then registration bar
          (owner's reference, 2026-09-30; no date line: live divisions carry none) */}
      <View style={dr.center}>
        <Text style={dr.name} numberOfLines={2}>{d.name}</Text>
        <View style={dr.countRow}>
          <View style={[dr.levelBadge, { backgroundColor: d.levelNavy ? '#0A1228' : '#3A5070' }]}>
            <Text style={dr.levelText}>{d.level}</Text>
          </View>
          <Text style={[dr.countNum, status === 'waitlist' && { color: th.danger }]}>
            {d.registered} / {d.capacity}
          </Text>
          <Text style={dr.countLabel}>Registered</Text>
        </View>
        {fillPct !== null && (
          <View style={dr.barTrack}>
            <View style={[dr.barFill, barFill, { width: `${fillPct}%` }]} />
          </View>
        )}
      </View>

      {/* RIGHT — status pill with its subtext under it */}
      <View style={dr.statusCol}>
        <View style={pillStyle}>
          <Text style={[dr.statusText, pillTextStyle]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
            {pillText}
          </Text>
        </View>
        <Text style={[dr.statusSub, status === 'waitlist' && { color: th.danger }]} numberOfLines={1}>
          {subText}
        </Text>
      </View>

      <View style={dr.chevron}>
        {!isDisabled && <Ionicons name="chevron-forward" size={18} color={th.textSecondary} />}
      </View>
    </TouchableOpacity>
  );
}

const drStyles = (th: ThemeRoles) => StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 16, paddingLeft: 16, paddingRight: 8, gap: 10,
    borderBottomWidth: 1, borderBottomColor: th.border,
  },
  center: { flex: 1, minWidth: 0, gap: 8 },
  name: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },

  // Wraps: a long level ("3.5-3.75") pushes "Registered" to its own line
  // instead of into the status column.
  countRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 4 },
  levelBadge: {
    borderRadius: shape.badge, paddingHorizontal: 8, paddingVertical: 3,
  },
  levelText: { color: fixedColors.onStatus, fontSize: text.chipValue.size, fontWeight: '800' },
  countNum: { color: th.textPrimary, fontSize: text.rowValue.size, fontWeight: '800' },
  countLabel: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  // Registration bar: fill = registered / capacity, colour follows the status.
  barTrack: { height: 5, borderRadius: 3, backgroundColor: th.border, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },
  barAvail: { backgroundColor: th.success },
  barHeld: { backgroundColor: th.accent },
  barWait: { backgroundColor: th.danger },
  barPast: { backgroundColor: th.textSecondary },

  // Status pill with its subtext centred under it
  statusCol: { alignItems: 'center', flexShrink: 0, width: 116, gap: 6 },
  statusBadge: {
    alignSelf: 'stretch', alignItems: 'center',
    borderWidth: 1.5, borderRadius: shape.pill,
    paddingHorizontal: 8, paddingVertical: 7,
  },
  statusAvail: { borderColor: th.success, backgroundColor: th.successBg },
  statusWait: { borderColor: th.danger,   backgroundColor: th.dangerBg   },
  statusHeld: { borderColor: th.accent,  backgroundColor: th.accentSurface },
  statusRegistered: { borderColor: th.success, backgroundColor: th.successBg  },
  statusPast: { borderColor: th.border, backgroundColor: th.background   },
  // chipValue: the role for a value inside a chip (an availability flag).
  statusText: { fontSize: text.chipValue.size, fontWeight: '800' },
  statusTextAvail: { color: th.success },
  statusTextWait: { color: th.danger   },
  statusTextHeld: { color: th.accentDeep },
  statusTextRegistered: { color: th.success },
  statusTextPast: { color: th.textSecondary },
  statusSub: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '500' },
  chevron: { width: 18, alignItems: 'center' },
});

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function TournamentDetail() {
  const fc = useThemedStyles(fcStyles);
  const s = useThemedStyles(sStyles);
  const sheet = useThemedStyles(sheetStyles);
  const { roles: th, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  const { isBookmarked, toggleBookmark } = useTournamentBookmarks();
  const [holdTooltip, setHoldTooltip] = useState(false);
  const [heldDivIds, setHeldDivIds] = useState<Set<string>>(new Set());
  const [regDivIds, setRegDivIds]   = useState<Set<string>>(new Set());
  const [heldSpots, setHeldSpots]   = useState<import('@/lib/tournamentStore').HeldSpot[]>([]);
  const [tournament, setTournament] = useState<Tournament | null>(null);
  // F7 fix: `tournament` isn't in the focus effect's useCallback deps below
  // (it never was), so reading it directly there would close over a stale
  // value. A ref mirror gives the effect a live read without changing when
  // the callback identity itself changes.
  const tournamentRef = useRef<Tournament | null>(null);
  tournamentRef.current = tournament;
  const [divisions, setDivisions]   = useState<DivisionData[]>([]);
  const [loading, setLoading]       = useState(true);
  const { id } = useLocalSearchParams<{ id: string }>();
  // F7 fix: same shell-cache pattern as community/[id].tsx — a first-paint
  // hint only, read once, never a source of truth. Populated by Home's
  // tournaments effect.
  const [shell] = useState(() => getEventShell(id));

  // Measured, not hardcoded: this bar's height changes when the CTA stack
  // expands, so a constant would be wrong in one of the two states. Rounded
  // because the support registry re-registers on any change to the
  // serialized context, and a fractional height would churn every layout pass.
  const [ctaBarHeight, setCtaBarHeight] = useState(0);

  useSupportContext({
    feature: 'tournament',
    entityType: 'tournament',
    entityId: id,
    entityLabel: tournament?.name,
    bottomClearance: ctaBarHeight,
  });

  // Unknown keys are dropped and the list is capped at three, so a row written
  // by a newer build renders fewer chips here rather than breaking the strip.
  const amenities = resolveAmenities(tournament?.amenities);

  // Both the host card and the director sheet rendered this strip, each with
  // its own copy of the same hardcoded numbers — fixing only the visible one
  // would have left the other lying. One component now, so they cannot drift.
  function DirectorStatsRow() {
    if (!directorStats) return null;
    const { playersServed, tournamentsHosted } = directorStats;
    // A director with no history yet gets no strip, rather than a row of
    // zeroes presented as achievement.
    if (playersServed === 0 && tournamentsHosted === 0) return null;
    return (
      <>
        <View style={s.hostStat}>
          <Text style={s.hostStatNum}>{playersServed.toLocaleString()}</Text>
          <Text style={s.hostStatLabel}>{playersServed === 1 ? 'Player' : 'Players'}{'\n'}Served</Text>
        </View>
        <View style={s.hostStat}>
          <Text style={s.hostStatNum}>{tournamentsHosted.toLocaleString()}</Text>
          <Text style={s.hostStatLabel}>{tournamentsHosted === 1 ? 'Tournament' : 'Tournaments'}{'\n'}Hosted</Text>
        </View>
      </>
    );
  }

  const heroLine1 = tournament ? splitHeroName(tournament.name)[0] : '';
  const heroLine2 = tournament ? splitHeroName(tournament.name)[1] : '';

  const anyHeld       = heldDivIds.size > 0;
  const anyRegistered = regDivIds.size > 0;

  // Entry fee is charged PER PLAYER, in every format. On a doubles/mixed team
  // each player owes this amount individually and pays it separately (see
  // supabase/migrations/20260817010000_registration_team_payment_groups.sql),
  // so a pair pays this twice in total.
  //
  // This previously read "Team" for any tournament with a doubles division,
  // which described the opposite of what the server charges: a player saw
  // "$50 / Team" and was then charged $50 on their own.
  const entryUnitLabel = 'Player';

  const [tournamentStatusKey, setTournamentStatusKey] = useState<TournamentStatusKey>('open');
  const [playerRegStatus, setPlayerRegStatus] = useState<PlayerRegStatusKey | null>(null);
  const [hasBrackets, setHasBrackets] = useState(false);
  const [resultsAvailable, setResultsAvailable] = useState(false);
  const [facility, setFacility] = useState<FacilityDetail | null>(null);
  const [directorUserId, setDirectorUserId] = useState<string | null>(null);
  const [directorProfile, setDirectorProfile] = useState<UserProfile | null>(null);
  const [directorStats, setDirectorStats] = useState<DirectorStats | null>(null);
  const [msgingDirector, setMsgingDirector] = useState(false);
  const [directorModalVisible, setDirectorModalVisible] = useState(false);

  // CTA stack starts collapsed (Register Now only); scrolling up expands it
  // to all 3 actions, scrolling down collapses it back to just Register Now.
  // Animated with LayoutAnimation so the extra buttons ease in/out instead of
  // popping in abruptly.
  const [ctasExpanded, setCtasExpanded] = useState(false);
  const ctasExpandedRef = React.useRef(false);
  const lastScrollY = React.useRef(0);
  const setCtasExpandedAnimated = useCallback((next: boolean) => {
    if (ctasExpandedRef.current === next) return;
    ctasExpandedRef.current = next;
    LayoutAnimation.configureNext(LayoutAnimation.create(
      220,
      LayoutAnimation.Types.easeInEaseOut,
      LayoutAnimation.Properties.opacity,
    ));
    setCtasExpanded(next);
  }, []);
  // Hero pull-zoom, ported from community/[id].tsx. Native-driven so the
  // transform runs on the UI thread and keeps up even while JS is busy.
  const scrollY = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<ScrollView>(null);
  const sheetY = useRef(0);
  const locationY = useRef(0);
  const scrollToLocation = () => {
    scrollRef.current?.scrollTo({ y: Math.max(0, sheetY.current + locationY.current - 12), animated: true });
  };

  // Scale only — deliberately no translateY. Pulling down past the top (a
  // negative offset, iOS rubber-band) zooms in hard; scrolling up zooms gently
  // as the hero recedes, which is the only half Android sees since it has no
  // bounce by default. Staying at scale >= 1 means the image can never expose a
  // gap at the edges, which a parallax translate would. s.hero already has
  // overflow: 'hidden', so the scaled image is clipped to the hero.
  const heroScale = scrollY.interpolate({
    inputRange:  [-HERO_H, 0, HERO_H],
    outputRange: [2, 1, 1.2],
    extrapolate: 'clamp',
  });

  const onCtaScroll = useCallback((e: { nativeEvent: { contentOffset: { y: number } } }) => {
    const y = e.nativeEvent.contentOffset.y;
    const dy = y - lastScrollY.current;
    if (dy > 6) setCtasExpandedAnimated(true);
    else if (dy < -6) setCtasExpandedAnimated(false);
    lastScrollY.current = y;
  }, [setCtasExpandedAnimated]);

  // Named because two sections depend on it: the workspace banner and the
  // empty About prompt.
  const isThisDirector = !!user && user.id === directorUserId;

  const openDirectorDM = useCallback(async () => {
    if (!directorUserId) {
      Alert.alert('Director unavailable', 'This tournament has no director set up for messaging yet.');
      return;
    }
    if (!user) {
      Alert.alert('Sign in required', 'Please sign in to send messages.');
      return;
    }
    if (user.id === directorUserId) return;
    setMsgingDirector(true);
    try {
      const convId = await getOrCreateConversation(user.id, directorUserId);
      router.push(`/conversation/${convId}` as never);
    } catch (e: unknown) {
      Alert.alert('Could not open chat', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setMsgingDirector(false);
    }
  }, [directorUserId, user]);

  const handleShare = useCallback(async () => {
    if (!tournament) return;
    try {
      await shareEntity({ type: 'tournament', id: tournament.id, name: tournament.name });
    } catch {
      // User cancelled or the native share sheet was unavailable.
    }
  }, [tournament]);

  // Live: brackets being built and results being published, from any device.
  useTournamentLive(id, () => {
    hasAnyBracket(id).then(setHasBrackets).catch(reportSilentFailure('tournament:has-brackets'));
    fetchHasPublishedResults(id).then(setResultsAvailable).catch(reportSilentFailure('tournament:has-results'));
  });

  useFocusEffect(
    useCallback(() => {
      let active = true;
      async function load() {
        // F7 fix (same class as F3): don't tear an already-known tournament
        // back into a full loading state on a refocus. Only a cold load
        // (nothing on screen yet) blocks; a revisit refreshes in place.
        if (!tournamentRef.current) setLoading(true);
        const [t, divs] = await Promise.all([
          fetchTournamentById(id),
          fetchDivisionsForTournament(id),
        ]);
        if (!active) return;
        setTournament(t);
        setDivisions(divs);
        if (t) setTournamentStatusKey(getTournamentStatus(t));
        setDirectorUserId(t?.directorId ?? null);
        hasAnyBracket(id).then(b => { if (active) setHasBrackets(b); }).catch(reportSilentFailure('tournament:has-brackets'));
        setResultsAvailable(false);
        fetchHasPublishedResults(id).then(r => { if (active) setResultsAvailable(r); }).catch(reportSilentFailure('tournament:has-results'));
        setFacility(null);
        if (t?.facilityId) {
          fetchFacilityById(t.facilityId).then(f => { if (active) setFacility(f); }).catch(reportSilentFailure('tournament:facility'));
        }
        setDirectorProfile(null);
        setDirectorStats(null);
        if (t?.directorId) {
          fetchProfile(t.directorId).then(p => { if (active) setDirectorProfile(p); }).catch(reportSilentFailure('tournament:director-profile'));
          fetchDirectorStats(t.directorId).then(st => { if (active) setDirectorStats(st); }).catch(reportSilentFailure('tournament:director-stats'));
        }

        if (user?.id) {
          const [holds, regs] = await Promise.all([
            fetchPlayerHolds(user.id),
            fetchPlayerRegistrations(user.id),
          ]);
          if (!active) return;
          const myHolds = holds.filter(h => h.tournamentId === id);
          setHeldSpots(myHolds);
          setHeldDivIds(new Set(myHolds.map(h => h.divisionId)));
          setRegDivIds(new Set(regs.filter(r => r.tournamentId === id).map(r => r.divisionId)));
          const isReg = regs.some(r => r.tournamentId === id);
          const isHeld = holds.some(h => h.tournamentId === id);
          setPlayerRegStatus(isReg ? 'registered' : isHeld ? 'held' : null);
        }
        setLoading(false);
      }
      load();
      return () => { active = false; };
    }, [id, user?.id]),
  );

  if (loading || !tournament) {
    // F7 fix: same shell treatment as community/[id].tsx. A cache hit (the
    // card that navigated here already knew title/photo/date/venue) shows
    // that hero immediately instead of a full-screen loader over a screen
    // the user just saw; a cache miss (cold entry, deep link) falls back to
    // the original full-screen loader, unchanged.
    if (shell) {
      return (
        <View style={{ flex: 1, backgroundColor: th.background }}>
          <StatusBar style="light" />
          <View style={[s.topControls, { top: insets.top + 8 }]} pointerEvents="box-none">
            <TouchableOpacity style={s.topCircle} onPress={() => goBack()} activeOpacity={0.8}>
              <Ionicons name="chevron-back" size={22} color={fixedColors.onMedia} />
            </TouchableOpacity>
          </View>
          <View style={[s.hero, { height: HERO_H }]}>
            <Image source={shell.photo} style={EVENT_COVER_FILL} resizeMode="cover" />
            <LinearGradient
              colors={['rgba(0,0,0,0.25)', 'rgba(0,0,0,0.10)', 'rgba(0,0,0,0.72)']}
              locations={[0, 0.4, 1]}
              style={StyleSheet.absoluteFill}
            />
            <View style={[s.heroContent, { paddingTop: insets.top + 60 }]}>
              <Text style={s.heroLine1}>{splitHeroName(shell.name)[0]}</Text>
              <Text style={s.heroLine2}>{splitHeroName(shell.name)[1]}</Text>
              <View style={s.heroUnderline} />
              <View style={s.datePill}>
                <Text style={s.datePillText}>{shell.datetime}</Text>
              </View>
              <View style={s.locationRow}>
                <Ionicons name="location" size={14} color="rgba(255,255,255,0.9)" />
                <Text style={s.locationName}>{shell.venue}</Text>
              </View>
            </View>
          </View>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator size="large" color={th.accent} />
          </View>
        </View>
      );
    }
    return (
      <View style={{ flex: 1, backgroundColor: th.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={th.accent} />
      </View>
    );
  }

  // Add to Calendar: tournaments only ever store a plain calendar date
  // (event_date) with no time-of-day and no timezone anywhere in the schema
  // (see CALENDAR_INTEGRATION_PHASE6.md audit) -- represented as an all-day
  // event rather than guessing a start time. Not offered for draft/pending
  // (not yet public), cancelled, or completed/past tournaments (Step 21).
  const canAddToCalendar = ['open', 'filling_fast', 'full'].includes(tournament.status);
  let tournamentCalendarEvent: CalendarEventInput | null = null;
  if (canAddToCalendar) {
    const [y, m, d] = tournament.eventDate.split('-').map(Number);
    const locationLines = [
      tournament.venue,
      tournament.venueAddress ?? undefined,
      [tournament.city, tournament.state, tournament.zipCode].filter(Boolean).join(', '),
    ].filter((p): p is string => !!p);
    const eventDay = new Date(y, (m ?? 1) - 1, d ?? 1);
    tournamentCalendarEvent = {
      title: tournament.name,
      startDate: eventDay,
      endDate: eventDay,
      allDay: true,
      location: locationLines.join('\n'),
      notes: withLink(undefined, appLinks.tournament(tournament.id)),
    };
  }

  return (
    <View style={s.root}>
      <StatusBar style="light" />

      {/* ── FLOATING TOP CONTROLS (over hero) ── */}
      <View style={[s.topControls, { top: insets.top + 8 }]} pointerEvents="box-none">
        <TouchableOpacity style={s.topCircle} onPress={() => goBack()} activeOpacity={0.8}>
          <Ionicons name="chevron-back" size={22} color={fixedColors.onMedia} />
        </TouchableOpacity>
        <View style={s.topRight}>
          <PressableCTA
            style={s.topCircle}
            onPress={handleShare}
            accessibilityLabel="Share tournament"
          >
            <Ionicons name="share-outline" size={20} color={fixedColors.onMedia} />
          </PressableCTA>
          <PressableCTA
            style={s.topCircle}
            onPress={() => toggleBookmark(id)}
            hapticType="light"
            pulseOn={isBookmarked(id)}
            accessibilityLabel={isBookmarked(id) ? 'Remove from favorites' : 'Add to favorites'}
          >
            <Ionicons name={isBookmarked(id) ? 'heart' : 'heart-outline'} size={20} color={isBookmarked(id) ? fixedColors.heart : fixedColors.onMedia} />
          </PressableCTA>
          {tournamentCalendarEvent && (
            <AddToCalendarButton
              event={tournamentCalendarEvent}
              variant="icon"
              style={s.topCircle}
              iconColor={fixedColors.onMedia}
            />
          )}
        </View>
      </View>

      {/* ── SCROLLABLE CONTENT ── */}
      <Animated.ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + 250 }}
        scrollEventThrottle={16}
        // One handler drives both: the native driver moves the hero, and the
        // listener keeps the existing collapsing-CTA behaviour. Replacing
        // onCtaScroll outright would have silently disabled that.
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          { useNativeDriver: true, listener: onCtaScroll },
        )}
      >
        {/* HERO */}
        <View style={[s.hero, { height: HERO_H }]}>
          <Animated.Image
            source={eventCoverSource(tournament.coverImgUrl)}
            style={[EVENT_COVER_FILL, { transform: [{ scale: heroScale }] }]}
            resizeMode="cover"
          />
          <LinearGradient
            colors={['rgba(0,0,0,0.25)', 'rgba(0,0,0,0.10)', 'rgba(0,0,0,0.72)']}
            locations={[0, 0.4, 1]}
            style={StyleSheet.absoluteFill}
          />

          <View style={[s.heroContent, { paddingTop: insets.top + 60 }]}>
            {/* Title */}
            <Text style={s.heroLine1}>{heroLine1}</Text>
            <Text style={s.heroLine2}>{heroLine2}</Text>
            <View style={s.heroUnderline} />

            {/* Date pill */}
            <View style={s.datePill}>
              <Text style={s.datePillText}>{fmtHeroDate(tournament.eventDate)}</Text>
            </View>

            {/* Location */}
            <TouchableOpacity
              style={s.locationRow}
              activeOpacity={0.75}
              onPress={scrollToLocation}
            >
              <Ionicons name="location" size={14} color="rgba(255,255,255,0.9)" />
              <View>
                <Text style={s.locationName}>{tournament.venue}</Text>
                <Text style={s.locationCity}>{tournament.city}, {tournament.state}</Text>
              </View>
              <Ionicons name="chevron-forward" size={14} color="rgba(255,255,255,0.6)" style={{ marginLeft: 2, marginTop: 2 }} />
            </TouchableOpacity>

          </View>
        </View>

        {/* WHITE CONTENT (overlaps hero) */}
        <View style={s.whiteSheet} onLayout={e => { sheetY.current = e.nativeEvent.layout.y; }}>

          {/* STATUS CHIPS */}
          <View style={s.statusRow}>
            {playerRegStatus && (
              <StatusChip
                label={getPlayerRegStatusInfo(playerRegStatus).label}
                variant={getPlayerRegStatusInfo(playerRegStatus).variant}
              />
            )}
            <StatusChip
              label={getTournamentStatusInfo(tournamentStatusKey).label}
              variant={getTournamentStatusInfo(tournamentStatusKey).variant}
            />
            {(tournament.skillMin !== 0 || tournament.skillMax !== 0) && (
              <StatusChip
                label={`${tournament.skillMin}–${tournament.skillMax}`}
                variant="green"
                icon="speedometer-outline"
              />
            )}
          </View>

          {/* ABOUT THIS EVENT
              Was a hardcoded paragraph about "3 days of competitive play in
              Sarasota" shown identically on every tournament, including ones in
              other states. tournaments.description is real and is null on most
              rows, so the section now renders only when there is something to
              say — or, for this tournament's own director, offers a prompt to
              write one. Showing invented copy under a confident heading is the
              pattern this app has been removing all week. */}
          {tournament.description ? (
            <View style={s.section}>
              <Text style={[s.sectionTitle, { marginBottom: 12 }]}>ABOUT THIS EVENT</Text>
              <Text style={s.description}>{tournament.description}</Text>
            </View>
          ) : isThisDirector ? (
            <View style={s.section}>
              <Text style={[s.sectionTitle, { marginBottom: 12 }]}>ABOUT THIS EVENT</Text>
              <TouchableOpacity
                style={s.aboutPrompt}
                activeOpacity={0.8}
                onPress={() => router.push(`/tournament/${tournament.id}/edit` as never)}
                accessibilityRole="button"
                accessibilityLabel="Add a description for this tournament"
              >
                <Ionicons name="create-outline" size={16} color={th.accent} />
                <Text style={s.aboutPromptText}>
                  Add a description so players know what to expect — format, schedule, what to bring.
                </Text>
                <Ionicons name="chevron-forward" size={15} color={th.textSecondary} />
              </TouchableOpacity>
            </View>
          ) : null}


          {/* VIEW BRACKETS BANNER — only when brackets have been generated */}
          {hasBrackets && (
            <TouchableOpacity
              style={s.bracketsBanner}
              activeOpacity={0.8}
              onPress={() => router.push(`/tournament/${tournament.id}/player-brackets` as never)}
            >
              <Ionicons name="git-branch-outline" size={15} color={th.textPrimary} />
              <Text style={s.bracketsBannerText}>View Brackets</Text>
              <Ionicons name="chevron-forward" size={14} color={th.textSecondary} />
            </TouchableOpacity>
          )}

          {/* LEADERBOARD BANNER: live standings by division, once play has a bracket */}
          {hasBrackets && (
            <TouchableOpacity
              style={s.bracketsBanner}
              activeOpacity={0.8}
              onPress={() => router.push(`/tournament/${tournament.id}/leaderboard` as never)}
            >
              <Ionicons name="podium-outline" size={15} color={th.textPrimary} />
              <Text style={s.bracketsBannerText}>Leaderboard</Text>
              <Ionicons name="chevron-forward" size={14} color={th.textSecondary} />
            </TouchableOpacity>
          )}

          {/* VIEW RESULTS BANNER — only when tournament is completed */}
          {resultsAvailable && (
            <TouchableOpacity
              style={s.resultsBanner}
              activeOpacity={0.8}
              onPress={() => router.push(`/tournament/${tournament.id}/player-results` as never)}
            >
              <Ionicons name="trophy-outline" size={15} color={th.accent} />
              <Text style={s.resultsBannerText}>View Results</Text>
              <Ionicons name="chevron-forward" size={14} color={th.textSecondary} />
            </TouchableOpacity>
          )}

          {/* AMENITIES — up to three chips the director actually chose.
              Hidden entirely when none are set: an empty strip says nothing,
              and the invented copy this replaced said something untrue. */}
          {amenities.length > 0 && (
            <View style={s.amenitiesRow}>
              {amenities.map((a, i) => (
                <React.Fragment key={a.key}>
                  {i > 0 && <View style={s.amenityDivider} />}
                  <View style={s.amenityItem}>
                    <Ionicons name={a.icon} size={22} color={th.accent} />
                    <Text style={s.amenityTitle} numberOfLines={1}>{a.title}</Text>
                    <Text style={s.amenitySub} numberOfLines={1}>{a.sub}</Text>
                  </View>
                </React.Fragment>
              ))}
            </View>
          )}

          {/* DIVISIONS */}
          <View style={s.section}>
            <View style={s.sectionHeader}>
              <Text style={s.sectionTitle}>DIVISIONS</Text>
              <View style={s.edtRow}>
                <Ionicons name="time-outline" size={13} color={th.textSecondary} />
                <Text style={s.edtText}>All times in EDT</Text>
              </View>
            </View>

            {/* Structure, labelled as web labels it. Under DIVISIONS (owner,
                2026-09-29): it describes how the divisions are played, and the
                status row above ran off the screen with it. */}
            <View style={s.formatRow}>
              <StatusChip
                label={tournament.tournamentFormat === 'pool_bracket' && tournament.poolCount
                  ? `${formatLabel(tournament.tournamentFormat)} · ${tournament.poolCount} pools`
                  : formatLabel(tournament.tournamentFormat)}
                variant="navy"
                icon="git-branch-outline"
              />
            </View>

            {divisions.length === 0 ? (
              <View style={s.noDivisionsState}>
                <Ionicons name="layers-outline" size={28} color={th.textSecondary} />
                <Text style={s.noDivisionsText}>No divisions available yet.</Text>
                <Text style={s.noDivisionsSub}>Check back soon — divisions will appear once configured.</Text>
              </View>
            ) : (
              <View style={s.divisionsShadow}>
              <View style={s.divisionsCard}>
                {divisions.map((d) => {
                  const regAvailability = getRegistrationAvailability(tournament);
                  const displayStatus: DivDisplayStatus =
                    regDivIds.has(d.id)  ? 'registered' :
                    heldDivIds.has(d.id) ? 'held'        :
                    d.status === 'open'  ? 'available'   : 'waitlist';

                  return (
                    <DivisionRow
                      key={d.id}
                      d={d}
                      displayStatus={displayStatus}
                      pastEvent={regAvailability.reason === 'completed'}
                      onPress={() => {
                        if (displayStatus === 'registered') return;
                        if (displayStatus === 'waitlist') {
                          Alert.alert('Waitlist Only', 'This division is full. Waitlist registration coming soon.');
                          return;
                        }
                        if (!regAvailability.available) {
                          Alert.alert('Registration Unavailable', regAvailability.label);
                          return;
                        }
                        if (displayStatus === 'held') {
                          router.push({
                            pathname: `/tournament/${tournament.id}/register` as never,
                            params: {
                              tournamentName:   tournament.name,
                              divisionId:       d.id,
                              divisionName:     d.name,
                              divisionLevel:    d.level,
                              holdAmountCents:  String(tournament.holdFeeCents),
                              // This division's fee, not the tournament base fee.
                              entryAmountCents: String(effectiveEntryFeeCents(d.entryFeeCents, tournament.entryFeeCents)),
                              date:             tournament.date,
                              venue:            tournament.venue,
                              city:             tournament.city,
                              state:            tournament.state,
                            },
                          } as never);
                          return;
                        }
                        router.push({
                          pathname: `/tournament/${tournament.id}/hold-confirm` as never,
                          params: { divisionId: d.id },
                        } as never);
                      }}
                    />
                  );
                })}
              </View>
              </View>
            )}
          </View>

          {/* REGISTRATION & FEES */}
          <View style={s.section}>
            <Text style={[s.sectionTitle, { marginBottom: 12 }]}>REGISTRATION & FEES</Text>

            {/* Four tiles in a 2x2 grid, then the Hold My Spot note on its own
                (owner's reference, 2026-09-30). Content unchanged. */}
            <View style={s.feeGrid}>
              <View style={s.feeTile}>
                <View style={s.feeHead}>
                  <Ionicons name="calendar-outline" size={18} color={th.textSecondary} />
                  <Text style={s.feeLabel} numberOfLines={1}>Registration Opens</Text>
                </View>
                {(() => {
                  const opens = fmtRegDateTime(tournament.registrationOpensAt);
                  return opens ? (
                    <>
                      <Text style={s.feeDate}>{opens.date}</Text>
                      <Text style={s.feeUnit}>{opens.time}</Text>
                    </>
                  ) : (
                    <Text style={s.feeDate}>Open now</Text>
                  );
                })()}
              </View>
              <View style={s.feeTile}>
                <View style={s.feeHead}>
                  <Ionicons name="calendar-outline" size={18} color={th.textSecondary} />
                  <Text style={s.feeLabel} numberOfLines={1}>Registration Closes</Text>
                </View>
                {(() => {
                  const closes = fmtRegDateTime(tournament.registrationClosesAt);
                  return closes ? (
                    <>
                      <Text style={s.feeDate}>{closes.date}</Text>
                      <Text style={s.feeUnit}>{closes.time}</Text>
                    </>
                  ) : (
                    <Text style={s.feeDate}>Not set</Text>
                  );
                })()}
              </View>
              <View style={s.feeTile}>
                <View style={s.feeHead}>
                  <Ionicons name="cash-outline" size={18} color={th.textSecondary} />
                  <Text style={s.feeLabel} numberOfLines={1}>Entry Fee</Text>
                </View>
                <Text style={s.feeAmount}>{fmt(tournament.entryFeeCents)}</Text>
                <Text style={s.feeUnit}>/ {entryUnitLabel.toLowerCase()} · Per Division</Text>
              </View>
              <View style={[s.feeTile, s.feeTileHold]}>
                <View style={s.feeHead}>
                  <Ionicons name="shield-outline" size={18} color={th.accentDeep} />
                  <Text style={[s.feeLabel, s.feeLabelHold]} numberOfLines={1}>Hold My Spot</Text>
                  <TouchableOpacity
                    style={s.feeInfo}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    onPress={() => setHoldTooltip(true)}
                    accessibilityLabel="About Hold My Spot"
                  >
                    <Ionicons name="information-circle-outline" size={18} color={th.accentDeep} />
                  </TouchableOpacity>
                </View>
                <Text style={s.feeAmount}>{fmt(tournament.holdFeeCents)}</Text>
                <Text style={s.feeUnit}>Applied to entry fee</Text>
              </View>
            </View>

            <View style={s.feesNote}>
              {/* hand-left, not star: this note is about Hold My Spot, and a
                  star reads as a rating or a favourite rather than a hold. */}
              <Ionicons name="hand-left" size={16} color={th.accentDeep} />
              <Text style={s.feesNoteText}>
                Hold My Spot secures your place. Full balance due before registration closes.
              </Text>
              <TouchableOpacity onPress={() => Alert.alert('Hold My Spot', 'Reserve your place with a deposit. The deposit counts toward your entry fee and is non-refundable.')}>
                <Text style={s.learnMore}>Learn More</Text>
              </TouchableOpacity>
            </View>
          </View>
          {/* HOST CARD */}
          <Text style={s.sectionTitleStandalone}>ORGANIZER</Text>
          <View style={s.hostCard}>
            <TouchableOpacity
              style={s.hostLeft}
              activeOpacity={0.75}
              onPress={() => setDirectorModalVisible(true)}
            >
              {/* Photo, or initials — never a stock photo standing in for the director. */}
              <Avatar
                uri={directorProfile?.avatar_url ?? null}
                initials={getProfileInitials({ full_name: directorProfile?.full_name ?? 'Tournament Director' })}
                bg={th.textPrimary}
                size={56}
              />
              <View style={s.hostInfo}>
                <Text style={s.hostedBy}>Hosted by</Text>
                <View style={s.hostNameRow}>
                  <Text style={s.hostName}>{directorProfile?.full_name ?? 'Tournament Director'}</Text>
                  <Ionicons name="checkmark-circle" size={16} color={th.info} style={{ marginLeft: 4 }} />
                </View>
                <View style={s.directorPill}>
                  <Text style={s.directorText}>DIRECTOR</Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={th.textSecondary} style={{ alignSelf: 'center' }} />
            </TouchableOpacity>

            {/* Soft buttons side by side (owner's reference, 2026-09-30). Message
                Director takes the full width when Tournament Chat isn't offered. */}
            <View style={s.hostActions}>
              <SoftButton
                label="Message Director"
                icon="chatbubble-outline"
                loading={msgingDirector}
                style={s.hostAction}
                onPress={openDirectorDM}
              />
              {/* Real contextual tournament group chat — directors and registered/held players only */}
              {(playerRegStatus != null || (!!user && user.id === directorUserId)) && (
                <SoftButton
                  label="Tournament Chat"
                  icon="chatbubbles-outline"
                  style={s.hostAction}
                  onPress={() => router.push(`/conversation/tournament-${id}` as never)}
                />
              )}
            </View>

            {/* DIRECTOR BANNER — only this tournament's own director */}
            {isThisDirector && (
              <TouchableOpacity
                style={s.directorBanner}
                activeOpacity={0.8}
                onPress={() => router.push(`/tournament/${tournament.id}/workspace` as never)}
              >
                <Ionicons name="construct-outline" size={15} color={th.accent} />
                <Text style={s.directorBannerText}>Director: Manage Tournament</Text>
                <Ionicons name="chevron-forward" size={14} color={th.textSecondary} />
              </TouchableOpacity>
            )}

            <View style={s.hostDivider} />

            <View style={s.hostStats}>
              <DirectorStatsRow />
              <TouchableOpacity
                style={s.hostMore}
                onPress={() => setDirectorModalVisible(true)}
              >
                <Ionicons name="chevron-forward" size={20} color={th.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>

          {/* LOCATION */}
          <Text style={s.sectionTitleStandalone}>LOCATION</Text>
          {(() => {
            const access = facility ? facilityAccessType(facility) : null;
            const BADGE = {
              public: { label: 'Public',     bg: '#DCFCE7', color: '#16A34A' },
              membership: { label: 'Membership', bg: '#FEF9C3', color: '#CA8A04' },
              private: { label: 'Private',    bg: '#FEE2E2', color: '#DC2626' },
            }[access ?? 'public'];
            const badgeColors = facilityAccessColors(access ?? 'public', th, scheme);
            const cityState = [tournament.city, tournament.state].filter(Boolean).join(', ');
            const courtsShown = tournament.courts?.length
              ? tournament.courts.length
              : facility && (facility.court_count ?? 0) > 0 ? facility.court_count ?? 0 : 0;
            return (
              <View style={s.locationWrap} onLayout={e => { locationY.current = e.nativeEvent.layout.y; }}>
                <LocationCard
                  name={facility?.name ?? tournament.venue}
                  addressLines={[facility?.address ?? tournament.venueAddress, cityState]}
                  latitude={facility?.latitude}
                  longitude={facility?.longitude}
                  verified={facility?.verified}
                  // Coordinates when we have them: an address string sends the
                  // maps app to whatever it geocodes, which for a court inside
                  // a park is the park entrance, not the court.
                  directionsQuery={
                    facility?.latitude != null && facility?.longitude != null
                      ? `${facility.latitude},${facility.longitude}`
                      : [facility?.address ?? tournament.venueAddress ?? tournament.venue, cityState]
                          .filter(Boolean).join(', ')
                  }
                  // Access and court count have no community-event equivalent,
                  // so they ride in the card's meta slot rather than being lost
                  // in the swap from the old compact row. Absent entirely when
                  // the tournament has no facility record to describe.
                  // Courts: the director's reserved list for THIS event when
                  // set (tournaments.courts), else the venue's own count when
                  // it is real (> 0). Hidden rather than showing "0 Courts".
                  meta={facility || courtsShown > 0 ? (
                    <View style={fc.meta}>
                      {facility && (
                        <View style={[fc.accessBadge, { backgroundColor: badgeColors.bg }]}>
                          <Text style={[fc.accessText, { color: badgeColors.color }]}>{BADGE.label}</Text>
                        </View>
                      )}
                      {courtsShown > 0 && (
                        <Text style={fc.courts}>{courtsShown} {courtsShown === 1 ? 'Court' : 'Courts'}</Text>
                      )}
                    </View>
                  ) : undefined}
                  onViewFacility={facility ? () => router.push(`/facility/${facility.id}` as never) : undefined}
                />
              </View>
            );
          })()}


        </View>
      </Animated.ScrollView>

      {/* ── HOLD MY SPOT TOOLTIP ── */}
      <InfoTooltip
        visible={holdTooltip}
        onClose={() => setHoldTooltip(false)}
        icon="shield-checkmark-outline"
        title="Hold My Spot"
        body={`Reserve your spot with a ${fmt(tournament.holdFeeCents)} deposit. The deposit is applied toward your entry fee and is non-refundable.`}
        footer="Full registration is still required before registration closes."
      />

      {/* ── DIRECTOR PROFILE SHEET ── */}
      <Modal
        visible={directorModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setDirectorModalVisible(false)}
      >
        <Pressable style={sheet.backdrop} onPress={() => setDirectorModalVisible(false)}>
          <Pressable style={[sheet.card, { paddingBottom: insets.bottom + 16 }]} onPress={() => {}}>
            <View style={sheet.handle} />
            <View style={sheet.header}>
              <Text style={sheet.title}>Tournament Director</Text>
              <TouchableOpacity onPress={() => setDirectorModalVisible(false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Ionicons name="close" size={22} color={th.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={sheet.directorHeader}>
              <Avatar
                uri={directorProfile?.avatar_url ?? null}
                initials={getProfileInitials({ full_name: directorProfile?.full_name ?? 'Tournament Director' })}
                bg={th.textPrimary}
                size={64}
              />
              <View style={{ flex: 1 }}>
                <View style={s.hostNameRow}>
                  <Text style={sheet.directorName}>{directorProfile?.full_name ?? 'Tournament Director'}</Text>
                  <Ionicons name="checkmark-circle" size={16} color={th.info} style={{ marginLeft: 4 }} />
                </View>
                <View style={s.directorPill}>
                  <Ionicons name="sync-circle-outline" size={12} color={th.accent} />
                  <Text style={s.directorText}>DIRECTOR</Text>
                </View>
              </View>
            </View>

            {directorProfile?.bio && (
              <Text style={sheet.directorBio}>{directorProfile.bio}</Text>
            )}

            <View style={[s.hostStats, { paddingHorizontal: 0 }]}>
              <DirectorStatsRow />
            </View>

            <TouchableOpacity
              style={sheet.primaryBtn}
              activeOpacity={0.85}
              disabled={msgingDirector}
              onPress={() => { setDirectorModalVisible(false); openDirectorDM(); }}
            >
              {msgingDirector
                ? <ActivityIndicator size="small" color={th.onPrimary} />
                : <Ionicons name="chatbubble-outline" size={16} color={th.onPrimary} />}
              <Text style={sheet.primaryBtnText}>Message Director</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* ── FIXED BOTTOM BAR ── */}
      <View
        style={[s.bottomBar, { paddingBottom: insets.bottom + 12 }]}
        onLayout={e => {
          // The bar already includes the safe-area inset the button adds
          // itself, so report only the part above it — otherwise the inset
          // is counted twice and the button floats too high.
          const h = Math.round(Math.max(0, e.nativeEvent.layout.height - insets.bottom));
          setCtaBarHeight(prev => (prev === h ? prev : h));
        }}
      >
        <View style={s.ctaStack}>
          {/* Registration CTA (state-driven) */}
          {(() => {
            const regAvailability = getRegistrationAvailability(tournament);

            // If registration is not yet available due to opens_at, show a single banner row
            if (!regAvailability.available && !anyRegistered && !anyHeld) {
              return (
                <View style={s.regUnavailableRow}>
                  <Ionicons
                    name={regAvailability.reason === 'not_open_yet' ? 'time-outline' : 'lock-closed-outline'}
                    size={16}
                    color={th.textSecondary}
                  />
                  <Text style={s.regUnavailableText}>{regAvailability.label}</Text>
                </View>
              );
            }

            // A held-but-unregistered spot on a tournament that's no longer
            // available (e.g. completed) has nothing left to do — grey it out
            // instead of the normal gold "still active" hold styling.
            const heldGreyedOut = anyHeld && !anyRegistered && !regAvailability.available;

            return (
              <>
                {/* Register / complete / registered — top, primary */}
                {anyRegistered ? (
                  <View style={[s.registerBtn, s.registerBtnDone]}>
                    <Text style={s.registerBtnDoneLabel}>Registered ✓</Text>
                  </View>
                ) : anyHeld && !regAvailability.available ? (
                  <View style={[s.registerBtn, s.registerBtnDisabled]}>
                    <Text style={s.registerBtnDisabledLabel}>{regAvailability.label}</Text>
                  </View>
                ) : anyHeld ? (
                  <TouchableOpacity
                    style={[s.registerBtn, s.registerBtnComplete]}
                    activeOpacity={0.85}
                    onPress={() => {
                      const heldSpot = heldSpots[0];
                      if (!heldSpot) {
                        router.push({
                          pathname: `/tournament/${id}/select-division` as never,
                          params: { intent: 'register' },
                        } as never);
                        return;
                      }
                      router.push({
                        pathname: `/tournament/${id}/register` as never,
                        params: {
                          tournamentName:   tournament.name,
                          divisionId:       heldSpot.divisionId,
                          divisionName:     heldSpot.divisionName,
                          divisionLevel:    heldSpot.divisionLevel,
                          holdAmountCents:  String(heldSpot.holdAmountCents),
                          entryAmountCents: String(heldSpot.entryAmountCents),
                          date:             tournament.date,
                          venue:            tournament.venue,
                          city:             tournament.city,
                          state:            tournament.state,
                        },
                      } as never);
                    }}
                  >
                    <Text style={s.registerBtnLabel}>Complete Registration</Text>
                    <Text style={s.registerBtnSub}>
                      {fmt(heldSpots[0]
                        ? balanceDueCents(heldSpots[0].entryAmountCents, heldSpots[0].holdAmountCents)
                        : balanceDueCents(tournament.entryFeeCents, tournament.holdFeeCents))} Balance
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={s.registerBtn}
                    activeOpacity={0.85}
                    onPress={() => {
                      if (!regAvailability.available) {
                        Alert.alert('Registration Unavailable', regAvailability.label);
                        return;
                      }
                      router.push({
                        pathname: `/tournament/${tournament.id}/select-division` as never,
                        params: { intent: 'register' },
                      } as never);
                    }}
                  >
                    <Text style={s.registerBtnLabel}>Register Now</Text>
                    <Text style={s.registerBtnSub}>{fmt(tournament.entryFeeCents)} / {entryUnitLabel}</Text>
                  </TouchableOpacity>
                )}

                {/* Hold — middle, secondary. Collapsed by default; scroll up to reveal. */}
                {ctasExpanded && (
                <TouchableOpacity
                  style={[s.holdBtn, anyRegistered && s.holdBtnNav, heldGreyedOut && s.holdBtnDisabled]}
                  activeOpacity={0.85}
                  onPress={() => {
                    if (anyRegistered) { router.push('/my-tournaments' as never); return; }
                    if (!regAvailability.available) {
                      Alert.alert('Registration Unavailable', regAvailability.label);
                      return;
                    }
                    router.push({
                      pathname: `/tournament/${tournament.id}/select-division` as never,
                      params: { intent: 'hold' },
                    } as never);
                  }}
                >
                  <View style={s.holdBtnLabelRow}>
                    <Text style={[
                      s.holdBtnLabel,
                      anyRegistered && s.holdBtnNavLabel,
                      heldGreyedOut && s.holdBtnDisabledLabel,
                    ]}>
                      {anyRegistered ? 'View My Tournaments' : anyHeld ? 'Held ✓' : 'Hold My Spot'}
                    </Text>
                    {!anyRegistered && !anyHeld && (
                      <TouchableOpacity
                        onPress={() => setHoldTooltip(true)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
                        activeOpacity={0.6}
                      >
                        <Ionicons name="information-circle-outline" size={14} color={th.accent} />
                      </TouchableOpacity>
                    )}
                  </View>
                  {!anyRegistered && (
                    <Text style={[s.holdBtnSub, heldGreyedOut && s.holdBtnDisabledLabel]}>
                      {fmt(tournament.holdFeeCents)} Deposit
                    </Text>
                  )}
                </TouchableOpacity>
                )}
              </>
            );
          })()}

          {/* Save, or See Results once the tournament is over — bottom, tertiary. Collapsed by default; scroll up to reveal. */}
          {ctasExpanded && (
            getRegistrationAvailability(tournament).reason === 'completed' ? (
              <TouchableOpacity
                style={s.saveBtn}
                activeOpacity={resultsAvailable ? 0.75 : 1}
                disabled={!resultsAvailable}
                onPress={() => router.push(`/tournament/${tournament.id}/player-results` as never)}
              >
                <Ionicons name="trophy-outline" size={18} color={resultsAvailable ? th.textPrimary : th.textSecondary} />
                <Text style={[s.saveBtnText, !resultsAvailable && { color: th.textSecondary }]}>
                  {resultsAvailable ? 'See Results' : 'Results Not Available Yet'}
                </Text>
              </TouchableOpacity>
            ) : (
              <PressableCTA
                style={s.saveBtn}
                onPress={() => toggleBookmark(id)}
                hapticType="light"
                pulseOn={isBookmarked(id)}
                accessibilityLabel={isBookmarked(id) ? 'Remove from saved' : 'Save tournament'}
              >
                <Ionicons name={isBookmarked(id) ? 'bookmark' : 'bookmark-outline'} size={18} color={isBookmarked(id) ? th.accent : th.textPrimary} />
                <Text style={[s.saveBtnText, isBookmarked(id) && { color: th.accent }]}>
                  {isBookmarked(id) ? 'Saved' : 'Save Tournament'}
                </Text>
              </PressableCTA>
            )
          )}
        </View>
      </View>
    </View>
  );
}

// ─── Facility card styles ──────────────────────────────────────────────────────

// What survives of the old compact facility row: the access badge and court
// count, which LocationCard has no opinion about and renders via `meta`.
const fcStyles = (th: ThemeRoles) => StyleSheet.create({
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 2 },
  accessBadge: { borderRadius: shape.badge, paddingHorizontal: 7, paddingVertical: 2 },
  accessText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.3 },
  courts: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
});

// ─── Styles ───────────────────────────────────────────────────────────────────

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.surface },

  // Floating top controls
  topControls: {
    position: 'absolute', left: 16, right: 16, zIndex: 20,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
  },
  topCircle: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: 'rgba(0,0,0,0.40)',
    alignItems: 'center', justifyContent: 'center',
  },
  topRight: { flexDirection: 'row', gap: 8 },

  // Hero
  hero: { width: '100%', overflow: 'hidden' },
  heroContent: {
    flex: 1,
    paddingHorizontal: spacing.xl,
    justifyContent: 'flex-end',
    paddingBottom: spacing.xxxl + spacing.lg,
  },
  heroLine1: {
    color: fixedColors.onMedia, fontSize: text.heroTitle.size, fontWeight: '800', letterSpacing: 0.5,
  },
  heroLine2: {
    color: fixedColors.onMedia, fontSize: text.heroTitle.size, fontWeight: '800', letterSpacing: 0.5,
    marginBottom: 6,
  },
  heroUnderline: {
    width: 80, height: 3, backgroundColor: th.accent, borderRadius: 2, marginBottom: 16,
  },
  datePill: {
    alignSelf: 'flex-start',
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.92)',
    borderRadius: shape.badge, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, marginBottom: spacing.md,
  },
  datePillText: { color: fixedColors.onMedia, fontSize: text.chipValue.size, fontWeight: '800' },
  locationRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  locationName: { color: fixedColors.onMedia, fontSize: text.rowTitle.size, fontWeight: '700' },
  locationCity: { color: 'rgba(255,255,255,0.75)', fontSize: text.caption.size, fontWeight: '500' },
  statusRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 16, paddingTop: 16, paddingBottom: 14,
  },

  // White sheet
  // Square top edge, starting where the hero ends (owner, 2026-09-30).
  whiteSheet: {
    backgroundColor: th.surface,
    paddingTop: 4,
    paddingBottom: 8,
  },

  // Host card
  hostCard: {
    marginHorizontal: 16, marginTop: 0, marginBottom: 18,
    borderRadius: shape.card, borderWidth: 1, borderColor: th.border,
    backgroundColor: th.surface,
    shadowColor: th.shadow, shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  hostLeft: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 12,
    padding: 16,
  },
  hostInfo: { flex: 1 },
  hostedBy: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginBottom: 1 },
  hostNameRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 5 },
  hostName: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800', textTransform: 'uppercase' },
  directorPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    alignSelf: 'flex-start',
    borderWidth: 1.5, borderColor: th.accent, borderRadius: shape.pill,
    paddingHorizontal: 10, paddingVertical: 3, marginBottom: 5,
  },
  directorText: { color: th.accentDeep, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },

  hostDivider: { height: 1, backgroundColor: th.border, marginHorizontal: 16, marginTop: 14 },

  hostStats: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 14, gap: 4,
  },
  // Left-aligned number over label (owner's reference, 2026-09-30).
  hostStat: { flex: 1, alignItems: 'flex-start', gap: 2 },
  hostStatNum: { color: th.textPrimary, fontSize: text.statValueSm.size, fontWeight: '900' },
  hostStatLabel: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  hostMore: { paddingLeft: 8 },

  hostActions: { flexDirection: 'row', gap: spacing.sm, marginHorizontal: 16, marginTop: 14, marginBottom: 4 },
  hostAction: { flex: 1 },

  directorBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    // marginTop matches the rhythm of the two buttons above it in the card's
    // CTA stack; without it the banner sat 4px under Tournament Chat.
    marginHorizontal: 16, marginTop: 10, marginBottom: 8,
    paddingHorizontal: 14, paddingVertical: 10,
    backgroundColor: th.accentSurface, borderRadius: shape.panel,
    borderWidth: 1, borderColor: th.accentBorder,
  },
  directorBannerText: { flex: 1, color: th.textPrimary, fontSize: text.action.size, fontWeight: '800' },

  bracketsBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginHorizontal: 16, marginBottom: 8,
    paddingHorizontal: 14, paddingVertical: 10,
    backgroundColor: th.surface, borderRadius: shape.panel,
    borderWidth: 1, borderColor: th.border,
  },
  bracketsBannerText: { flex: 1, color: th.textPrimary, fontSize: text.action.size, fontWeight: '800' },

  resultsBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginHorizontal: 16, marginBottom: 14,
    paddingHorizontal: 14, paddingVertical: 10,
    backgroundColor: th.accentSurface, borderRadius: shape.panel,
    borderWidth: 1, borderColor: th.accentBorder,
  },
  resultsBannerText: { flex: 1, color: th.textPrimary, fontSize: text.action.size, fontWeight: '800' },

  // Description
  description: {
    color: th.textPrimary, fontSize: text.body.size, lineHeight: 22, fontWeight: '500',
    paddingHorizontal: 16, marginBottom: 18,
  },
  aboutPrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: th.border,
    borderRadius: shape.panel,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  aboutPromptText: { flex: 1, color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 18 },

  // Amenities — one tinted strip with hairline dividers, rather than four
  // separate bordered cards. `alignItems: 'stretch'` is what lets the dividers
  // take their height from the row instead of needing a hardcoded one.
  amenitiesRow: {
    flexDirection: 'row', alignItems: 'stretch',
    marginHorizontal: 16, marginBottom: 24,
    borderRadius: shape.card,
    backgroundColor: th.background,
    paddingVertical: 14,
  },
  amenityItem: {
    flex: 1, alignItems: 'center', justifyContent: 'flex-start',
    gap: 5, paddingHorizontal: 4,
  },
  amenityDivider: {
    width: StyleSheet.hairlineWidth,
    backgroundColor: th.border,
    // Inset so the rule stops short of the strip's padding, matching the
    // reference where dividers span the content rather than the full height.
    marginVertical: 2,
  },
  amenityTitle: { color: th.textPrimary,    fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing, textAlign: 'center' },
  amenitySub: { color: th.textSecondary, fontSize: 10, textAlign: 'center' },

  // Section
  section: { marginBottom: 24, paddingHorizontal: 16 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { color: th.textPrimary, fontSize: text.sectionLabel.size, fontWeight: '800', letterSpacing: text.sectionLabel.letterSpacing },
  // For headings whose content is a card that carries its own horizontal
  // margin, so it cannot sit inside s.section without doubling the inset to 32.
  locationWrap: { marginHorizontal: 16, marginBottom: 18 },
  sectionTitleStandalone: {
    color: th.textPrimary, fontSize: text.sectionLabel.size, fontWeight: '800', letterSpacing: text.sectionLabel.letterSpacing,
    paddingHorizontal: 16, marginBottom: 12,
  },
  formatRow: { flexDirection: 'row', marginBottom: 12 },
  edtRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  edtText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  // Divisions card
  divisionsCard: {
    borderWidth: 1, borderColor: th.border, borderRadius: shape.card, overflow: 'hidden',
    backgroundColor: th.surface,
  },
  // Shadow lives on a wrapper: overflow: 'hidden' above (for the rounded
  // corners) would clip it on iOS.
  divisionsShadow: {
    borderRadius: shape.card, backgroundColor: th.surface,
    shadowColor: th.shadow, shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  viewAllBtn: {
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6,
    paddingVertical: 14,
  },
  viewAllText: { color: th.textPrimary, fontSize: text.link.size, fontWeight: '700' },

  noDivisionsState: {
    alignItems: 'center', gap: 6, paddingVertical: 28,
    backgroundColor: th.surface, borderRadius: shape.card, borderWidth: 1, borderColor: th.border,
  },
  noDivisionsText: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  noDivisionsSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center', paddingHorizontal: 24 },

  // Fees card
  // Registration & fees tiles (owner's reference, 2026-09-30).
  feeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  feeTile: {
    width: '48.5%', flexGrow: 1,
    backgroundColor: th.surface, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.border,
    padding: spacing.md, gap: 4,
    shadowColor: th.shadow, shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  feeTileHold: { backgroundColor: th.accentSurface, borderColor: th.accentBorder },
  feeHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  feeLabel: { flex: 1, color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  feeLabelHold: { color: th.accentDeep, fontWeight: '700' },
  feeInfo: { marginLeft: 'auto' },
  feeDate: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  feeAmount: { color: th.textPrimary, fontSize: text.statValueSm.size, fontWeight: '900' },
  feeUnit: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  feesNote: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    marginTop: spacing.md, padding: spacing.md,
    borderWidth: 1, borderStyle: 'dashed', borderColor: th.border, borderRadius: shape.card,
  },
  feesNoteText: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '500', flex: 1 },
  learnMore: { color: th.accentDeep, fontSize: text.link.size, fontWeight: '800' },

  // Bottom bar — 2-row layout
  bottomBar: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: th.surface, borderTopWidth: 1, borderTopColor: th.border,
    paddingHorizontal: 16, paddingTop: 10,
    shadowColor: th.shadow, shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: -3 },
    elevation: 8,
  },

  // Three equally-weighted stacked CTAs: Register, Hold, Save
  ctaStack: { gap: 10 },

  // Bottom — Save Tournament / See Results, same size/weight as the others
  saveBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderWidth: 1.5, borderColor: th.border, borderRadius: shape.cta,
    minHeight: 56,
  },
  saveBtnText: { color: th.textPrimary, fontSize: text.action.size, fontWeight: '800' },

  // Registration unavailable banner
  regUnavailableRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 14,
  },
  regUnavailableText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  // Middle — Hold, full width
  holdBtn: {
    alignItems: 'center',
    borderWidth: 1.5, borderColor: th.accent, borderRadius: shape.cta,
    paddingVertical: 12, paddingHorizontal: 8,
    minHeight: 56,
    justifyContent: 'center',
  },
  holdBtnNav: { borderColor: th.textPrimary },
  holdBtnDisabled: { borderColor: th.border },
  holdBtnLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  holdBtnLabel: { color: th.accent,  fontSize: text.actionLarge.size, fontWeight: '800', textAlign: 'center' },
  holdBtnNavLabel: { color: th.textPrimary },
  holdBtnDisabledLabel: { color: th.textSecondary },
  holdBtnSub: { color: th.accent,  fontSize: text.caption.size, fontWeight: '500', textAlign: 'center', marginTop: 1 },

  registerBtn: {
    alignItems: 'center',
    backgroundColor: th.accent, borderRadius: shape.cta,
    paddingVertical: 12, paddingHorizontal: 8,
    minHeight: 56,
    justifyContent: 'center',
  },
  registerBtnLabel: { color: th.onGold, fontSize: text.actionLarge.size, fontWeight: '800', textAlign: 'center' },
  registerBtnSub: { color: th.onGold, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center', marginTop: 1 },
  registerBtnComplete: { backgroundColor: th.primary },
  registerBtnDone: { backgroundColor: th.success, alignItems: 'center', justifyContent: 'center' },
  registerBtnDoneLabel: { color: fixedColors.onStatus, fontSize: text.actionLarge.size, fontWeight: '800', textAlign: 'center' },
  registerBtnDisabled: { backgroundColor: th.background, borderWidth: 1, borderColor: th.border, alignItems: 'center', justifyContent: 'center' },
  registerBtnDisabledLabel: { color: th.textSecondary, fontSize: text.actionLarge.size, fontWeight: '800', textAlign: 'center' },
});

// ─── Tooltip styles ───────────────────────────────────────────────────────────


// ─── Bottom sheet styles (venue map / director profile) ───────────────────────

const sheetStyles = (th: ThemeRoles) => StyleSheet.create({
  backdrop: {
    flex: 1, backgroundColor: 'rgba(10,18,40,0.55)',
    justifyContent: 'flex-end',
  },
  card: {
    backgroundColor: th.surface,
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 20, paddingTop: 10,
    shadowColor: th.shadow, shadowOpacity: 0.18,
    shadowRadius: 20, shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
  handle: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: th.border, alignSelf: 'center', marginBottom: 16,
  },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: 16,
  },
  title: { color: th.textPrimary, fontSize: text.modalTitle.size, fontWeight: '900' },


  directorHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  directorName: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800', textTransform: 'uppercase' },
  directorBio: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 20, marginBottom: 14 },

  primaryBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: th.primary, borderRadius: shape.cta,
    paddingVertical: 14, marginTop: 4,
  },
  primaryBtnText: { color: th.onPrimary, fontSize: text.actionLarge.size, fontWeight: '800' },
});
