import React, { useCallback, useState, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  Modal, Pressable, Alert, TextInput, KeyboardAvoidingView, Platform, ActivityIndicator,
  Animated, AccessibilityInfo, Easing,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { IS_INTERNAL_BUILD } from '@/lib/featureFlags';
import { StatusBar } from 'expo-status-bar';
import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { makeTeamShortener, teamFull } from '@shared/teamNames';
import { StatusChip } from '@/components';
import { useSession } from '@/hooks/useSession';
import { requireAuth } from '@/lib/authGuard';
import { fetchTournamentById } from '@/lib/supabase/tournaments';
import { fetchTournamentRegistrations } from '@/lib/supabase/registrations';
import {
  fetchBracket,
  createBracket,
  validateScores,
  type DirectorBracket,
  type DirectorBracketMatch,
} from '@/lib/supabase/brackets';
import { teamLabel } from '@/lib/directorBracketStore';
import {
  addThirdPlaceMatch, assignCourt, correctMatchScore, fetchCourtQueue, fetchCourtsInUse, fetchLatestScoreEdit,
  previewScoreCorrection, saveMatchScore, type CourtInUse,
} from '@/lib/supabase/matches';
import { supabase } from '@/lib/supabase';
import { courtLabel } from '@/lib/tournamentCourts';
import { CourtsSheet } from '@/components/CourtsSheet';
import { buildBracketFromPools, fetchDivisionPools, planBracketFromPools, type BracketPlan, type DivisionPools } from '@/lib/supabase/pools';
import { BuildBracketSheet } from '@/components/BuildBracketSheet';
import { useSupportContext } from '@/lib/support/supportContext';
import type { TournamentRegistration } from '@/lib/registrationStore';
import type { Tournament } from '@/lib/tournamentTypes';
import { DirectorOnly } from '@/components/DirectorOnly';
import { confirmBracketFormat } from '@/lib/tournamentFormats';
import { DivisionPlayChip, DivisionPlayControl, playState } from '@/components/DivisionPlayControl';
import { fetchDivisionsForTournament, setDivisionPlayStatus, type DivisionData } from '@/lib/supabase/divisions';
import { reportSilentFailure } from '@/lib/observability/reportError';

// ─── Theme ────────────────────────────────────────────────────────────────────


// ─── Helpers ──────────────────────────────────────────────────────────────────

function matchStatusVariant(
  s: DirectorBracketMatch['status'],
): 'gray' | 'gold' | 'green' | 'navy' {
  switch (s) {
    case 'pending':     return 'gray';
    case 'scheduled':   return 'gold';
    case 'in_progress': return 'navy';
    case 'completed':   return 'green';
    default:            return 'gray';
  }
}

function matchStatusLabel(s: DirectorBracketMatch['status']): string {
  switch (s) {
    case 'pending':     return 'Pending';
    case 'scheduled':   return 'Scheduled';
    case 'in_progress': return 'Live';
    case 'completed':   return 'Completed';
    default:            return s;
  }
}

function bracketStatusVariant(s: DirectorBracket['status']): 'gray' | 'gold' | 'green' {
  switch (s) {
    case 'not_started': return 'gold';
    case 'in_progress': return 'gold';
    case 'completed':   return 'green';
    default:            return 'gray';
  }
}

function bracketStatusLabel(s: DirectorBracket['status']): string {
  switch (s) {
    case 'not_started': return 'Ready';
    case 'in_progress': return 'In Progress';
    case 'completed':   return 'Completed';
    default:            return s;
  }
}

function initials(name: string): string {
  return name.split(' ').map(w => w[0] ?? '').join('').slice(0, 2).toUpperCase();
}

function comingSoon(feature: string) {
  Alert.alert('Coming Soon', `${feature} is not available yet.`);
}

// ─── Participant row ──────────────────────────────────────────────────────────

function ParticipantRow({
  participant, isWinner, isLoser, isBye, seed, score,
}: {
  participant: DirectorBracketMatch['participant1'];
  isWinner: boolean;
  isLoser: boolean;
  isBye: boolean;
  seed?: number;
  score?: number;
}) {
  const pr = useThemedStyles(prStyles);
  const { roles: th } = useTheme();
  const isEmpty = participant === null && !isBye;
  const txtColor = isLoser ? th.textSecondary : isWinner ? th.success : isEmpty ? th.textSecondary : th.textPrimary;

  return (
    <View style={[
      pr.row,
      isWinner && { backgroundColor: th.successBg, borderColor: 'rgba(34,197,94,0.30)', borderWidth: 1, borderRadius: 8 },
    ]}>
      {/* 0 means no seed (bracket not built with standard placement). */}
      {!!seed && (
        <View style={pr.seed}>
          <Text style={pr.seedText}>{isBye ? '' : seed}</Text>
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={[pr.name, { color: txtColor, opacity: isLoser ? 0.5 : 1 }]} numberOfLines={1}>
          {isBye ? 'BYE' : isEmpty ? 'Awaiting...' : participant!.name}
        </Text>
        {participant?.partnerName && !isEmpty && !isBye && (
          <Text style={pr.partner} numberOfLines={1}>w/ {participant.partnerName}</Text>
        )}
      </View>
      {score !== undefined && (
        <Text style={[pr.score, { color: isWinner ? th.success : isLoser ? th.textSecondary : th.textPrimary }]}>
          {score}
        </Text>
      )}
      {isWinner && <Ionicons name="trophy" size={13} color={th.success} />}
    </View>
  );
}

const prStyles = (th: ThemeRoles) => StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 10, paddingVertical: 8,
  },
  seed: {
    width: 18, height: 18, borderRadius: 9,
    backgroundColor: th.background, alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  seedText: { color: th.textSecondary, fontSize: text.microLabel.size, fontWeight: '700' },
  name: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700' },
  partner: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 1 },
  score: { fontSize: text.modalTitle.size, fontWeight: '900', minWidth: 26, textAlign: 'right' },
});

// ─── Match card ───────────────────────────────────────────────────────────────

// How many queued matches get an "Up next" badge.
const UP_NEXT_SHOWN = 5;

// Queue banner on a match card. #1 (gets the next free court) is solid gold
// and pulses so it reads from across a facility; #2-5 are a calm "ON DECK"
// so the screen isn't a wall of blinking cards. Reduce Motion: no pulse.
function UpNextBanner({ position }: { position: number }) {
  const mc = useThemedStyles(mcStyles);
  const { roles: th } = useTheme();
  const first = position === 1;
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!first) return;
    let loop: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(reduce => {
        if (cancelled || reduce) return;
        loop = Animated.loop(
          Animated.sequence([
            Animated.timing(opacity, { toValue: 0.45, duration: 750, useNativeDriver: true }),
            Animated.timing(opacity, { toValue: 1, duration: 750, useNativeDriver: true }),
          ]),
        );
        loop.start();
      })
      .catch(reportSilentFailure('division-bracket:queue'));
    return () => {
      cancelled = true;
      loop?.stop();
      opacity.setValue(1);
    };
  }, [first, opacity]);

  return (
    <Animated.View
      style={[mc.upNextBadge, first ? mc.upNextFirst : mc.upNextDeck, first && { opacity }]}
      accessibilityLabel={first ? 'Up next' : `On deck, number ${position}`}
    >
      {position === 2 ? (
        <OnDeckTicker label={`ON DECK #${position}`} />
      ) : (
        <>
          <Ionicons name={first ? 'megaphone' : 'hourglass-outline'} size={first ? 13 : 11} color={first ? th.textPrimary : th.danger} />
          <Text style={[mc.upNextText, first ? mc.upNextTextFirst : mc.onDeckText]}>
            {first ? 'UP NEXT' : `ON DECK #${position}`}
          </Text>
        </>
      )}
    </Animated.View>
  );
}

// ON DECK #2 as a ticker scrolling inside its own banner (owner's request):
// three copies of one segment slide left by exactly one segment width and
// loop, so it reads as continuous. Clipped by the banner. Reduce Motion: static.
function OnDeckTicker({ label }: { label: string }) {
  const mc = useThemedStyles(mcStyles);
  const { roles: th } = useTheme();
  const [segmentWidth, setSegmentWidth] = useState(0);
  const x = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!segmentWidth) return;
    let loop: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(reduce => {
        if (cancelled || reduce) return;
        x.setValue(0);
        loop = Animated.loop(
          Animated.timing(x, {
            toValue: -segmentWidth,
            duration: 4000,
            easing: Easing.linear,
            useNativeDriver: true,
          }),
        );
        loop.start();
      })
      .catch(reportSilentFailure('division-bracket:queue-refresh'));
    return () => {
      cancelled = true;
      loop?.stop();
    };
  }, [segmentWidth, x]);

  const segment = (key: string, measure?: boolean) => (
    <View
      key={key}
      style={mc.tickerSegment}
      onLayout={measure ? e => setSegmentWidth(e.nativeEvent.layout.width) : undefined}
    >
      <Ionicons name="hourglass-outline" size={11} color={th.danger} />
      <Text style={[mc.upNextText, mc.onDeckText]} numberOfLines={1}>{label}</Text>
      <Text style={[mc.upNextText, mc.onDeckText]}>{'  \u2022  '}</Text>
    </View>
  );

  return (
    <View style={mc.tickerClip}>
      <Animated.View style={[mc.tickerTrack, { transform: [{ translateX: x }] }]}>
        {segment('a', true)}
        {segment('b')}
        {segment('c')}
      </Animated.View>
    </View>
  );
}

