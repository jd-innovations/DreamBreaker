import React, { useState, useRef, useEffect, useCallback, useLayoutEffect } from 'react';
import { Alert, ActivityIndicator } from 'react-native';
import { Tabs, router, useFocusEffect } from 'expo-router';
import { useSlideMenu } from '@/components/SlideMenu';
import { useFinderCandidates, type FinderCandidate } from '@/lib/useFinderCandidates';
import { supabase } from '@/lib/supabase';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Dimensions,
  Image,
  PanResponder,
  ScrollView,
  Easing,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptics } from '@/lib/haptics';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { useThemedStyles, useTheme, type ThemeRoles, fixedColors as F, whiteA, blackA, finderStage } from '@/theme';

const { width: SW, height: SH } = Dimensions.get('window');
const SHEET_HEIGHT  = 300;
const REPORT_HEIGHT = 430;
const SWIPE_THRESH  = SW * 0.34;
const VEL_THRESH    = 0.75;


// Swipe colours, shared by the PASS / CONNECT drag stamps and the swipe hint.
const SWIPE_PASS = finderStage.pass;
const SWIPE_CONNECT = finderStage.connect;

const REPORT_REASONS = [
  { id: 'inappropriate', label: 'Inappropriate images',          icon: 'image-outline'       },
  { id: 'fake',          label: 'Fake or misleading profile',    icon: 'person-remove-outline'},
  { id: 'harassment',    label: 'Harassment or bullying',        icon: 'warning-outline'      },
  { id: 'spam',          label: 'Spam or bot activity',          icon: 'ban-outline'          },
  { id: 'other',         label: 'Other',                         icon: 'ellipsis-horizontal'  },
];

type Player = FinderCandidate;

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

// ─── Tag pill ─────────────────────────────────────────────────────────────────

function TagPill({ icon, label }: { icon: string; label: string }) {
  const tp = useThemedStyles(tpStyles);
  return (
    <View style={tp.pill}>
      <Ionicons name={icon as never} size={12} color={whiteA(0.85)} />
      <Text style={tp.label}>{label}</Text>
    </View>
  );
}
const tpStyles = (th: ThemeRoles) => StyleSheet.create({
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: whiteA(0.12), borderRadius: shape.pill,
    paddingHorizontal: 10, paddingVertical: 5,
    borderWidth: 1, borderColor: whiteA(0.18),
  },
  label: { color: F.onMedia, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },
});

// ─── Action button ────────────────────────────────────────────────────────────

// Pass and Connect use the swipe colours (SWIPE_PASS / SWIPE_CONNECT), filled,
// matching the hint chips and the drag stamps (owner, 2026-10-02). Save stays a
// gold outline. Each tap gives a haptic: light for Pass and Save, medium for
// Connect, the action that reaches another person.
type ActionTone = 'pass' | 'save' | 'connect';
const ACTION_FILL: Partial<Record<ActionTone, string>> = { pass: SWIPE_PASS, connect: SWIPE_CONNECT };

function ActionBtn({ icon, label, onPress, tone }: {
  icon: string; label: string; onPress: () => void; tone: ActionTone;
}) {
  const ab = useThemedStyles(abStyles);
  const { roles: th } = useTheme();
  const fill = ACTION_FILL[tone];
  return (
    <TouchableOpacity
      style={ab.wrap}
      onPress={() => { if (tone === 'connect') haptics.medium(); else haptics.light(); onPress(); }}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={[ab.circle, fill ? { backgroundColor: fill, borderColor: fill } : null]}>
        <Ionicons name={icon as never} size={28} color={fill ? F.onMedia : th.accent} />
      </View>
      <Text style={[ab.label, fill ? { color: fill } : null]}>{label}</Text>
    </TouchableOpacity>
  );
}
const abStyles = (th: ThemeRoles) => StyleSheet.create({
  wrap: { alignItems: 'center', gap: 8 },
  circle: {
    width: 70, height: 70, borderRadius: 35,
    backgroundColor: th.surface, borderWidth: 1.5, borderColor: th.border,
    alignItems: 'center', justifyContent: 'center',
  },
  label: { color: th.textPrimary, fontSize: text.controlLabel.size, fontWeight: '700' },
});

// ─── Main ─────────────────────────────────────────────────────────────────────

const MATCH_MENU = [
  { id: 'connections', icon: 'people-outline',     label: 'My Connections',      route: '/match/connections' },
  // Now a tab inside My Connections. The standalone /match/saved screen still
  // works and is unchanged; this entry just stops being a second front door
  // to the same list under a different name.
  { id: 'saved',       icon: 'bookmark-outline',   label: 'My Contacts',         route: '/match/connections?tab=Contacts' },
  { id: 'requests',    icon: 'person-add-outline', label: 'Match Requests',      route: '/match/requests'    },
  { id: 'prefs',       icon: 'options-outline',    label: 'Partner Preferences', route: '/match/preferences' },
];