function MatchCard({
  match,
  queuePos,
  onAssignCourt,
  onEnterScore,
  onEditScore,
  onShowEdit,
}: {
  match: DirectorBracketMatch;
  /** 1-based place in the tournament-wide court queue (court_queue()), if waiting. */
  queuePos?: number;
  onAssignCourt: (m: DirectorBracketMatch) => void;
  onEnterScore:  (m: DirectorBracketMatch) => void;
  /** Correct a completed match's score (20260928190000). */
  onEditScore?:  (m: DirectorBracketMatch) => void;
  /** Show the "i" details of a corrected score. */
  onShowEdit?:   (m: DirectorBracketMatch) => void;
}) {
  const mc = useThemedStyles(mcStyles);
  const { roles: th } = useTheme();
  const isCompleted = match.status === 'completed';
  const p1 = match.participant1;
  const p2 = match.participant2;
  // A PERMANENT double bye only exists in round 0: a first-round slot that
  // was empty from seeding (more bracket slots than entrants) and will never
  // fill. From round 1 on, "both null" instead means "awaiting both feeder
  // matches" — it WILL resolve once earlier rounds are scored. Conflating the
  // two hid every later round entirely before any match had been played:
  // Round of 16 showed a header and nothing else, because every one of its
  // matches was "both null" and got treated as a dead bye.
  const isDoubleBye = p1 === null && p2 === null && match.roundIndex === 0;
  const isBye1 = p1 !== null && p2 === null && isCompleted;
  const isBye2 = p2 !== null && p1 === null && isCompleted;
  // A court is only held by a match that can start: both sides known.
  const canAssign  = !isCompleted && p1 !== null && p2 !== null;
  const canScore   = !isCompleted && p1 !== null && p2 !== null;
  const isAwaiting = !isCompleted && (p1 === null || p2 === null) && !isDoubleBye;
  const hasScores  = match.score1 !== undefined && match.score2 !== undefined;

  if (isDoubleBye) return null;

  // On court now (assigned, unfinished) vs. waiting near the front of the queue.
  const onCourt = match.court !== undefined && !isCompleted;
  const upNext = !onCourt && queuePos !== undefined && queuePos <= UP_NEXT_SHOWN ? queuePos : undefined;

  return (
    <View style={[mc.card, onCourt && mc.cardOnCourt, upNext !== undefined && (upNext === 1 ? mc.cardUpFirst : mc.cardUpNext)]}>
      {/* Match header */}
      <View style={mc.header}>
        <Text style={mc.matchNum}>Match {match.matchNumber + 1}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {match.scoreEdit && (
            <Pressable
              onPress={() => onShowEdit?.(match)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Score was edited. Show details"
            >
              <Ionicons name="information-circle" size={18} color={th.accent} />
            </Pressable>
          )}
          <StatusChip label={matchStatusLabel(match.status)} variant={matchStatusVariant(match.status)} />
        </View>
      </View>

      {upNext !== undefined && <UpNextBanner position={upNext} />}

      {/* Court badge */}
      {match.court !== undefined && (
        <View style={[mc.courtBadge, onCourt && mc.courtBadgeLive]}>
          <Ionicons name={onCourt ? 'radio-button-on' : 'location-outline'} size={11} color={onCourt ? th.onGold : th.accent} />
          <Text style={[mc.courtText, onCourt && mc.courtTextLive]}>
            {onCourt ? `ON ${courtLabel(match.court).toUpperCase()}` : courtLabel(match.court)}
          </Text>
        </View>
      )}

      {/* Participants + scores */}
      <View style={mc.participants}>
        <ParticipantRow
          participant={p1}
          isWinner={isCompleted && match.winnerId === p1?.id}
          isLoser={isCompleted && match.winnerId !== p1?.id && p1 !== null}
          isBye={isBye2}
          seed={p1?.seed}
          score={hasScores ? match.score1 : undefined}
        />
        <View style={mc.divider} />
        <ParticipantRow
          participant={p2}
          isWinner={isCompleted && match.winnerId === p2?.id}
          isLoser={isCompleted && match.winnerId !== p2?.id && p2 !== null}
          isBye={isBye1}
          seed={p2?.seed}
          score={hasScores ? match.score2 : undefined}
        />
      </View>

      {/* Awaiting */}
      {isAwaiting && (
        <View style={mc.awaiting}>
          <Ionicons name="time-outline" size={12} color={th.textSecondary} />
          <Text style={mc.awaitingText}>Awaiting Previous Round</Text>
        </View>
      )}

      {/* Correct a completed result (not a bye) */}
      {isCompleted && p1 !== null && p2 !== null && hasScores && onEditScore && (
        <View style={mc.actions}>
          <TouchableOpacity style={mc.actionBtn} activeOpacity={0.8} onPress={() => onEditScore(match)}>
            <Ionicons name="create-outline" size={12} color={th.textPrimary} />
            <Text style={mc.actionLabel} numberOfLines={1}>Edit score</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Action buttons */}
      {!isCompleted && !isAwaiting && (
        <View style={mc.actions}>
          <TouchableOpacity
            style={[mc.actionBtn, !canAssign && mc.actionBtnDisabled]}
            activeOpacity={canAssign ? 0.8 : 1}
            onPress={canAssign ? () => onAssignCourt(match) : undefined}
          >
            <Ionicons name="location-outline" size={12} color={canAssign ? th.textPrimary : th.textSecondary} />
            {/* numberOfLines + adjustsFontSizeToFit: a safety net on top of the
                width fix above, so a locale with a longer label (or an
                unusually wide court number) shrinks a point rather than
                wrapping onto a second line and colliding with the next
                button, which is what "Assign Court" / "Enter Score" were
                doing at the old card width. */}
            <Text
              style={[mc.actionLabel, !canAssign && mc.actionLabelDisabled]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {match.court !== undefined ? courtLabel(match.court) : 'Assign Court'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[mc.actionBtn, mc.actionBtnAccent, !canScore && mc.actionBtnDisabled]}
            activeOpacity={canScore ? 0.8 : 1}
            onPress={canScore ? () => onEnterScore(match) : undefined}
          >
            <Ionicons name="create-outline" size={12} color={canScore ? th.onPrimary : th.textSecondary} />
            <Text
              style={[mc.actionLabelAccent, !canScore && mc.actionLabelDisabled]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              Enter Score
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Completed footer */}
      {isCompleted && (
        <View style={mc.completedRow}>
          <Ionicons name="checkmark-circle" size={13} color={th.success} />
          <Text style={mc.completedText}>
            {hasScores ? `${match.score1} – ${match.score2}` : 'Completed'}
          </Text>
        </View>
      )}
    </View>
  );
}

const mcStyles = (th: ThemeRoles) => StyleSheet.create({
  card: {
    // 220 left no room for the two action-button labels below ("Assign
    // Court" / "Enter Score") at their bold, letter-spaced size — the text
    // overflowed its button and visually collided with its neighbour.
    // Nothing else in this file keys off this number (checked: no connector
    // lines, no other hardcoded 220), so widening it is a safe, local fix.
    width: 240, backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, overflow: 'hidden', marginBottom: 10,
  },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 10, paddingTop: 10, paddingBottom: 6,
  },
  matchNum: { color: th.textSecondary, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },
  courtBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: th.accentBg, paddingHorizontal: 10, paddingVertical: 5,
    borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: th.accentBorder,
  },
  courtText: { color: th.accent, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },
  cardOnCourt: { borderColor: th.accent, borderWidth: 2 },
  cardUpNext: { borderColor: th.accentBorder, borderWidth: 1.5 },
  cardUpFirst: { borderColor: th.textPrimary, borderWidth: 2 },
  courtBadgeLive: { backgroundColor: th.accent, borderColor: th.accent },
  courtTextLive: { color: th.onGold },
  upNextBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 10, paddingVertical: 5,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: th.border,
  },
  upNextFirst: { backgroundColor: th.accent, paddingVertical: 8, borderColor: th.accent },
  upNextDeck: { backgroundColor: th.accentBg, borderColor: th.accentBorder },
  upNextText: { color: th.textPrimary, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },
  upNextTextFirst: { fontSize: text.rowTitle.size, fontWeight: '900' },
  onDeckText: { color: th.danger },
  tickerClip: { flex: 1, overflow: 'hidden' },
  tickerTrack: { flexDirection: 'row', alignSelf: 'flex-start' },
  tickerSegment: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 0 },
  participants: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: th.border },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: th.border, marginHorizontal: 10 },
  awaiting: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 10, paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: th.border,
  },
  awaitingText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', fontStyle: 'italic' },
  actions: {
    flexDirection: 'row', gap: 4, padding: 8,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: th.border,
  },
  actionBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
    // A little horizontal padding INSIDE each button, not none: with zero
    // padding the label sat flush against the border, which read as even
    // more cramped than the missing space actually was.
    borderWidth: 1, borderColor: th.border, borderRadius: shape.badge,
    paddingVertical: 8, paddingHorizontal: 4,
  },
  actionBtnAccent: { backgroundColor: th.primary, borderColor: th.textPrimary },
  actionBtnDisabled: { opacity: 0.4 },
  // microLabel (10/700, no tracking) rather than cardLabel (11/800/ls0.8) —
  // the smallest role in the shared scale, picked because these two labels
  // are exactly the "under a button, no room to spare" case it exists for.
  // Also buys back the width text.cardLabel's letter-spacing was spending.
  // Matches this file's existing convention (see tabLabel below): size comes
  // from the token, weight is written as the plain string RN's fontWeight
  // wants, matching the token's own (numeric) 700.
  actionLabel: { color: th.textPrimary, fontSize: text.microLabel.size, fontWeight: '700' },
  actionLabelAccent: { color: th.onPrimary, fontSize: text.microLabel.size, fontWeight: '700' },
  actionLabelDisabled: { color: th.textSecondary },
  completedRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 10, paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: th.border,
  },
  completedText: { color: th.success, fontSize: text.rowValue.size, fontWeight: '800' },
});

// ─── Court assignment modal ───────────────────────────────────────────────────
// Lists the tournament's own courts (tournaments.courts, by real name) with
// live status across EVERY division: a court is in use while a match on it is
// unfinished, and frees itself when that match's score is saved.

function CourtModal({
  match, courts, inUse, loadingUse, onSelect, onClear, onManage, onClose, divisionLive = true,
}: {
  match: DirectorBracketMatch;
  courts: string[];
  inUse: CourtInUse[];
  loadingUse: boolean;
  onSelect: (court: string) => void;
  onClear: () => void;
  onManage: () => void;
  onClose: () => void;
  /** Hand-assigning is always allowed; this only adds a note when the division isn't live. */
  divisionLive?: boolean;
}) {
  const cm = useThemedStyles(cmStyles);
  const { roles: th } = useTheme();
  const busy = new Map(inUse.filter(u => u.matchId !== match.id).map(u => [u.court, u]));
  const current = match.court;
  const currentNotListed = current !== undefined && !courts.includes(current);

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose}>
      <Pressable style={cm.backdrop} onPress={onClose}>
        <Pressable style={cm.sheet} onPress={() => {}}>
          <View style={cm.handle} />
          <Text style={cm.title}>Assign Court</Text>
          <Text style={cm.sub}>Match {match.matchNumber + 1} — {match.roundName}</Text>
          {!divisionLive && (
            <Text style={cm.note}>
              This division isn&apos;t live, so it won&apos;t get courts automatically. You can still assign one by hand.
            </Text>
          )}

          {courts.length === 0 ? (
            <View style={cm.empty}>
              <Text style={cm.emptyText}>
                This tournament has no courts set yet. Add the courts reserved at the venue, e.g. 7-12.
              </Text>
              <TouchableOpacity style={cm.primaryBtn} onPress={onManage} activeOpacity={0.85}>
                <Text style={cm.primaryLabel}>Set up courts</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              {loadingUse && <ActivityIndicator color={th.accent} style={{ marginBottom: 10 }} />}
              <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={cm.grid}>
                {courts.map(c => {
                  const mine = current === c;
                  const taken = busy.get(c);
                  const disabled = !!taken || mine || loadingUse;
                  return (
                    <TouchableOpacity
                      key={c}
                      style={[cm.courtBtn, mine && cm.courtBtnSelected, taken && cm.courtBtnBusy]}
                      activeOpacity={0.8}
                      disabled={disabled}
                      onPress={() => onSelect(c)}
                      accessibilityRole="button"
                      accessibilityState={{ disabled, selected: mine }}
                      accessibilityLabel={
                        taken ? `${courtLabel(c)}, in use` : mine ? `${courtLabel(c)}, this match` : `${courtLabel(c)}, available`
                      }
                    >
                      <Text style={[cm.courtLabel, mine && cm.courtLabelSelected, taken && cm.courtLabelBusy]} numberOfLines={1}>
                        {courtLabel(c)}
                      </Text>
                      <Text
                        style={[cm.courtStatus, mine && cm.courtLabelSelected, taken && cm.courtStatusBusy]}
                        numberOfLines={2}
                      >
                        {mine
                          ? 'This match'
                          : taken
                            ? `In use · ${taken.divisionName} ${taken.roundName} M${taken.matchNumber + 1}`
                            : 'Available'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
              {currentNotListed && (
                <Text style={cm.note}>
                  This match is on {courtLabel(current)}, which is no longer in the tournament&apos;s courts.
                </Text>
              )}
            </>
          )}

          <View style={cm.footerRow}>
            {current !== undefined && (
              <TouchableOpacity style={cm.footerBtn} onPress={onClear} activeOpacity={0.7}>
                <Text style={cm.footerLabel}>Clear court</Text>
              </TouchableOpacity>
            )}
            {courts.length > 0 && (
              <TouchableOpacity style={cm.footerBtn} onPress={onManage} activeOpacity={0.7}>
                <Text style={cm.footerLabel}>Manage courts</Text>
              </TouchableOpacity>
            )}
          </View>
          <TouchableOpacity style={cm.cancelBtn} onPress={onClose} activeOpacity={0.7}>
            <Text style={cm.cancelLabel}>Cancel</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const cmStyles = (th: ThemeRoles) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(10,18,40,0.50)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: th.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 20, paddingBottom: 32,
  },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: th.border, alignSelf: 'center', marginVertical: 12 },
  title: { color: th.textPrimary, fontSize: text.modalTitle.size, fontWeight: '900', marginBottom: 4 },
  sub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginBottom: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  courtBtn: {
    width: '30%', aspectRatio: 1.3, alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: th.background, borderWidth: 1, borderColor: th.border, borderRadius: shape.cta,
  },
  courtBtnSelected: { backgroundColor: th.primary, borderColor: th.textPrimary },
  courtBtnBusy: { backgroundColor: th.surface, borderStyle: 'dashed' },
  courtLabel: { color: th.textPrimary, fontSize: text.controlLabel.size, fontWeight: '700' },
  courtLabelSelected: { color: th.onPrimary },
  courtLabelBusy: { color: th.textSecondary },
  courtStatus: { color: th.success, fontSize: 10, fontWeight: '700', textAlign: 'center', paddingHorizontal: 4 },
  courtStatusBusy: { color: th.textSecondary, fontWeight: '600' },
  empty: { gap: 12, marginBottom: 12 },
  emptyText: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 19 },
  primaryBtn: { backgroundColor: th.primary, borderRadius: shape.cta, paddingVertical: 13, alignItems: 'center' },
  primaryLabel: { color: th.onPrimary, fontSize: text.action.size, fontWeight: '800' },
  note: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginBottom: 10 },
  footerRow: { flexDirection: 'row', justifyContent: 'center', gap: 24, marginBottom: 12 },
  footerBtn: { paddingVertical: 6 },
  footerLabel: { color: th.textPrimary, fontSize: text.action.size, fontWeight: '800', textDecorationLine: 'underline' },
  cancelBtn: { alignItems: 'center', paddingVertical: 14, borderWidth: 1, borderColor: th.border, borderRadius: shape.cta },
  cancelLabel: { color: th.textSecondary, fontSize: text.action.size, fontWeight: '800' },
});

// ─── Match result modal (Phase 3) ─────────────────────────────────────────────