export default function PartnerFinderScreen() {
  const s = useThemedStyles(sStyles);
  const mm = useThemedStyles(mmStyles);
  const { roles: th } = useTheme();
  const insets = useSafeAreaInsets();
  const { setSwipeEnabled, setTriggerVisible } = useSlideMenu();

  // Suspend the SlideMenu's swipe-to-open while this screen is focused so its
  // RNGH pan doesn't hijack the card's PanResponder swipe, and hide the floating
  // hamburger trigger so it doesn't distract or collide with the card's own top
  // controls. Both restored on blur.
  useFocusEffect(
    useCallback(() => {
      setSwipeEnabled(false);
      setTriggerVisible(false);
      return () => {
        setSwipeEnabled(true);
        setTriggerVisible(true);
      };
    }, [setSwipeEnabled, setTriggerVisible]),
  );

  const [photoIdx, setPhotoIdx]         = useState(0);
  const [passedIds, setPassedIds]       = useState<string[]>([]);
  const [connectedIds, setConnectedIds] = useState<string[]>([]);
  const [selectedReason, setSelectedReason] = useState<string | null>(null);
  const [reportSubmitted, setReportSubmitted] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuAnim = useRef(new Animated.Value(0)).current;

  const { candidates, loading, error, reload } = useFinderCandidates({ excludeLiked: true });

  // The deck is a snapshot taken each time a load finishes, so a late GPS
  // fix or a background refresh never reorders or swaps the card on screen.
  // It used to index the live list (`idx % length`), which shifted under the
  // viewer when location arrived and wrapped back to the first player.
  const [deck, setDeck] = useState<Player[] | null>(null);
  const candidatesRef = useRef(candidates);
  candidatesRef.current = candidates;
  const seenIds = React.useMemo(
    () => new Set([...passedIds, ...connectedIds]),
    [passedIds, connectedIds],
  );
  const remaining = React.useMemo(
    () => (deck ?? []).filter(p => !seenIds.has(p.id)),
    [deck, seenIds],
  );
  const player = remaining[0] ?? null;
  const playerIdRef = useRef<string | null>(null);
  playerIdRef.current = player?.id ?? null;

  useEffect(() => {
    if (loading || error) return;
    const next = candidatesRef.current;
    setDeck(prev => {
      // On a refresh, keep the card being looked at in front.
      const current = prev ? next.find(p => p.id === playerIdRef.current) : undefined;
      return current ? [current, ...next.filter(p => p.id !== current.id)] : next;
    });
  }, [loading, error]);

  // Refresh each time the Finder regains focus. The first focus is skipped:
  // the hook has just loaded on mount.
  const focusedOnce = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedOnce.current) reload();
      focusedOnce.current = true;
    }, [reload]),
  );

  // Fetch the next few photos before their cards appear, so a swipe lands
  // on a loaded image rather than an empty frame.
  const prefetched = useRef(new Set<string>());
  useEffect(() => {
    for (const p of remaining.slice(1, 4)) {
      const uri = p.photos[0];
      if (uri && !prefetched.current.has(uri)) {
        prefetched.current.add(uri);
        Image.prefetch(uri).catch(() => prefetched.current.delete(uri));
      }
    }
  }, [remaining]);

  // Live count of mutual matches — powers the badge on the Connections icon.
  // Refreshed whenever the Finder regains focus (e.g. after a new match).
  const [matchCount, setMatchCount] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const { count } = await supabase
          .from('partner_matches')
          .select('id', { count: 'exact', head: true })
          .or(`user_a.eq.${user.id},user_b.eq.${user.id}`);
        if (active) setMatchCount(count ?? 0);
      })();
      return () => { active = false; };
    }, []),
  );

  // Current user id — fetched once, used for persisting likes/saves
  const userIdRef = useRef<string | null>(null);
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => { userIdRef.current = data.user?.id ?? null; });
  }, []);

  // Stale-closure guards for PanResponder
  const anySheetOpenRef = useRef(false);
  const playerRef       = useRef<Player | null>(null);
  playerRef.current     = player;

  // ── Animations ────────────────────────────────────────────────────────────
  const pulseScale   = useRef(new Animated.Value(1)).current;
  const pulseOpacity = useRef(new Animated.Value(0.8)).current;
  const swipeX       = useRef(new Animated.Value(0)).current;
  const swipeOpacity = useRef(new Animated.Value(0.9)).current;
  // A fresh value per card, with the card view keyed by player below. Resetting
  // one shared value after a native-driver swipe did not reach the view on
  // Android (new architecture): every card after the first stayed off-screen,
  // leaving a black stage. A new value on a new view needs no reset at all.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a new value per player is the point
  const cardX = React.useMemo(() => new Animated.Value(0), [player?.id]);
  const cardXRef = useRef(cardX);
  useLayoutEffect(() => { cardXRef.current = cardX; }, [cardX]);

  const cardRotation = cardX.interpolate({
    inputRange: [-SW / 2, 0, SW / 2],
    outputRange: ['-8deg', '0deg', '8deg'],
    extrapolate: 'clamp',
  });
  const passOpacity = cardX.interpolate({
    inputRange: [-SW * 0.28, -50],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });
  const connectOpacity = cardX.interpolate({
    inputRange: [50, SW * 0.28],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });

  // ── Persist like or save; on 'like' check for mutual match ───────────────
  const persistLike = (toId: string, kind: 'like' | 'save', playerName: string) => {
    const fromId = userIdRef.current;
    if (!fromId) return;
    supabase
      .from('partner_likes')
      .upsert({ from_user_id: fromId, to_user_id: toId, kind })
      .then(({ error }) => {
        // supabase-js resolves on a database error rather than rejecting, so
        // without this the match lookup below runs as though the like landed.
        // Reachable since the blocking triggers (20260831050000).
        if (error) return;
        if (kind !== 'like') return;
        const a = fromId < toId ? fromId : toId;
        const b = fromId < toId ? toId   : fromId;
        supabase
          .from('partner_matches')
          .select('id')
          .eq('user_a', a)
          .eq('user_b', b)
          .maybeSingle()
          .then(({ data }) => {
            if (data) {
              Alert.alert("It's a Match!", `You and ${playerName} liked each other.`);
            }
          });
      });
  };

  // ── Swipe out ─────────────────────────────────────────────────────────────
  const swipeOut = (direction: 'left' | 'right') => {
    const p = playerRef.current;
    if (!p) return;
    Animated.timing(cardXRef.current, {
      toValue: direction === 'left' ? -SW * 1.5 : SW * 1.5,
      duration: 300,
      useNativeDriver: true,
    }).start(() => {
      if (direction === 'left') {
        setPassedIds(prev => [...prev, p.id]);
      } else {
        setConnectedIds(prev => [...prev, p.id]);
        persistLike(p.id, 'like', p.name);
      }
      // No reset: the next card mounts with its own value at 0.
      setPhotoIdx(0);
    });
  };

  // ── PanResponder ──────────────────────────────────────────────────────────
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gs) =>
        !anySheetOpenRef.current &&
        Math.abs(gs.dx) > 8 &&
        Math.abs(gs.dx) > Math.abs(gs.dy),
      onPanResponderMove: (_, gs) => { cardXRef.current.setValue(gs.dx); },
      // Android hands a drag to another view (tab bar, screen) more readily
      // than iOS. Once the card is moving, keep it; and if the drag is taken
      // anyway, snap back instead of leaving the card stuck mid-swipe.
      onPanResponderTerminationRequest: () => false,
      onPanResponderTerminate: () => {
        Animated.spring(cardXRef.current, { toValue: 0, useNativeDriver: true }).start();
      },
      onPanResponderRelease: (_, gs) => {
        const { dx, vx } = gs;
        // Same haptics as the sheet buttons (2026-10-02): light to pass, medium
        // to connect. Only on a committed swipe, never on a snap-back.
        if      (dx < -SWIPE_THRESH || vx < -VEL_THRESH) { haptics.light();  swipeOut('left'); }
        else if (dx >  SWIPE_THRESH || vx >  VEL_THRESH) { haptics.medium(); swipeOut('right'); }
        else Animated.spring(cardXRef.current, { toValue: 0, useNativeDriver: true }).start();
      },
    })
  ).current;

  useEffect(() => {
    Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(pulseScale,   { toValue: 2.2, duration: 1400, useNativeDriver: true }),
          Animated.timing(pulseScale,   { toValue: 1,   duration: 1000, useNativeDriver: true }),
        ]),
        Animated.sequence([
          Animated.timing(pulseOpacity, { toValue: 0,   duration: 1400, useNativeDriver: true }),
          Animated.timing(pulseOpacity, { toValue: 0.8, duration: 1000, useNativeDriver: true }),
        ]),
      ])
    ).start();

    Animated.loop(
      Animated.sequence([
        Animated.delay(1400),
        Animated.parallel([
          Animated.timing(swipeX,       { toValue: -26, duration: 420, useNativeDriver: true }),
          Animated.timing(swipeOpacity, { toValue: 0.4, duration: 420, useNativeDriver: true }),
        ]),
        Animated.parallel([
          Animated.timing(swipeX,       { toValue: 0,   duration: 300, useNativeDriver: true }),
          Animated.timing(swipeOpacity, { toValue: 0.9, duration: 300, useNativeDriver: true }),
        ]),
        Animated.delay(500),
        Animated.parallel([
          Animated.timing(swipeX,       { toValue: 26,  duration: 420, useNativeDriver: true }),
          Animated.timing(swipeOpacity, { toValue: 0.4, duration: 420, useNativeDriver: true }),
        ]),
        Animated.parallel([
          Animated.timing(swipeX,       { toValue: 0,   duration: 300, useNativeDriver: true }),
          Animated.timing(swipeOpacity, { toValue: 0.9, duration: 300, useNativeDriver: true }),
        ]),
      ])
    ).start();
  }, []);

  // ── Info sheet ────────────────────────────────────────────────────────────
  const sheetY    = useRef(new Animated.Value(SHEET_HEIGHT)).current;
  const [sheetOpen, setSheetOpen] = useState(false);

  const openSheet = () => {
    setSheetOpen(true);
    anySheetOpenRef.current = true;
    Animated.spring(sheetY, { toValue: 0, bounciness: 3, speed: 14, useNativeDriver: true }).start();
  };
  const closeSheet = () => {
    Animated.timing(sheetY, { toValue: SHEET_HEIGHT, duration: 280, useNativeDriver: true })
      .start(() => {
        setSheetOpen(false);
        if (!reportOpenRef.current) anySheetOpenRef.current = false;
      });
  };

  // ── Report sheet ──────────────────────────────────────────────────────────
  const reportY    = useRef(new Animated.Value(REPORT_HEIGHT)).current;
  const [reportOpen, setReportOpen] = useState(false);
  const reportOpenRef = useRef(false);
  reportOpenRef.current = reportOpen;

  const openReport = () => {
    // Close info sheet first if open
    if (sheetOpen) closeSheet();
    setReportSubmitted(false);
    setSelectedReason(null);
    setReportOpen(true);
    anySheetOpenRef.current = true;
    Animated.spring(reportY, { toValue: 0, bounciness: 3, speed: 14, useNativeDriver: true }).start();
  };
  const closeReport = () => {
    Animated.timing(reportY, { toValue: REPORT_HEIGHT, duration: 280, useNativeDriver: true })
      .start(() => {
        setReportOpen(false);
        anySheetOpenRef.current = false;
      });
  };
  const submitReport = () => {
    if (!selectedReason) return;
    setReportSubmitted(true);
  };

  // ── Floating context menu ──────────────────────────────────────────────────
  const openMenu = () => {
    setMenuOpen(true);
    anySheetOpenRef.current = true;
    menuAnim.setValue(0);
    Animated.timing(menuAnim, {
      toValue: 1,
      duration: 160,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  };
  const closeMenu = (cb?: () => void) => {
    Animated.timing(menuAnim, {
      toValue: 0,
      duration: 120,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      setMenuOpen(false);
      anySheetOpenRef.current = false;
      cb?.();
    });
  };
  const menuOpacity = menuAnim;
  const menuScale   = menuAnim.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1] });
  const backdropOpacity = menuAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 0.08] });

  const handlePass    = () => swipeOut('left');
  const handleConnect = () => { closeSheet(); swipeOut('right'); };

  // Spinner only before the first deck exists; later refreshes run behind
  // the card on screen.
  if (deck === null && !error) {
    return (
      <>
        <Tabs.Screen options={{ tabBarStyle: { display: 'none' } }} />
        <View style={[s.root, { alignItems: 'center', justifyContent: 'center' }]}>
          <ActivityIndicator size="large" color={th.accent} />
        </View>
      </>
    );
  }

  if (!player) {
    // Three cases: the first load failed, nobody matched, or every player in
    // the deck has been passed or connected this visit.
    const failed = deck === null;
    const seenAll = !failed && deck.length > 0;
    const title = failed ? "Couldn't load players" : seenAll ? "You've seen everyone nearby" : 'No partners found';
    const body = failed
      ? 'Check your connection and try again.'
      : seenAll
        ? 'New players show up as they join. Check again later or widen your preferences.'
        : 'Check back later or update your preferences.';
    return (
      <>
        <Tabs.Screen options={{ tabBarStyle: { display: 'none' } }} />
        <View style={[s.root, { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }]}>
          <TouchableOpacity
            style={[s.topBtn, s.stateClose, { top: insets.top + 36 }]}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Ionicons name="close" size={20} color={F.onMedia} />
          </TouchableOpacity>
          <Text style={{ color: th.accent, fontSize: text.titleSm.size, fontWeight: '800', textAlign: 'center', marginBottom: 8 }}>
            {title}
          </Text>
          <Text style={{ color: whiteA(0.5), fontSize: text.caption.size, fontWeight: '500', textAlign: 'center' }}>
            {body}
          </Text>
          <TouchableOpacity
            style={s.stateBtn}
            onPress={reload}
            disabled={loading}
            activeOpacity={0.8}
            accessibilityRole="button"
          >
            {loading
              ? <ActivityIndicator size="small" color={th.textPrimary} />
              : <Text style={s.stateBtnText}>{failed ? 'Retry' : 'Check again'}</Text>}
          </TouchableOpacity>
        </View>
      </>
    );
  }

  return (
    <>
      <Tabs.Screen options={{ tabBarStyle: { display: 'none' } }} />
      <View style={s.root}>
      <StatusBar style="light" />

      {/* ── SWIPEABLE CARD ── */}
      <Animated.View
        key={player.id}
        style={[
          StyleSheet.absoluteFill,
          { transform: [{ translateX: cardX }, { rotate: cardRotation }] },
        ]}
        {...panResponder.panHandlers}
      >
        {/* Photo. Today a profile has at most one (its avatar); Plus may allow up
            to three later. With none, a placeholder instead of an empty frame. */}
        {player.photos.length > 0 ? (
          <>
            {/* Initials while the photo downloads (and if it never does). */}
            <View style={s.noPhoto}>
              <Text style={s.initials}>{initialsOf(player.name)}</Text>
            </View>
            {/* Keyed by player so a new card never shows the last one's photo. */}
            <Image
              key={`${player.id}:${photoIdx}`}
              source={{ uri: player.photos[photoIdx] }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
              // Android fades every new image in over 300ms; on a swipe deck
              // that reads as a flash of the initials on each card.
              fadeDuration={0}
            />
          </>
        ) : (
          <View style={s.noPhoto}>
            <Ionicons name="person-outline" size={72} color={whiteA(0.28)} />
            <Text style={s.noPhotoText}>No photo yet</Text>
          </View>
        )}

        {/* PASS badge */}
        <Animated.View style={[s.swipeBadge, s.passBadge, { opacity: passOpacity }]}>
          <Text style={s.passBadgeText}>PASS</Text>
        </Animated.View>

        {/* CONNECT badge */}
        <Animated.View style={[s.swipeBadge, s.connectBadge, { opacity: connectOpacity }]}>
          <Text style={s.connectBadgeText}>CONNECT</Text>
        </Animated.View>

        {/* Photo tap zones — left half = prev, right half = next */}
        <View style={s.tapZones} pointerEvents="box-none">
          <TouchableOpacity style={s.tapHalf} activeOpacity={1}
            onPress={() => setPhotoIdx(i => Math.max(0, i - 1))} />
          <TouchableOpacity style={s.tapHalf} activeOpacity={1}
            onPress={() => setPhotoIdx(i => Math.min(player.photos.length - 1, i + 1))} />
        </View>

        {/* Progress bar */}
        <View style={[s.progressRow, { top: insets.top + 10 }]}>
          {player.photos.map((_, i) => (
            <View key={i} style={[s.progressSeg, i === photoIdx && s.progressActive]} />
          ))}
        </View>

        {/* ── INFO CARD — extends to safe-area bottom ── */}
        <View
          style={[s.infoOverlay, { paddingBottom: 0 }]}
          pointerEvents="box-none"
        >
          <View style={[s.infoCard, { paddingBottom: insets.bottom + 14 }]} pointerEvents="box-none">

            {/* Animated swipe hint — inside card for darker backdrop. Red X / green
                tick chips (owner, 2026-10-02), the drag stamps' colours, so the hint
                and the PASS / CONNECT stamps read as one system; the sentence stays
                plain white, and the shapes carry the meaning without colour. */}
            <View style={s.swipeHintWrap} pointerEvents="none">
              <View style={s.swipeHandRow}>
                <View style={[s.swipeChip, { backgroundColor: SWIPE_PASS }]}>
                  <Ionicons name="close" size={16} color={F.onMedia} />
                </View>
                <Animated.View style={{ transform: [{ translateX: swipeX }], opacity: swipeOpacity }}>
                  <Ionicons name="hand-left-outline" size={21} color={whiteA(0.88)} />
                </Animated.View>
                <View style={[s.swipeChip, { backgroundColor: SWIPE_CONNECT }]}>
                  <Ionicons name="checkmark" size={16} color={F.onMedia} />
                </View>
              </View>
              <Text style={s.swipeHintText}>Swipe left to pass · right to connect</Text>
            </View>

            {/* Divider */}
            <View style={s.hintDivider} />

            {/* Name + verified + pulse */}
            <View style={s.nameRow}>
              <Text style={s.playerName}>{player.name}</Text>
              <Ionicons name="checkmark-circle" size={22} color={th.accent} style={{ marginLeft: 6, marginTop: 5 }} />
              <View style={s.pulseWrap}>
                <Animated.View style={[s.pulseRing, { transform: [{ scale: pulseScale }], opacity: pulseOpacity }]} />
                <View style={s.pulseDot} />
              </View>
            </View>

            {/* Compatibility */}
            <View style={[s.inlineRow, { marginBottom: 6 }]}>
              <Ionicons name="pulse-outline" size={12} color={th.accent} />
              <Text style={s.compatText}>{player.compatibility}% Match</Text>
            </View>

            {/* DUPR + Location */}
            <View style={s.metaRow}>
              <View style={s.inlineRow}>
                <Ionicons name="speedometer-outline" size={13} color={th.accent} />
                <Text style={s.duprText}>
                  {player.ratingType === 'none'
                    ? 'Unrated'
                    : `${player.dupr.toFixed(1)} ${player.ratingType === 'dupr' ? 'DUPR' : 'Self'}`}
                </Text>
              </View>
              <View style={s.metaDot} />
              <View style={s.inlineRow}>
                <Ionicons name="location-outline" size={12} color={whiteA(0.70)} />
                <Text style={s.locationText}>
                  {player.location}{player.distance != null ? ` · ${player.distance} mi` : ''}
                </Text>
              </View>
            </View>

            {/* Looking for */}
            <View style={[s.inlineRow, { marginBottom: 8 }]}>
              <Text style={s.lookingLabel}>Looking for </Text>
              <Text style={s.lookingValue}>{player.lookingFor}</Text>
              <Text style={s.skillRange}> · {player.skillRange}</Text>
            </View>

            {/* Tags */}
            <View style={s.tagsRow}>
              {player.tags1.map(t => <TagPill key={t.label} icon={t.icon} label={t.label} />)}
            </View>

            {/* Info btn + photo counter */}
            <View style={s.cardBottom} pointerEvents="box-none">
              <TouchableOpacity
                style={s.infoBtn} onPress={openSheet} activeOpacity={0.8}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="information-circle" size={28} color={whiteA(0.9)} />
              </TouchableOpacity>
              {/* The real count; nothing when there are no photos (it read "1/0"). */}
              {player.photos.length > 0 && (
                <View style={s.photoCount}>
                  <Ionicons name="camera-outline" size={12} color={F.onMedia} />
                  <Text style={s.photoCountText}>{photoIdx + 1}/{player.photos.length}</Text>
                </View>
              )}
            </View>
          </View>
        </View>
      </Animated.View>

      {/* ── PERSISTENT TOP BAR — stays fixed while cards swipe underneath ── */}
      <View style={[s.topControls, { top: insets.top + 36 }]} pointerEvents="box-none">
        <TouchableOpacity style={s.topBtn} onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Close">
          <Ionicons name="close" size={20} color={F.onMedia} />
        </TouchableOpacity>
        <View style={s.topRight} pointerEvents="box-none">
          {/* Connections — primary payoff, badged with mutual-match count */}
          <TouchableOpacity style={s.topBtn} onPress={() => router.push('/match/connections')}>
            <Ionicons name="people" size={18} color={F.onMedia} />
            {matchCount > 0 && (
              <View style={s.topBadge}>
                <Text style={s.topBadgeText}>{matchCount > 9 ? '9+' : matchCount}</Text>
              </View>
            )}
          </TouchableOpacity>
          {/* Saved players */}
          <TouchableOpacity style={s.topBtn} onPress={() => router.push('/match/saved')}>
            <Ionicons name="bookmark" size={16} color={F.onMedia} />
          </TouchableOpacity>
          {/* Incoming/outgoing requests */}
          <TouchableOpacity style={s.topBtn} onPress={() => router.push('/match/requests')}>
            <Ionicons name="person-add" size={16} color={F.onMedia} />
          </TouchableOpacity>
          {/* Overflow — Preferences + Report */}
          <TouchableOpacity style={s.topBtn} onPress={openMenu}>
            <Ionicons name="ellipsis-horizontal" size={17} color={F.onMedia} />
          </TouchableOpacity>
        </View>
      </View>

      {/* ── INFO SHEET (slides up) ── */}
      <Animated.View
        style={[s.sheet, { paddingBottom: insets.bottom + 8, transform: [{ translateY: sheetY }] }]}
      >
        <TouchableOpacity onPress={closeSheet} style={s.handleWrap} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Close">
          <View style={s.handle} />
        </TouchableOpacity>
        <View style={s.sheetHeaderRow}>
          <Text style={s.sheetTitle}>Interested in {player.name.split(' ')[0]}?</Text>
          <TouchableOpacity onPress={closeSheet} style={s.sheetCloseBtn} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={20} color={th.textMuted} />
          </TouchableOpacity>
        </View>
        <Text style={s.sheetSub}>Send a connect to start a conversation.</Text>
        <View style={s.actionRow}>
          <ActionBtn icon="close"        label="Pass"    onPress={handlePass}    tone="pass" />
          <ActionBtn icon="star-outline" label="Save"    onPress={() => {
              if (!player) return;
              persistLike(player.id, 'save', player.name);
            }} tone="save" />
          <ActionBtn icon="checkmark"    label="Connect" onPress={handleConnect} tone="connect" />
        </View>
        <View style={s.sheetHintRow}>
          <Ionicons name="swap-horizontal-outline" size={14} color={th.textMuted} />
          <Text style={s.sheetHintLabel}>Swipe left to pass, right to connect</Text>
        </View>
      </Animated.View>

      {/* ── FLOATING CONTEXT MENU ── */}
      {menuOpen && (
        <>
          {/* Dim backdrop — tapping dismisses the menu */}
          <Animated.View
            style={[mm.backdrop, { opacity: backdropOpacity }]}
            pointerEvents="none"
          />
          <TouchableOpacity
            style={[StyleSheet.absoluteFill, { zIndex: 30 }]}
            activeOpacity={1}
            onPress={() => closeMenu()}
          />

          {/* Popover panel */}
          <Animated.View
            style={[
              mm.popover,
              {
                top: insets.top + 82,   // below the top controls row (36 offset + 36 btn + 10 gap)
                right: 16,
                opacity: menuOpacity,
                transform: [{ scale: menuScale }],
              },
            ]}
          >
            {/* Caret pointing up toward the ⋯ button */}
            <View style={mm.caret} />

            {/* Main nav items */}
            {MATCH_MENU.map((item, i) => (
              <TouchableOpacity
                key={item.id}
                style={[mm.row, i === 0 && mm.rowFirst]}
                onPress={() => closeMenu(() => router.push(item.route as never))}
                activeOpacity={0.7}
              >
                <View style={mm.iconWrap}>
                  <Ionicons name={item.icon as never} size={19} color={th.textPrimary} />
                </View>
                <Text style={mm.rowLabel}>{item.label}</Text>
              </TouchableOpacity>
            ))}

            {/* Divider */}
            <View style={mm.divider} />

            {/* Danger: Report Profile */}
            <TouchableOpacity
              style={mm.row}
              onPress={() => closeMenu(openReport)}
              activeOpacity={0.7}
            >
              <View style={mm.iconWrap}>
                <Ionicons name="flag-outline" size={19} color={th.danger} />
              </View>
              <Text style={[mm.rowLabel, mm.rowLabelDanger]}>Report Profile</Text>
            </TouchableOpacity>
          </Animated.View>
        </>
      )}

      {/* ── REPORT SHEET (slides up) ── */}
      <Animated.View
        style={[s.reportSheet, { paddingBottom: insets.bottom + 8, transform: [{ translateY: reportY }] }]}
      >
        <TouchableOpacity onPress={closeReport} style={s.handleWrap} activeOpacity={0.7}>
          <View style={s.handle} />
        </TouchableOpacity>

        {reportSubmitted ? (
          /* ── Confirmation state ── */
          <View style={s.reportConfirm}>
            <View style={s.reportConfirmIcon}>
              <Ionicons name="checkmark-circle" size={52} color={th.accent} />
            </View>
            <Text style={s.reportConfirmTitle}>Report Submitted</Text>
            <Text style={s.reportConfirmSub}>
              Thank you. Our moderation team will review this profile within 24 hours.
            </Text>
            <TouchableOpacity style={s.reportDoneBtn} onPress={closeReport} activeOpacity={0.85}>
              <Text style={s.reportDoneBtnText}>Done</Text>
            </TouchableOpacity>
          </View>
        ) : (
          /* ── Form state ── */
          <>
            <View style={s.reportHeader}>
              <View style={s.reportIconCircle}>
                <Ionicons name="flag" size={20} color={th.danger} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.reportTitle}>Report Profile</Text>
                <Text style={s.reportSub}>Help keep Pickleball App safe</Text>
              </View>
              <TouchableOpacity onPress={closeReport} style={s.reportCloseBtn} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Close">
                <Ionicons name="close" size={22} color={th.textMuted} />
              </TouchableOpacity>
            </View>

            <View style={s.reasonList}>
              {REPORT_REASONS.map(r => {
                const selected = selectedReason === r.id;
                return (
                  <TouchableOpacity
                    key={r.id}
                    style={[s.reasonRow, selected && s.reasonRowSelected]}
                    onPress={() => setSelectedReason(r.id)}
                    activeOpacity={0.75}
                  >
                    <View style={[s.reasonIconWrap, selected && s.reasonIconSelected]}>
                      <Ionicons name={r.icon as never} size={16} color={selected ? th.onPrimary : th.textMuted} />
                    </View>
                    <Text style={[s.reasonLabel, selected && s.reasonLabelSelected]}>{r.label}</Text>
                    {selected && (
                      <Ionicons name="checkmark-circle" size={18} color={th.textPrimary} style={{ marginLeft: 'auto' }} />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              style={[s.reportSubmitBtn, !selectedReason && s.reportSubmitBtnDisabled]}
              onPress={submitReport}
              activeOpacity={0.85}
              disabled={!selectedReason}
            >
              <Text style={s.reportSubmitText}>Submit Report</Text>
            </TouchableOpacity>

            <TouchableOpacity onPress={closeReport} activeOpacity={0.7} style={s.reportCancelWrap}>
              <Text style={s.reportCancelText}>Cancel</Text>
            </TouchableOpacity>
          </>
        )}
      </Animated.View>
    </View>
    </>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: finderStage.background },

  // Tap zones
  tapZones: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row', zIndex: 4 },
  tapHalf: { flex: 1 },

  // Progress bar
  progressRow: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', gap: 4, zIndex: 10 },
  progressSeg: { flex: 1, height: 3, borderRadius: 2, backgroundColor: whiteA(0.28) },
  progressActive: { backgroundColor: th.accent },

  // Top controls
  topControls: {
    position: 'absolute', left: 16, right: 16,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', zIndex: 10,
  },
  topRight: { flexDirection: 'row', gap: 8 },
  topBtn: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: blackA(0.38),
    alignItems: 'center', justifyContent: 'center',
  },
  topBadge: {
    position: 'absolute', top: -4, right: -4,
    minWidth: 18, height: 18, borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: th.accent,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: th.textPrimary,
  },
  topBadgeText: { color: th.textPrimary, fontSize: 10, fontWeight: '800' },

  // Swipe badges
  swipeBadge: {
    position: 'absolute', top: SH * 0.14, zIndex: 12,
    paddingHorizontal: 18, paddingVertical: 10,
    borderRadius: shape.cta, borderWidth: 3,
  },
  passBadge:        { left: 24,  borderColor: SWIPE_PASS, transform: [{ rotate: '-15deg' }] },
  passBadgeText: { color: SWIPE_PASS, fontSize: 28, fontWeight: '900', letterSpacing: 2 },
  connectBadge:     { right: 24, borderColor: SWIPE_CONNECT,  transform: [{ rotate: '15deg'  }] },
  connectBadgeText: { color: SWIPE_CONNECT,  fontSize: 28, fontWeight: '900', letterSpacing: 2 },

  // Info overlay — anchored to bottom, no extra padding so card fills to edge
  infoOverlay: {
    position: 'absolute', bottom: -20, left: 0, right: 0,
    paddingHorizontal: 14, zIndex: 5,
  },

  // Card with 30% opacity — extends to safe-area bottom via dynamic paddingBottom
  infoCard: {
    backgroundColor: blackA(0.30),
    borderTopLeftRadius: 20, borderTopRightRadius: 20,
    paddingHorizontal: 16, paddingTop: 14,
    borderWidth: 1, borderColor: whiteA(0.10),
    borderBottomWidth: 0,
  },

  nameRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 4 },
  playerName: { color: F.onMedia, fontSize: text.heroTitle.size, fontWeight: '800', letterSpacing: -0.5 },

  pulseWrap: { position: 'relative', width: 14, height: 14, marginLeft: 10, marginTop: 11 },
  pulseRing: { position: 'absolute', width: 14, height: 14, borderRadius: 7, backgroundColor: F.online },
  pulseDot: { width: 9, height: 9, borderRadius: 4.5, backgroundColor: F.online, margin: 2.5 },

  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 5 },
  metaDot: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: whiteA(0.35) },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },

  duprText: { color: F.onMedia,                      fontSize: text.chipValue.size, fontWeight: '800' },
  compatText: { color: th.accent,                      fontSize: text.chipValue.size, fontWeight: '800' },
  locationText: { color: whiteA(0.75),    fontSize: text.caption.size, fontWeight: '500' },
  lookingLabel: { color: whiteA(0.60),    fontSize: text.caption.size, fontWeight: '500' },
  lookingValue: { color: F.onMedia,                      fontSize: text.chipValue.size, fontWeight: '800' },
  skillRange: { color: th.accent,                      fontSize: text.chipValue.size, fontWeight: '800' },
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginBottom: 10 },

  cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  infoBtn: { padding: 2 },
  noPhoto: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: finderStage.noPhoto,
    alignItems: 'center', justifyContent: 'center', gap: 10,
    paddingBottom: 220, // sit above the info card, not behind it
  },
  noPhotoText: { color: whiteA(0.4), fontSize: text.caption.size, fontWeight: '600', letterSpacing: 0.3 },
  initials: { color: whiteA(0.28), fontSize: 72, fontWeight: '800', letterSpacing: 2 },
  stateClose: { position: 'absolute', left: 16 },
  stateBtn: {
    marginTop: 20, minWidth: 140, height: 44, paddingHorizontal: 22,
    borderRadius: shape.pill, backgroundColor: th.accent,
    alignItems: 'center', justifyContent: 'center',
  },
  stateBtnText: { color: th.textPrimary, fontSize: text.controlLabel.size, fontWeight: '800' },
  photoCount: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: whiteA(0.12), borderRadius: shape.cta,
    paddingHorizontal: 9, paddingVertical: 4,
  },
  photoCountText: { color: F.onMedia, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },

  hintDivider: { height: 1, backgroundColor: whiteA(0.10), marginBottom: 10 },

  // Swipe hint — now inside card
  swipeHintWrap: { alignItems: 'center', gap: 5, paddingTop: 15, paddingBottom: 10 },
  // The hand travels ±26px (the hint loop), so the gap keeps it clear of the chips.
  swipeHandRow: { flexDirection: 'row', alignItems: 'center', gap: 36 },
  swipeChip: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  swipeHintText: { color: whiteA(0.72), fontSize: text.caption.size, fontWeight: '500', letterSpacing: 0.2 },

  // ── Shared sheet styles ───────────────────────────────────────────────────
  handleWrap: { alignItems: 'center', paddingVertical: 8 },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: th.handle },

  // Info sheet
  sheet: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    height: SHEET_HEIGHT,
    backgroundColor: th.surfaceElevated,
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 24, paddingTop: 10,
    zIndex: 20,
    shadowColor: th.shadow, shadowOpacity: 0.2, shadowRadius: 20, shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
  sheetHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  sheetTitle: { color: th.textPrimary, fontSize: text.modalTitle.size, fontWeight: '900', textAlign: 'center', flex: 1 },
  sheetCloseBtn: { position: 'absolute', right: 0, width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  sheetSub: { color: th.textMuted, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center', marginBottom: 20 },
  actionRow: { flexDirection: 'row', justifyContent: 'center', gap: 28, marginBottom: 16 },
  sheetHintRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  sheetHintLabel: { color: th.textMuted, fontSize: text.caption.size, fontWeight: '500' },

  // ── Report sheet ──────────────────────────────────────────────────────────
  reportSheet: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    height: REPORT_HEIGHT,
    backgroundColor: th.surface,
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 20, paddingTop: 4,
    zIndex: 21,
    shadowColor: th.shadow, shadowOpacity: 0.22, shadowRadius: 24, shadowOffset: { width: 0, height: -4 },
    elevation: 14,
  },

  reportHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    marginBottom: 18, paddingTop: 4, justifyContent: 'space-between',
  },
  reportCloseBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  reportIconCircle: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: th.dangerBg,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: th.dangerBorder,
  },
  reportTitle: { color: th.textPrimary, fontSize: text.modalTitle.size, fontWeight: '900' },
  reportSub: { color: th.textMuted, fontSize: text.caption.size, fontWeight: '500', marginTop: 1 },

  reasonList: { gap: 6, marginBottom: 20 },
  reasonRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 11, paddingHorizontal: 14,
    borderRadius: shape.panel, borderWidth: 1.5, borderColor: th.border,
    backgroundColor: th.surface,
  },
  reasonRowSelected: {
    borderColor: th.textPrimary, backgroundColor: th.surfaceElevated,
  },
  reasonIconWrap: {
    width: 30, height: 30, borderRadius: 15,
    backgroundColor: th.surfaceElevated,
    alignItems: 'center', justifyContent: 'center',
  },
  reasonIconSelected: { backgroundColor: th.primary },
  reasonLabel: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', flex: 1 },
  reasonLabelSelected: { fontWeight: '700' },

  reportSubmitBtn: {
    backgroundColor: th.primary, borderRadius: shape.cta,
    paddingVertical: 15, alignItems: 'center', marginBottom: 10,
  },
  reportSubmitBtnDisabled: { opacity: 0.38 },
  reportSubmitText: { color: th.onPrimary, fontSize: text.actionLarge.size, fontWeight: '800' },

  reportCancelWrap: { alignItems: 'center', paddingVertical: 6 },
  reportCancelText: { color: th.textMuted, fontSize: text.action.size, fontWeight: '800' },

  // Confirmation
  reportConfirm: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 20 },
  reportConfirmIcon: { marginBottom: 14 },
  reportConfirmTitle: { color: th.textPrimary, fontSize: text.modalTitle.size, fontWeight: '900', marginBottom: 8 },
  reportConfirmSub: { color: th.textMuted, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center', lineHeight: 20, maxWidth: 280, marginBottom: 28 },
  reportDoneBtn: {
    backgroundColor: th.primary, borderRadius: shape.cta,
    paddingVertical: 14, paddingHorizontal: 48,
  },
  reportDoneBtnText: { color: th.onPrimary, fontSize: text.actionLarge.size, fontWeight: '800' },
});

const mmStyles = (th: ThemeRoles) => StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: th.primary,
    zIndex: 30,
  },

  popover: {
    position: 'absolute',
    width: 248,
    backgroundColor: th.surface,
    borderRadius: 22,
    paddingVertical: 5,
    zIndex: 31,
    shadowColor: th.shadow,
    shadowOpacity: 0.13,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 16,
  },

  caret: {
    position: 'absolute',
    top: -7,
    right: 13,
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderBottomWidth: 8,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: th.surface,
  },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    marginHorizontal: 5,
    borderRadius: shape.panel,
    height: 50,
  },
  rowFirst: { marginTop: 4 },

  iconWrap: {
    width: 32, height: 32, borderRadius: shape.cta,
    backgroundColor: th.background,
    alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  rowLabel: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', letterSpacing: 0 },
  rowLabelDanger: { color: th.danger },

  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: th.border,
    marginHorizontal: 10,
    marginVertical: 3,
  },
});