function MatchResultModal({
  match,
  bottomInset,
  onSave,
  onClose,
  editing = false,
}: {
  match: DirectorBracketMatch;
  bottomInset: number;
  onSave: (score1: number, score2: number, reason?: string) => void;
  onClose: () => void;
  /** Correcting a completed result: pre-filled, reason required. */
  editing?: boolean;
}) {
  const rm = useThemedStyles(rmStyles);
  const { roles: th } = useTheme();
  const [s1, setS1] = useState(match.score1 !== undefined ? String(match.score1) : '');
  const [s2, setS2] = useState(match.score2 !== undefined ? String(match.score2) : '');
  const [reason, setReason] = useState('');
  const p1 = match.participant1;
  const p2 = match.participant2;

  if (!p1 || !p2) return null;

  function handleSave() {
    const n1 = parseInt(s1.trim(), 10);
    const n2 = parseInt(s2.trim(), 10);
    if (isNaN(n1) || isNaN(n2)) {
      Alert.alert('Invalid Scores', 'Please enter a score for each player.');
      return;
    }
    const validationError = validateScores(n1, n2);
    if (validationError) {
      Alert.alert('Invalid Score', validationError);
      return;
    }
    if (editing) {
      if (reason.trim().length < 3) {
        Alert.alert('Reason required', 'Say briefly why the score is being corrected.');
        return;
      }
      if (n1 === match.score1 && n2 === match.score2) {
        Alert.alert('No change', 'The score is the same as before.');
        return;
      }
      onSave(n1, n2, reason.trim());
      return;
    }
    onSave(n1, n2);
  }

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <Pressable style={rm.backdrop} onPress={onClose}>
          <Pressable style={[rm.sheet, { paddingBottom: bottomInset + 24 }]} onPress={() => {}}>
            <View style={rm.handle} />
            <Text style={rm.title}>{editing ? 'Correct Match Result' : 'Enter Match Result'}</Text>
            <Text style={rm.sub}>
              {match.roundName}  ·  Match {match.matchNumber + 1}
              {match.court !== undefined ? `  ·  ${courtLabel(match.court)}` : ''}
            </Text>

            {/* Score row */}
            <View style={rm.scoreRow}>
              <View style={rm.playerBlock}>
                <Text style={rm.playerName} numberOfLines={1}>{p1.name}</Text>
                {p1.partnerName && (
                  <Text style={rm.playerPartner} numberOfLines={1}>w/ {p1.partnerName}</Text>
                )}
                <TextInput
                  style={rm.scoreInput}
                  keyboardType="number-pad"
                  maxLength={2}
                  value={s1}
                  onChangeText={setS1}
                  placeholder="0"
                  placeholderTextColor={th.textSecondary}
                  selectTextOnFocus
                  returnKeyType="done"
                />
              </View>

              <View style={rm.vsCol}>
                <Text style={rm.vs}>VS</Text>
              </View>

              <View style={rm.playerBlock}>
                <Text style={rm.playerName} numberOfLines={1}>{p2.name}</Text>
                {p2.partnerName && (
                  <Text style={rm.playerPartner} numberOfLines={1}>w/ {p2.partnerName}</Text>
                )}
                <TextInput
                  style={rm.scoreInput}
                  keyboardType="number-pad"
                  maxLength={2}
                  value={s2}
                  onChangeText={setS2}
                  placeholder="0"
                  placeholderTextColor={th.textSecondary}
                  selectTextOnFocus
                  returnKeyType="done"
                />
              </View>
            </View>

            {/* Validation hint */}
            <View style={rm.hint}>
              <Ionicons name="information-circle-outline" size={13} color={th.textSecondary} />
              <Text style={rm.hintText}>Win to 11, win by 2  ·  e.g. 11–9, 12–10, 15–13</Text>
            </View>

            {editing && (
              <View style={rm.reasonWrap}>
                <Text style={rm.reasonLabel}>Reason for the correction *</Text>
                <TextInput
                  style={rm.reasonInput}
                  value={reason}
                  onChangeText={setReason}
                  placeholder="e.g. Scores entered for the wrong team"
                  placeholderTextColor={th.textSecondary}
                  maxLength={500}
                  multiline
                />
                <Text style={rm.reasonNote}>
                  Everyone sees that this score was edited and what it was. Only directors see the reason.
                </Text>
              </View>
            )}

            <TouchableOpacity style={rm.saveBtn} activeOpacity={0.85} onPress={handleSave}>
              <Text style={rm.saveBtnText}>{editing ? 'Save Correction' : 'Save Result'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={rm.cancelBtn} onPress={onClose} activeOpacity={0.7}>
              <Text style={rm.cancelLabel}>Cancel</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const rmStyles = (th: ThemeRoles) => StyleSheet.create({
  reasonWrap: { marginBottom: 14 },
  reasonLabel: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '800', marginBottom: 6 },
  reasonInput: {
    minHeight: 60, borderWidth: 1, borderColor: th.border, borderRadius: shape.cta,
    paddingHorizontal: 12, paddingVertical: 10, color: th.textPrimary, fontSize: text.body.size, textAlignVertical: 'top',
  },
  reasonNote: { color: th.textSecondary, fontSize: 11, fontWeight: '500', marginTop: 6 },
  backdrop: { flex: 1, backgroundColor: 'rgba(10,18,40,0.50)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: th.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 20,
  },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: th.border, alignSelf: 'center', marginVertical: 12 },
  title: { color: th.textPrimary, fontSize: text.modalTitle.size, fontWeight: '900', marginBottom: 4 },
  sub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginBottom: 20 },

  scoreRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, marginBottom: 16 },
  playerBlock: { flex: 1, gap: 4 },
  playerName: { color: th.textPrimary, fontSize: text.rowValue.size, fontWeight: '800' },
  playerPartner: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  scoreInput: {
    borderWidth: 2, borderColor: th.border, borderRadius: shape.cta,
    paddingHorizontal: 12, paddingVertical: 10,
    fontSize: text.pageTitle.size, fontWeight: '900', color: th.textPrimary,
    textAlign: 'center', backgroundColor: th.background,
  },
  vsCol: { alignItems: 'center', paddingBottom: 10 },
  vs: { color: th.textSecondary, fontSize: text.rowValue.size, fontWeight: '800', letterSpacing: 1 },

  hint: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: th.background, borderRadius: shape.badge,
    paddingHorizontal: 12, paddingVertical: 8, marginBottom: 16,
  },
  hintText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  saveBtn: {
    backgroundColor: th.primary, borderRadius: shape.cta,
    alignItems: 'center', paddingVertical: 15, marginBottom: 10,
  },
  saveBtnText: { color: th.onPrimary, fontSize: text.actionLarge.size, fontWeight: '800' },

  cancelBtn: { alignItems: 'center', paddingVertical: 14, borderWidth: 1, borderColor: th.border, borderRadius: shape.cta },
  cancelLabel: { color: th.textSecondary, fontSize: text.action.size, fontWeight: '800' },
});

// ─── Context menu (Phase 12) ──────────────────────────────────────────────────

function ContextMenu({
  visible, tournamentId, divisionId, onRegenerate, onAddThirdPlace, onClose,
}: {
  visible: boolean;
  tournamentId: string;
  divisionId: string;
  onRegenerate: () => void;
  /** Set only when the bracket has semifinals and no 3rd-place match yet. */
  onAddThirdPlace?: () => void;
  onClose: () => void;
}) {
  const ctx = useThemedStyles(ctxStyles);
  const { roles: th } = useTheme();
  if (!visible) return null;

  // Share/Export Bracket have no implementation behind them -- there is no
  // bracket share helper (createCommunityShareMessage takes a PlayEvent) and no
  // export path. They answered with a "coming soon" alert; in a production
  // build they are simply not offered (item 6.2).
  const items = [
    ...(IS_INTERNAL_BUILD ? [
      { label: 'Share Bracket',      icon: 'share-outline' as const,       onPress: () => { onClose(); comingSoon('Share Bracket'); } },
      { label: 'Export Bracket',     icon: 'download-outline' as const,     onPress: () => { onClose(); comingSoon('Export Bracket'); } },
    ] : []),
    { label: 'View Results',       icon: 'trophy-outline' as const,       onPress: () => { onClose(); router.push(`/tournament/${tournamentId}/results` as never); } },
    ...(onAddThirdPlace ? [
      { label: 'Add 3rd-Place Match', icon: 'medal-outline' as const,     onPress: () => { onClose(); onAddThirdPlace(); } },
    ] : []),
    { label: 'Regenerate Bracket', icon: 'refresh-outline' as const,      onPress: () => { onClose(); onRegenerate(); }, danger: true },
    { label: 'Return to Brackets', icon: 'arrow-back-outline' as const,   onPress: () => { onClose(); router.back(); } },
    { label: 'Command Center',     icon: 'grid-outline' as const,         onPress: () => { onClose(); router.push(`/tournament/${tournamentId}/command-center` as never); } },
  ];

  return (
    <Pressable style={ctx.overlay} onPress={onClose}>
      <View style={ctx.menu}>
        {items.map((item, i) => (
          <TouchableOpacity
            key={item.label}
            style={[ctx.item, i < items.length - 1 && ctx.itemBorder]}
            activeOpacity={0.8}
            onPress={item.onPress}
          >
            <Ionicons name={item.icon} size={16} color={item.danger ? th.danger : th.textPrimary} />
            <Text style={[ctx.label, item.danger && ctx.labelDanger]}>{item.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </Pressable>
  );
}

const ctxStyles = (th: ThemeRoles) => StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 100 },
  menu: {
    position: 'absolute', top: 56, right: 16,
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border, borderRadius: shape.cta,
    shadowColor: th.shadow, shadowOpacity: 0.12, shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 }, elevation: 8,
    minWidth: 210, overflow: 'hidden', zIndex: 101,
  },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 13 },
  itemBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border },
  label: { color: th.textPrimary, fontSize: text.controlLabel.size, fontWeight: '700' },
  labelDanger: { color: th.danger },
});

// ─── Main screen ──────────────────────────────────────────────────────────────

function DivisionBracketScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { id, divisionId } = useLocalSearchParams<{ id: string; divisionId: string }>();
  const { user, loading: authLoading } = useSession();

  useEffect(() => {
    if (!authLoading && !user) router.replace('/sign-in' as never);
  }, [user, authLoading]);

  const [tournament,    setTournament]    = useState<Tournament | null>(null);
  const [bracket,       setBracket]       = useState<DirectorBracket | null>(null);
  const [registrations, setRegistrations] = useState<TournamentRegistration[]>([]);
  const [loading,       setLoading]       = useState(true);
  const [roundFilter,   setRoundFilter]   = useState<string>('All');
  const [courtTarget,   setCourtTarget]   = useState<DirectorBracketMatch | null>(null);
  const [courtsInUse,   setCourtsInUse]   = useState<CourtInUse[]>([]);
  // This division's unfinished matches holding a court (the play chip's count).
  const divisionOnCourt = courtsInUse.filter(c => c.divisionId === divisionId).length;
  const [loadingUse,    setLoadingUse]    = useState(false);
  const [courtsOpen,    setCourtsOpen]    = useState(false);
  const [courtQueue,    setCourtQueue]    = useState<Map<string, number>>(new Map());
  // Pool Play → Bracket: the division's pool stage (20260928170000).
  const [pools,         setPools]         = useState<DivisionPools | null>(null);
  const [stageView,     setStageView]     = useState<'pools' | 'bracket' | null>(null);
  const [buildPlan,     setBuildPlan]     = useState<BracketPlan | null>(null);
  const [division,      setDivision]      = useState<DivisionData | null>(null);
  const [editTarget,    setEditTarget]    = useState<DirectorBracketMatch | null>(null);
  const [matchTarget,   setMatchTarget]   = useState<DirectorBracketMatch | null>(null);
  const [menuOpen,      setMenuOpen]      = useState(false);

  useSupportContext({
    feature: 'tournament_bracket',
    entityType: 'tournament',
    entityId: id,
    entityLabel: tournament?.name,
    // Dense screen -- icon-only per §7/§8 rather than the full labeled button.
    visibility: 'minimized',
  });

  const refresh = useCallback(async () => {
    const [t, bkt, regs, inUse, queue, pl] = await Promise.all([
      fetchTournamentById(id),
      fetchBracket(id, divisionId),
      fetchTournamentRegistrations(id),
      // Tournament-wide: the court board and "Up next" span every division.
      fetchCourtsInUse(id),
      fetchCourtQueue(id),
      fetchDivisionPools(id, divisionId),
    ]);
    fetchDivisionsForTournament(id)
      .then(divs => setDivision(divs.find(d => d.id === divisionId) ?? null))
      .catch(reportSilentFailure('division-bracket:division'));
    setTournament(t);
    setBracket(bkt);
    setPools(pl);
    // First load only: open on pools until the bracket exists.
    setStageView(prev => prev ?? (pl && !bkt ? 'pools' : 'bracket'));
    setRegistrations(regs);
    setCourtsInUse(inUse);
    setCourtQueue(queue);
    setLoading(false);
  }, [id, divisionId]);

  // Live: a score saved anywhere frees a court and the database hands it to
  // the next match (20260928150000). bracket_matches is in the realtime
  // publication, so re-read on any change to this tournament's matches,
  // debounced because one score save is several row writes.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase
      .channel(`bracket-courts:${id}:${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bracket_matches', filter: `tournament_id=eq.${id}` },
        () => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => { void refresh(); }, 400);
        },
      )
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [id, refresh]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    refresh().then(() => { if (!active) return; }).catch(() => setLoading(false));
    return () => { active = false; };
  }, [refresh]));

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: th.background }}>
        <ActivityIndicator color={th.accent} size="large" />
      </View>
    );
  }

  if (!bracket && !pools) {
    return (
      <View style={s.root}>
        <StatusBar style={statusBarStyle} />
        {/* Safe-area inset on the HEADER, not the root, so the white header
          colour runs to the top of the screen. Pattern from wallet.tsx. */}
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
          <TouchableOpacity style={s.backBtn} onPress={() => router.back()} activeOpacity={0.7}>
            <Ionicons name="chevron-back" size={24} color={th.textPrimary} />
          </TouchableOpacity>
          <Text style={s.title}>No Bracket</Text>
        </View>
        <View style={s.noBracket}>
          <Ionicons name="git-branch-outline" size={52} color={th.textSecondary} />
          <Text style={s.noBracketTitle}>Bracket not generated</Text>
          <Text style={s.noBracketSub}>Go back to Brackets and generate a bracket for this division.</Text>
          <TouchableOpacity style={s.noBracketBtn} activeOpacity={0.8} onPress={() => router.back()}>
            <Text style={s.noBracketBtnText}>Back to Brackets</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const bracketRounds = bracket?.rounds ?? [];
  const roundTabs    = ['All', ...bracketRounds.map(r => r.roundName)];
  const visibleRounds =
    roundFilter === 'All'
      ? bracketRounds
      : bracketRounds.filter(r => r.roundName === roundFilter);
  const view = pools && (!bracket || stageView === 'pools') ? 'pools' : 'bracket';

  // Phase 10: bracket summary counts. Excludes only a round-0 double bye (an
  // empty slot from seeding, e.g. more bracket slots than entrants — it will
  // never be played). A later round with both slots still undetermined DOES
  // count: it is a real match awaiting its feeders, same rule as MatchCard's
  // isDoubleBye and the round-render filter above, so REMAINING matches what
  // is actually visible under "All" and under that round's own tab.
  const allMatches  = bracketRounds.flatMap(r => r.matches).filter(
    m => !(m.participant1 === null && m.participant2 === null && m.roundIndex === 0),
  );
  const totalMatches    = allMatches.length;
  const playedMatches   = allMatches.filter(m => m.status === 'completed').length;
  const remainingMatches = totalMatches - playedMatches;

  const tournamentId = tournament?.id ?? id;

  // Live court usage is re-read every time the picker opens, so another
  // division's director (or a score just saved) is reflected.
  function openCourtPicker(m: DirectorBracketMatch) {
    setCourtTarget(m);
    setLoadingUse(true);
    fetchCourtsInUse(tournamentId)
      .then(setCourtsInUse)
      .finally(() => setLoadingUse(false));
  }

  function applyCourt(court: string | null) {
    if (!courtTarget) return;
    // Hand-assigning in a division that isn't live is allowed, but it is how a
    // "not started" division ends up holding courts. Offer to start it, which
    // is almost always what the director means.
    if (court && division && division.playStatus !== 'live') {
      const verb = division.playStatus === 'paused' ? 'Resume' : 'Start';
      Alert.alert(
        `${verb} ${division.name}?`,
        `${division.name} isn't live, so it won't get courts on its own. ${verb} it now so its next matches keep getting courts?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Assign only', onPress: () => doAssign(court, false) },
          { text: `Assign & ${verb}`, onPress: () => doAssign(court, true) },
        ],
      );
      return;
    }
    doAssign(court, false);
  }

  function doAssign(court: string | null, startDivision: boolean) {
    if (!courtTarget) return;
    requireAuth(user?.id, async () => {
      // Assign first: going live fills free courts at once, and could hand the
      // chosen court to a different match if it went first.
      const result = await assignCourt(courtTarget.id, court);
      if (!result.ok) {
        Alert.alert('Court not assigned', result.error);
        // Someone else may have just taken it: show the current picture.
        setCourtsInUse(await fetchCourtsInUse(tournamentId));
        return;
      }
      if (startDivision && division) {
        const started = await setDivisionPlayStatus(division.id, 'live');
        if (started.ok) setDivision(prev => (prev ? { ...prev, playStatus: 'live' } : prev));
        else Alert.alert('Court assigned', `The division wasn't started: ${started.error}`);
      }
      await refresh();
      setCourtTarget(null);
    });
  }

  function handleSaveScore(score1: number, score2: number) {
    if (!matchTarget) return;
    requireAuth(user?.id, () => saveMatchScore(matchTarget!.id, score1, score2).then(async error => {
      if (error) {
        Alert.alert('Invalid Score', error);
        return;
      }
      setMatchTarget(null);
      await refresh();
      if (bracket?.status === 'completed') {
        Alert.alert(
          'Division Complete!',
          `Champion: ${teamLabel(bracket.championName, bracket.championPartnerName) ?? 'TBD'}\nRunner-Up: ${teamLabel(bracket.runnerUpName, bracket.runnerUpPartnerName) ?? 'TBD'}`,
          [
            { text: 'View Results', onPress: () => router.push(`/tournament/${tournamentId}/results` as never) },
            { text: 'OK' },
          ],
        );
      }
    }));
  }

  // Score correction (20260928190000): preview what it clears, confirm, apply.
  function handleCorrectScore(score1: number, score2: number, reason?: string) {
    const target = editTarget;
    if (!target || !reason) return;
    requireAuth(user?.id, async () => {
      const preview = await previewScoreCorrection(target.id, score1, score2);
      const lines: string[] = [];
      if (preview?.winnerChanged) {
        lines.push('This changes the winner.');
        if (preview.clearedCount > 0) {
          lines.push(`${preview.clearedCount} later ${preview.clearedCount === 1 ? 'result' : 'results'} in this bracket will be cleared and replayed.`);
        } else {
          lines.push('The new winner moves into the next match.');
        }
      }
      if (pools && bracket && !!pools.pools.find(pl => pl.matches.some(m => m.id === target.id))) {
        lines.push('This is a pool match and the bracket is already built. It won\u2019t be rebuilt automatically. Use "Rebuild bracket from pools" if qualifiers change.');
      }
      const apply = async () => {
        const result = await correctMatchScore(target.id, score1, score2, reason);
        if (!result.ok) {
          Alert.alert('Score not corrected', result.error);
          return;
        }
        setEditTarget(null);
        await refresh();
      };
      if (lines.length === 0) {
        await apply();
      } else {
        Alert.alert('Confirm correction', lines.join('\n\n'), [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Save correction', style: 'destructive', onPress: () => { void apply(); } },
        ]);
      }
    });
  }

  // The "i": everyone sees when and what it was; the director also sees who and why.
  async function showScoreEdit(m: DirectorBracketMatch) {
    if (!m.scoreEdit) return;
    const detail = await fetchLatestScoreEdit(m.id);
    const when = new Date(m.scoreEdit.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    const was = m.scoreEdit.prevScore1 != null && m.scoreEdit.prevScore2 != null
      ? `Was ${m.scoreEdit.prevScore1}\u2013${m.scoreEdit.prevScore2}. Now ${m.score1}\u2013${m.score2}.`
      : '';
    const extra = detail
      ? `\n\nBy ${detail.editorName ?? 'the director'}\nReason: ${detail.reason}`
      : '';
    Alert.alert('Score edited', `Edited ${when}. ${was}${extra}`);
  }

  // Pool Play → Bracket, step 2: seed pool qualifiers into the bracket.
  function openBuildFromPools() {
    if (!pools) return;
    const divRegs = registrations.filter(r => r.divisionId === divisionId);
    setBuildPlan(planBracketFromPools(pools, divRegs));
  }

  function confirmBuildFromPools(): Promise<void> {
    return new Promise(resolve => requireAuth(user?.id, async () => {
      if (!buildPlan) { resolve(); return; }
      const result = await buildBracketFromPools({
        tournamentId,
        divisionId,
        divisionName: division?.name || bracket?.divisionName || pools?.divisionName || '',
        plan: buildPlan,
        registrations: registrations.filter(r => r.divisionId === divisionId),
      });
      if (!result.ok) {
        Alert.alert('Bracket not built', result.error);
      } else {
        setBuildPlan(null);
        await refresh();
        setStageView('bracket');
      }
      resolve();
    }));
  }

  // Brackets built before 3rd-place matches existed can get one without a
  // rebuild (add_third_place_match keeps every score).
  const canAddThirdPlace = !!bracket
    && bracket.rounds.some(r => r.roundName === 'Semifinals' && r.matches.length === 2)
    && !bracket.rounds.some(r => r.roundName === '3rd Place');

  function handleAddThirdPlace() {
    Alert.alert(
      'Add a 3rd-place match?',
      'The two semifinal losers play for 3rd. Semifinals already played send their loser straight away. No scores change.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Add match',
          onPress: () => requireAuth(user?.id, async () => {
            const result = await addThirdPlaceMatch(tournamentId, divisionId);
            if (!result.ok) { Alert.alert('Not added', result.error); return; }
            await refresh();
          }),
        },
      ],
    );
  }

  function handleRegenerate() {
    if (pools) {
      openBuildFromPools();
      return;
    }
    requireAuth(user?.id, () => Alert.alert(
      'Regenerate Bracket',
      'This will delete the current bracket and all match results. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Regenerate',
          style: 'destructive',
          onPress: () => confirmBracketFormat(tournament?.tournamentFormat, () => {
            const divRegs = registrations.filter(r => r.divisionId === divisionId);
            createBracket(tournamentId, divisionId, bracket?.divisionName ?? '', divRegs)
              .then(() => refresh());
          }),
        },
      ],
    ));
  }

  return (
    <View style={s.root}>
      <StatusBar style={statusBarStyle} />

      {/* ── Header ── */}
      {/* Safe-area inset on the HEADER, not the root, so the white header
          colour runs to the top of the screen. Pattern from wallet.tsx. */}
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity style={s.backBtn} onPress={() => router.back()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={24} color={th.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1, minWidth: 0 }}>
          {/* division?.name first: fetchBracket is called without a name here, so
              bracket.divisionName is '' and the title rendered blank. */}
          <Text style={s.title} numberOfLines={1}>{division?.name || bracket?.divisionName || pools?.divisionName}</Text>
          <Text style={s.sub}>{view === 'pools' ? 'Pool Play' : 'Bracket Management'}</Text>
        </View>
        <View style={s.headerRight}>
          {IS_INTERNAL_BUILD && (
            <TouchableOpacity style={s.iconBtn} activeOpacity={0.7} onPress={() => comingSoon('Share')}>
              <Ionicons name="share-outline" size={20} color={th.textPrimary} />
            </TouchableOpacity>
          )}
          <TouchableOpacity style={s.iconBtn} activeOpacity={0.7} onPress={() => setMenuOpen(v => !v)}>
            <Ionicons name="ellipsis-vertical" size={20} color={th.textPrimary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* ── Division play status: only live divisions get courts ── */}
      {division && (
        <View style={s.playBar}>
          <DivisionPlayChip
            state={playState(division.playStatus, bracket?.status === 'completed')}
            onCourt={divisionOnCourt}
          />
          <Text style={s.playHint} numberOfLines={2}>
            {bracket?.status === 'completed'
              ? 'Final scored.'
              : division.playStatus === 'live'
              ? 'Getting courts automatically.'
              : divisionOnCourt > 0
                ? `${divisionOnCourt} on court, but no new courts until you ${division.playStatus === 'paused' ? 'resume' : 'start'} it.`
                : division.playStatus === 'paused'
                  ? 'Paused: matches on court finish, no new courts.'
                  : 'Not started: no courts until you start it.'}
          </Text>
          <DivisionPlayControl
            divisionId={division.id}
            state={playState(division.playStatus, bracket?.status === 'completed')}
            onChanged={status => { setDivision(prev => (prev ? { ...prev, playStatus: status } : prev)); void refresh(); }}
            compact
          />
        </View>
      )}

      {/* ── Stage toggle: pools, then the bracket built from them ── */}
      {pools && (
        <View style={s.stageRow}>
          {(['pools', 'bracket'] as const).map(v => {
            const active = view === v;
            const disabled = v === 'bracket' && !bracket;
            return (
              <TouchableOpacity
                key={v}
                style={[s.stageBtn, active && s.stageBtnActive, disabled && { opacity: 0.45 }]}
                onPress={() => setStageView(v)}
                disabled={disabled}
                activeOpacity={0.8}
              >
                <Text style={[s.stageText, active && s.stageTextActive]}>
                  {v === 'pools'
                    ? `Pools · ${pools.completedMatches}/${pools.totalMatches}`
                    : bracket ? 'Bracket' : 'Bracket (after pools)'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {view === 'bracket' && bracket && (
        <>
      {/* ── Champion banner (Phase 5) ── */}
      {bracket.status === 'completed' && bracket.championName && (
        <View style={s.championBanner}>
          <Ionicons name="trophy" size={18} color={th.accent} />
          <View style={{ flex: 1 }}>
            <Text style={s.championLabel}>Champion</Text>
            <Text style={s.championName}>{teamLabel(bracket.championName, bracket.championPartnerName)}</Text>
          </View>
          <TouchableOpacity
            style={s.resultsLink}
            activeOpacity={0.8}
            onPress={() => router.push(`/tournament/${tournamentId}/results` as never)}
          >
            <Text style={s.resultsLinkText}>Results</Text>
            <Ionicons name="chevron-forward" size={13} color={th.accent} />
          </TouchableOpacity>
        </View>
      )}

      {/* ── Division summary strip (Phase 10) ── */}
      <View style={s.summaryStrip}>
        <View style={s.summaryItem}>
          <Text style={s.summaryNum}>{bracket.participants.length}</Text>
          <Text style={s.summaryLabel}>{bracket.participants.some(p => p.partnerName) ? 'TEAMS' : 'PLAYERS'}</Text>
        </View>
        <View style={s.summaryDiv} />
        <View style={s.summaryItem}>
          <Text style={s.summaryNum}>{bracket.bracketSize}</Text>
          <Text style={s.summaryLabel}>BRACKET</Text>
        </View>
        <View style={s.summaryDiv} />
        <View style={s.summaryItem}>
          <Text style={[s.summaryNum, { color: th.success }]}>{playedMatches}</Text>
          <Text style={s.summaryLabel}>PLAYED</Text>
        </View>
        <View style={s.summaryDiv} />
        <View style={s.summaryItem}>
          <Text style={[s.summaryNum, { color: remainingMatches > 0 ? th.accent : th.success }]}>
            {remainingMatches}
          </Text>
          <Text style={s.summaryLabel}>REMAINING</Text>
        </View>
        <View style={s.summaryDiv} />
        <StatusChip
          label={bracketStatusLabel(bracket.status)}
          variant={bracketStatusVariant(bracket.status)}
        />
      </View>

        </>
      )}

      {/* ── Court board: every court in the tournament, live ── */}
      {(tournament?.courts?.length ?? 0) > 0 && (
        <View style={s.boardWrap}>
          <View style={s.boardHeader}>
            <Text style={s.boardTitle}>COURTS</Text>
            <Text style={s.boardAuto}>
              {tournament?.autoAssignCourts === false ? 'Auto-assign off' : 'Auto-assign on'}
            </Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.boardRow}>
            {(tournament?.courts ?? []).map(c => {
              const on = courtsInUse.find(u => u.court === c);
              return (
                <View key={c} style={[s.boardChip, on && s.boardChipBusy]}>
                  <Text style={[s.boardCourt, on && s.boardCourtBusy]} numberOfLines={1}>{courtLabel(c)}</Text>
                  <Text style={[s.boardMatch, on && s.boardMatchBusy]} numberOfLines={1}>
                    {on ? `${on.divisionName} ${on.roundName} M${on.matchNumber + 1}` : 'Free'}
                  </Text>
                </View>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* ── Pools view ── */}
      {view === 'pools' && pools && (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        >
          {pools.completedMatches === pools.totalMatches ? (
            <View style={s.poolsDone}>
              <Ionicons name="checkmark-circle" size={18} color={th.success} />
              <View style={{ flex: 1, gap: 10 }}>
                <Text style={s.poolsDoneText}>
                  {bracket
                    ? 'Pools are complete and the bracket is built from them.'
                    : `All pool matches are scored. The top ${pools.advancePerPool} of each pool go on to the bracket.`}
                </Text>
                <TouchableOpacity style={s.buildBtn} onPress={openBuildFromPools} activeOpacity={0.85}>
                  <Ionicons name="git-branch-outline" size={15} color={th.onPrimary} />
                  <Text style={s.buildBtnText}>{bracket ? 'Rebuild bracket from pools' : 'Build bracket'}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={s.poolsPending}>
              <Text style={s.poolsPendingText}>
                {pools.totalMatches - pools.completedMatches} pool{' '}
                {pools.totalMatches - pools.completedMatches === 1 ? 'match' : 'matches'} left. Build bracket unlocks
                when every pool match is scored.
              </Text>
            </View>
          )}
          {pools.pools.map(pool => {
            // One line per team: "A. Waters / A. Bright" (owner, 2026-10-01).
            const short = makeTeamShortener(pool.standings.map(st => st.people));
            return (
            <View key={pool.label} style={s.poolBlock}>
              <Text style={s.poolTitle}>POOL {pool.label}</Text>
              <View style={s.standings}>
                <View style={[s.standRow, s.standHead]}>
                  <Text style={[s.standRank, s.standHeadText]}>#</Text>
                  <Text style={[s.standName, s.standHeadText]}>TEAM</Text>
                  <Text style={[s.standNum, s.standHeadText]}>W-L</Text>
                  <Text style={[s.standNum, s.standHeadText]}>+/-</Text>
                </View>
                {pool.standings.map(st => {
                  const advances = st.rank <= pools.advancePerPool;
                  return (
                    <View key={st.teamKey} style={[s.standRow, advances && s.standAdvance]}>
                      <Text style={[s.standRank, advances && s.standAdvanceText]}>{st.rank}</Text>
                      <Text
                        style={[s.standName, advances && s.standAdvanceText]}
                        numberOfLines={1}
                        accessibilityLabel={st.people.length ? teamFull(st.people) : st.name}
                      >
                        {st.people.length ? short(st.people) : st.name}
                      </Text>
                      <Text style={s.standNum}>{st.wins}-{st.losses}</Text>
                      <Text style={s.standNum}>{st.diff > 0 ? `+${st.diff}` : st.diff}</Text>
                    </View>
                  );
                })}
                <Text style={s.standFoot}>
                  Top {pools.advancePerPool} advance · ties: head-to-head, then point difference, then points scored
                </Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.poolMatches}>
                {pool.matches.map(match => (
                  <MatchCard
                    key={match.id}
                    match={match}
                    queuePos={courtQueue.get(match.id)}
                    onAssignCourt={openCourtPicker}
                    onEnterScore={setMatchTarget}
                    onEditScore={setEditTarget}
                    onShowEdit={m => { void showScoreEdit(m); }}
                  />
                ))}
              </ScrollView>
            </View>
            );
          })}
        </ScrollView>
      )}

      {view === 'bracket' && bracket && (
        <>
      {/* ── Round filter tabs ── */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={s.tabScroll}
        contentContainerStyle={s.tabRow}
      >
        {roundTabs.map(tab => {
          const active = roundFilter === tab;
          return (
            <TouchableOpacity
              key={tab}
              style={[s.tab, active && s.tabActive]}
              activeOpacity={0.7}
              onPress={() => setRoundFilter(tab)}
            >
              <Text style={[s.tabLabel, active && s.tabLabelActive]} numberOfLines={1}>{tab}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* ── Bracket view ── */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.bracketScroll}
        >
          {visibleRounds.map(round => (
            <View key={round.id} style={s.roundCol}>
              <Text style={s.roundHeader}>{round.roundName}</Text>
              {round.matches.map(match => {
                // Same rule as MatchCard's isDoubleBye: only round 0 can be a
                // permanent bye. Skipping this here as well as in MatchCard
                // (not just there) matters for the round-header count above
                // it staying visible with the round's OTHER real matches even
                // when a genuine round-0 double-bye sits among them.
                if (match.participant1 === null && match.participant2 === null && match.roundIndex === 0) return null;
                return (
                  <MatchCard
                    key={match.id}
                    match={match}
                    queuePos={courtQueue.get(match.id)}
                    onAssignCourt={openCourtPicker}
                    onEnterScore={setMatchTarget}
                    onEditScore={setEditTarget}
                    onShowEdit={m => { void showScoreEdit(m); }}
                  />
                );
              })}
            </View>
          ))}
        </ScrollView>
      </ScrollView>

        </>
      )}

      {/* ── Build bracket from pools ── */}
      {buildPlan && (
        <BuildBracketSheet
          visible
          onClose={() => setBuildPlan(null)}
          plan={buildPlan}
          rebuilding={!!bracket}
          onConfirm={confirmBuildFromPools}
        />
      )}

      {/* ── Context menu ── */}
      <ContextMenu
        visible={menuOpen}
        tournamentId={tournamentId}
        divisionId={divisionId}
        onRegenerate={handleRegenerate}
        onAddThirdPlace={canAddThirdPlace ? handleAddThirdPlace : undefined}
        onClose={() => setMenuOpen(false)}
      />

      {/* ── Court modal ── */}
      {courtTarget && !courtsOpen && (
        <CourtModal
          match={courtTarget}
          courts={tournament?.courts ?? []}
          inUse={courtsInUse}
          loadingUse={loadingUse}
          onSelect={c => applyCourt(c)}
          onClear={() => applyCourt(null)}
          onManage={() => setCourtsOpen(true)}
          onClose={() => setCourtTarget(null)}
          divisionLive={division?.playStatus === 'live'}
        />
      )}

      {/* ── Courts (set / change the tournament's list, day-of too) ── */}
      <CourtsSheet
        visible={courtsOpen}
        onClose={() => setCourtsOpen(false)}
        tournamentId={tournamentId}
        courts={tournament?.courts ?? []}
        onSaved={courts => setTournament(prev => (prev ? { ...prev, courts } : prev))}
        autoAssign={tournament?.autoAssignCourts ?? true}
        onAutoAssignChanged={autoAssignCourts => setTournament(prev => (prev ? { ...prev, autoAssignCourts } : prev))}
      />

      {/* ── Match result modal ── */}
      {matchTarget && (
        <MatchResultModal
          match={matchTarget}
          bottomInset={insets.bottom}
          onSave={handleSaveScore}
          onClose={() => setMatchTarget(null)}
        />
      )}

      {/* ── Score correction ── */}
      {editTarget && (
        <MatchResultModal
          match={editTarget}
          bottomInset={insets.bottom}
          editing
          onSave={handleCorrectScore}
          onClose={() => setEditTarget(null)}
        />
      )}
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  playBar: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 12, paddingVertical: 8,
    backgroundColor: th.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  playHint: { flex: 1, color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  stageRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 4 },
  stageBtn: {
    flex: 1, alignItems: 'center', paddingVertical: 9,
    borderRadius: shape.pill, borderWidth: 1, borderColor: th.border, backgroundColor: th.surface,
  },
  stageBtnActive: { backgroundColor: th.primary, borderColor: th.textPrimary },
  stageText: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '800' },
  stageTextActive: { color: th.onPrimary },
  poolsDone: {
    flexDirection: 'row', gap: 8, alignItems: 'flex-start', margin: 12, marginBottom: 0,
    padding: 12, borderRadius: shape.card, borderWidth: 1, borderColor: th.success, backgroundColor: th.surface,
  },
  poolsDoneText: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '600', lineHeight: 18 },
  buildBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, alignSelf: 'flex-start',
    backgroundColor: th.primary, borderRadius: shape.cta, paddingHorizontal: 14, paddingVertical: 9,
  },
  buildBtnText: { color: th.onPrimary, fontSize: text.action.size, fontWeight: '800' },
  poolsPending: {
    margin: 12, marginBottom: 0, padding: 10, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.border, backgroundColor: th.surface,
  },
  poolsPendingText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '600', lineHeight: 18 },
  poolBlock: { paddingTop: 14 },
  poolTitle: {
    color: th.textPrimary, fontSize: text.cardLabel.size, fontWeight: '800',
    letterSpacing: text.cardLabel.letterSpacing, paddingHorizontal: 12, marginBottom: 6,
  },
  standings: {
    marginHorizontal: 12, borderWidth: 1, borderColor: th.border, borderRadius: shape.card,
    backgroundColor: th.surface, overflow: 'hidden',
  },
  standRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  standHead: { backgroundColor: th.background, paddingVertical: 6 },
  standHeadText: { color: th.textSecondary, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  standAdvance: { backgroundColor: th.accentBg },
  standAdvanceText: { color: th.textPrimary, fontWeight: '800' },
  standRank: { width: 18, color: th.textSecondary, fontSize: text.caption.size, fontWeight: '700' },
  standName: { flex: 1, color: th.textPrimary, fontSize: text.caption.size, fontWeight: '600' },
  standNum: { width: 40, textAlign: 'right', color: th.textPrimary, fontSize: text.caption.size, fontWeight: '700' },
  standFoot: { color: th.textSecondary, fontSize: 10, fontWeight: '500', paddingHorizontal: 12, paddingVertical: 7 },
  poolMatches: { gap: 10, paddingHorizontal: 12, paddingTop: 10 },
  boardWrap: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 6 },
  boardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  boardTitle: { color: th.textPrimary, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },
  boardAuto: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '600' },
  boardRow: { gap: 6 },
  boardChip: {
    minWidth: 92, maxWidth: 160, paddingHorizontal: 10, paddingVertical: 7,
    borderRadius: shape.cta, borderWidth: 1, borderColor: th.border, backgroundColor: th.surface,
  },
  boardChipBusy: { backgroundColor: th.accent, borderColor: th.accent },
  boardCourt: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '800' },
  boardCourtBusy: { color: th.onGold },
  boardMatch: { color: th.success, fontSize: 11, fontWeight: '700', marginTop: 1 },
  boardMatchBusy: { color: th.onGold, fontWeight: '600' },
  root: { flex: 1, backgroundColor: th.background },

  header: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 16, paddingVertical: 12, backgroundColor: th.surface,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  title: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  sub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 1 },
  headerRight: { flexDirection: 'row', gap: 4 },
  iconBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },

  championBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: th.accentBg, borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: th.accentBorder, paddingHorizontal: 16, paddingVertical: 12,
  },
  championLabel: { color: th.accent, fontSize: text.microLabel.size, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  championName: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  resultsLink: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  resultsLinkText: { color: th.accent, fontSize: text.link.size, fontWeight: '700' },

  summaryStrip: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 12, gap: 10,
    backgroundColor: th.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  summaryItem: { alignItems: 'center', gap: 2 },
  summaryDiv: { width: StyleSheet.hairlineWidth, height: 28, backgroundColor: th.border },
  summaryNum: { color: th.textPrimary, fontSize: text.statValueSm.size, fontWeight: '900' },
  summaryLabel: { color: th.textSecondary, fontSize: 9, fontWeight: '700', letterSpacing: 0.4 },

  // No maxHeight (removed — it clipped text at larger accessibility text
  // sizes; see the git history for that bug). Removing it alone caused a
  // DIFFERENT regression: a ScrollView with no explicit height, as a child of
  // a flex column, doesn't reliably shrink-wrap to its single line of
  // content — Yoga's default alignItems is 'stretch', so each pill filled
  // whatever ambient height the row resolved to, ballooning into a tall
  // capsule (same borderRadius: 20, just applied to a much bigger box).
  // flexGrow/flexShrink: 0 stop the ScrollView claiming flexible VERTICAL
  // space from its parent column (that is the height fix). Deliberately no
  // alignSelf here — the row still needs to span the full screen WIDTH so a
  // touch anywhere across it can start the horizontal drag, even where the
  // pills themselves don't fill it. alignItems: 'center' below stops each
  // pill stretching to fill whatever height the row resolves to. Together
  // they make the row hug its own content height, whatever that is at the
  // current text size — no fixed number anywhere, so there is nothing left
  // to clip OR overinflate.
  tabScroll: { backgroundColor: th.surface, flexGrow: 0, flexShrink: 0 },
  tabRow: {
    paddingHorizontal: 16, paddingVertical: 8, gap: 8, flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  tab: { paddingHorizontal: 14, paddingVertical: 5, borderRadius: shape.pill, borderWidth: 1, borderColor: th.border, backgroundColor: th.surface, flexShrink: 0 },
  tabActive: { backgroundColor: th.primary, borderColor: th.textPrimary },
  // Second, separate bug: th.textSecondary (#8A9DC0) on white is a 2.84:1 contrast
  // ratio — under WCAG's 4.5:1 floor for normal text. roundHeader uses
  // th.textPrimary/th.textPrimary (#0A1228, ~19:1) for exactly this reason and reads cleanly
  // in every screenshot; the inactive pill label just had the wrong token.
  tabLabel: { color: th.textPrimary, fontSize: text.controlLabel.size, fontWeight: '700' },
  tabLabelActive: { color: th.onPrimary },

  bracketScroll: { paddingHorizontal: 16, paddingTop: 16, flexDirection: 'row', gap: 16 },
  roundCol: { gap: 0 },
  roundHeader: {
    color: th.textPrimary, fontSize: text.sectionLabel.size, fontWeight: '800', letterSpacing: text.sectionLabel.letterSpacing,
    textTransform: 'uppercase', marginBottom: 10, paddingHorizontal: 2,
  },

  noBracket: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32 },
  noBracketTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  noBracketSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center' },
  noBracketBtn: { backgroundColor: th.primary, borderRadius: shape.cta, paddingHorizontal: 24, paddingVertical: 13, marginTop: 8 },
  noBracketBtnText: { color: th.onPrimary, fontSize: text.actionLarge.size, fontWeight: '800' },
});

// Director-only route. The screen body above is mounted only after
// DirectorOnly confirms the signed-in user directs this tournament, so its
// effects and fetches never run for anyone else.
export default function DivisionBracketScreenRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <DirectorOnly tournamentId={id}>
      <DivisionBracketScreen />
    </DirectorOnly>
  );
}
