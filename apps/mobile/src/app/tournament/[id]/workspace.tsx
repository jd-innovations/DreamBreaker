import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  Modal, Pressable, Alert, ActivityIndicator, TextInput,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { StatusChip } from '@/components';
import { useSession } from '@/hooks/useSession';
import { requireAuth } from '@/lib/authGuard';
import {
  statusLabel,
  statusVariant,
  partnerPaymentLabel,
  partnerPaymentVariant,
  type DirectorRegistration,
  type TournamentMetrics,
  type DivisionMetrics,
} from '@/lib/directorRegistrationAdapter';
import type { RegistrationStatus } from '@/lib/registrationStore';
import { getOrCreateConversation } from '@/lib/conversationService';
import { fetchTournamentById } from '@/lib/supabase/tournaments';
import { fetchDivisionsForTournament } from '@/lib/supabase/divisions';
import {
  fetchTournamentRegistrations,
  checkInPlayer,
  undoCheckIn,
  markNoShow,
  moveToWaitlist,
  restoreFromWaitlist,
  cancelRegistration,
  restoreNoShow,
  restoreCancelled,
} from '@/lib/supabase/registrations';
import type { TournamentRegistration } from '@/lib/registrationStore';
import type { Tournament } from '@/lib/tournamentTypes';
import type { DivisionData } from '@/data/divisions';
import { DirectorOnly } from '@/components/DirectorOnly';
import { fetchBracketDivisions } from '@/lib/supabase/brackets';
import { reportSilentFailure } from '@/lib/observability/reportError';

function toDirector(r: TournamentRegistration): DirectorRegistration {
  return {
    id:                  r.id,
    playerName:          r.playerName,
    playerUserId:        r.playerId ?? null,
    partnerStatus:       r.partnerStatus,
    partnerId:           r.partnerId,
    partnerName:         r.partnerName,
    partnerDupr:         r.partnerDupr,
    teamStatus:          r.teamStatus,
    teamPartnerPaymentState: r.teamPartnerPaymentState,
    divisionId:          r.divisionId,
    divisionName:        r.divisionName,
    divisionLevel:       r.divisionLevel,
    registrationDate:    r.registrationDate,
    status:              r.status,
    amountPaid:          r.amountPaid,
    balanceDue:          r.balanceDue,
    onsiteTender:        r.onsiteTender,
    onsiteAmountCents:   r.onsiteAmountCents,
    canUndoCheckIn:      r.status === 'checked_in',
    canRestoreNoShow:    r.status === 'no_show',
    canRestoreCancelled: r.status === 'cancelled',
  };
}

// "Cash $50" / "Other $50" / "Comped" for a fee settled at the desk.
function onsiteLabel(r: DirectorRegistration): string | null {
  if (!r.onsiteTender) return null;
  if (r.onsiteTender === 'comp') return 'Comped';
  const how = r.onsiteTender === 'cash' ? 'Cash' : 'Other';
  return `${how} ${fmt(r.onsiteAmountCents ?? 0)} on site`;
}

// Player search: case-insensitive substring on the player's name and, for
// doubles, the partner's — so a player registered as someone's partner is
// found too. Client-side over the already-loaded list (no paging here).
function matchesSearch(r: DirectorRegistration, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return r.playerName.toLowerCase().includes(q)
    || (r.partnerName ?? '').toLowerCase().includes(q);
}

function calcMetrics(all: TournamentRegistration[]): TournamentMetrics {
  const active = all.filter(r => r.status !== 'cancelled');
  return {
    total:            active.length,
    registered:       active.filter(r => r.status === 'registered').length,
    checkedIn:        active.filter(r => r.status === 'checked_in').length,
    waitlisted:       active.filter(r => r.status === 'waitlisted').length,
    noShow:           active.filter(r => r.status === 'no_show').length,
    cancelled:        all.filter(r => r.status === 'cancelled').length,
    revenueCents:     active.reduce((s, r) => s + r.amountPaid, 0),
    outstandingCents: active.filter(r => r.status !== 'no_show').reduce((s, r) => s + r.balanceDue, 0),
    onsiteCents:      active.reduce((s, r) => s + (r.onsiteAmountCents ?? 0), 0),
  };
}

function calcDivMetrics(all: TournamentRegistration[], divisions: DivisionData[]): DivisionMetrics[] {
  return divisions.map(d => {
    const divRegs         = all.filter(r => r.divisionId === d.id && r.status !== 'cancelled');
    const registeredCount = divRegs.filter(r => r.status === 'registered' || r.status === 'checked_in').length;
    const checkedInCount  = divRegs.filter(r => r.status === 'checked_in').length;
    const waitlistedCount = divRegs.filter(r => r.status === 'waitlisted').length;
    const noShowCount     = divRegs.filter(r => r.status === 'no_show').length;
    return {
      divisionId:         d.id,
      divisionName:       d.name,
      level:              d.level,
      capacity:           d.capacity,
      registeredCount,
      checkedInCount,
      waitlistedCount,
      noShowCount,
      openSpots:          Math.max(0, d.capacity - registeredCount),
      revenueCollected:   divRegs.reduce((s, r) => s + r.amountPaid, 0),
      outstandingBalance: divRegs.filter(r => r.status !== 'no_show').reduce((s, r) => s + r.balanceDue, 0),
    };
  });
}


function fmt(cents: number) { return `$${Math.round(cents / 100)}`; }

function initials(name: string): string {
  return name.split(' ').map(w => w[0] ?? '').join('').slice(0, 2).toUpperCase();
}

function relativeDate(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const hours = Math.floor(diff / 3600000);
  if (hours < 1) return 'Just now';
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'Yesterday' : `${days}d ago`;
}

// ─── Tab type ─────────────────────────────────────────────────────────────────

type FilterTab = 'all' | RegistrationStatus | 'divisions';

const TABS: { key: FilterTab; label: string }[] = [
  { key: 'all',         label: 'All'        },
  { key: 'registered',  label: 'Registered' },
  { key: 'checked_in',  label: 'Checked In' },
  { key: 'waitlisted',  label: 'Waitlisted' },
  { key: 'no_show',     label: 'No Show'    },
  { key: 'cancelled',   label: 'Cancelled'  },
  { key: 'divisions',   label: 'Divisions'  },
];

// ─── Metric tile ──────────────────────────────────────────────────────────────

function MetricTile({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  const mt = useThemedStyles(mtStyles);
  return (
    <View style={[mt.tile, accent && mt.tileAccent]}>
      <Text style={[mt.value, accent && mt.valueAccent]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={mt.label}>{label}</Text>
    </View>
  );
}

const mtStyles = (th: ThemeRoles) => StyleSheet.create({
  tile: {
    flex: 1, alignItems: 'center', gap: 3,
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, paddingVertical: 12, paddingHorizontal: 4,
  },
  tileAccent: { backgroundColor: th.accentSurface, borderColor: th.accentBorder },
  value: { color: th.textPrimary, fontSize: text.statValueSm.size, fontWeight: '900' },
  valueAccent: { color: th.accent },
  label: { color: th.textSecondary, fontSize: 9, fontWeight: '700', letterSpacing: 0.5, textAlign: 'center' },
});

// ─── Registration row ─────────────────────────────────────────────────────────

function RegRow({ reg, onPress }: { reg: DirectorRegistration; onPress: () => void }) {
  const rr = useThemedStyles(rrStyles);
  const { roles: th } = useTheme();
  return (
    <TouchableOpacity style={rr.row} activeOpacity={0.75} onPress={onPress}>
      <View style={rr.avatar}>
        <Text style={rr.avatarText}>{initials(reg.playerName)}</Text>
      </View>
      <View style={rr.center}>
        <Text style={rr.name}>{reg.playerName}</Text>
        <Text style={rr.sub}>
          {reg.partnerStatus === 'selected' && reg.partnerName
            ? `w/ ${reg.partnerName}`
            : reg.partnerStatus === 'choose_later'
              ? 'Partner: Choose Later'
              : 'Singles'}
        </Text>
        {/* Each player on a doubles/mixed team pays separately — this row's
            "Paid" figure is only this player's own entry fee. */}
        {!!partnerPaymentLabel(reg) && (
          <Text style={[rr.sub, { color: partnerPaymentVariant(reg) === 'green' ? th.success : th.accent }]}>
            {partnerPaymentLabel(reg)}
          </Text>
        )}
      </View>
      <View style={rr.right}>
        <Text style={rr.div}>{reg.divisionName}  {reg.divisionLevel}</Text>
        <StatusChip label={statusLabel(reg.status)} variant={statusVariant(reg.status)} />
        <Text style={rr.paid}>{onsiteLabel(reg) ?? `Paid ${fmt(reg.amountPaid)}`}</Text>
      </View>
    </TouchableOpacity>
  );
}

const rrStyles = (th: ThemeRoles) => StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
    backgroundColor: th.surface,
  },
  avatar: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: th.primary, alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  avatarText: { color: th.onPrimary, fontSize: 14, fontWeight: '800' },
  center: { flex: 1, minWidth: 0 },
  name: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700', marginBottom: 2 },
  sub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  right: { alignItems: 'flex-end', gap: 4, flexShrink: 0 },
  div: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  paid: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
});

// ─── Division capacity card ───────────────────────────────────────────────────

function DivisionCapacityCard({
  metrics,
  bracketReady,
  onPress,
}: {
  metrics: DivisionMetrics;
  bracketReady: boolean;
  onPress: () => void;
}) {
  const dc = useThemedStyles(dcStyles);
  const { roles: th } = useTheme();
  const { registeredCount, capacity, waitlistedCount, openSpots } = metrics;
  const progress = capacity > 0 ? Math.min(registeredCount / capacity, 1) : 0;
  const isFull   = openSpots === 0;

  return (
    <TouchableOpacity style={dc.card} activeOpacity={0.8} onPress={onPress}>
      <View style={dc.header}>
        <View style={{ flex: 1 }}>
          <Text style={dc.name}>{metrics.divisionName}</Text>
          <View style={dc.levelRow}>
            <View style={dc.levelBadge}>
              <Text style={dc.levelText}>{metrics.level}</Text>
            </View>
          </View>
        </View>
        <Ionicons name="chevron-forward" size={16} color={th.textSecondary} />
      </View>

      <View style={dc.barBg}>
        <View style={[dc.barFill, { width: `${Math.round(progress * 100)}%` as `${number}%` }]} />
      </View>

      <View style={dc.statsRow}>
        <View style={dc.stat}>
          <Text style={[dc.statNum, { color: th.accent }]}>{registeredCount}</Text>
          <Text style={dc.statLabel}>REGISTERED</Text>
        </View>
        <View style={dc.statDivider} />
        <View style={dc.stat}>
          <Text style={[dc.statNum, { color: isFull ? th.danger : th.success }]}>{openSpots}</Text>
          <Text style={dc.statLabel}>OPEN SPOTS</Text>
        </View>
        <View style={dc.statDivider} />
        <View style={dc.stat}>
          <Text style={[dc.statNum, { color: th.textSecondary }]}>{waitlistedCount}</Text>
          <Text style={dc.statLabel}>WAITLISTED</Text>
        </View>
        <View style={dc.statDivider} />
        <View style={dc.stat}>
          <Text style={dc.statNum}>{capacity}</Text>
          <Text style={dc.statLabel}>CAPACITY</Text>
        </View>
      </View>

      <View style={dc.bracketRow}>
        <Ionicons
          name={bracketReady ? 'git-branch' : 'git-branch-outline'}
          size={12}
          color={bracketReady ? th.success : th.textSecondary}
        />
        <Text style={[dc.bracketLabel, { color: bracketReady ? th.success : th.textSecondary }]}>
          {bracketReady ? 'Bracket Ready' : 'No Bracket'}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

const dcStyles = (th: ThemeRoles) => StyleSheet.create({
  card: {
    backgroundColor: th.surface,
    borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card,
    padding: 14, marginBottom: 10,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 },
  name: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800', marginBottom: 5 },
  levelRow: { flexDirection: 'row' },
  levelBadge: {
    backgroundColor: th.primary, borderRadius: shape.badge,
    paddingHorizontal: 8, paddingVertical: 2,
  },
  levelText: { color: th.onPrimary, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },

  barBg: { height: 6, backgroundColor: th.background, borderRadius: 3, marginBottom: 12, overflow: 'hidden' },
  barFill: { height: 6, backgroundColor: th.accent, borderRadius: 3 },

  statsRow: { flexDirection: 'row' },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statDivider: { width: StyleSheet.hairlineWidth, backgroundColor: th.border },
  statNum: { color: th.textPrimary, fontSize: text.statValueSm.size, fontWeight: '900' },
  statLabel: { color: th.textSecondary, fontSize: 9, fontWeight: '700', letterSpacing: 0.5 },

  bracketRow: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    marginTop: 10, paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: th.border,
  },
  bracketLabel: { fontSize: text.caption.size, fontWeight: '500' },
});

// ─── Registration detail modal ────────────────────────────────────────────────

function DetailModal({
  reg,
  tournamentId,
  onClose,
  onAction,
  bottomInset,
  userId,
  onMessagePlayer,
  messagingPlayer,
}: {
  reg: DirectorRegistration;
  tournamentId: string;
  onClose: () => void;
  onAction: () => void;
  bottomInset: number;
  userId: string | undefined;
  onMessagePlayer: (playerUserId: string) => void;
  messagingPlayer: boolean;
}) {
  const dm = useThemedStyles(dmStyles);
  const { roles: th } = useTheme();
  function doAction(action: () => Promise<void>, confirmMsg?: string) {
    requireAuth(userId, () => {
      if (confirmMsg) {
        Alert.alert('Confirm', confirmMsg, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Confirm', style: 'destructive', onPress: () => action().then(() => onAction()) },
        ]);
      } else {
        action().then(() => onAction());
      }
    });
  }

  const canCheckIn  = reg.status === 'registered' || reg.status === 'waitlisted';
  const canWaitlist = reg.status === 'registered';
  const canNoShow   = reg.status === 'registered' || reg.status === 'checked_in';
  const canCancel   = reg.status !== 'cancelled';

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={dm.backdrop} onPress={onClose}>
        <Pressable style={[dm.sheet, { paddingBottom: bottomInset + 24 }]} onPress={() => {}}>
          <View style={dm.handle} />

          {/* ── Player ── */}
          <View style={dm.playerRow}>
            <View style={dm.avatar}>
              <Text style={dm.avatarText}>{initials(reg.playerName)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={dm.playerName}>{reg.playerName}</Text>
              {reg.partnerStatus === 'selected' && reg.partnerName ? (
                <Text style={dm.partnerLine}>
                  Partner: {reg.partnerName}{reg.partnerDupr ? ` · ${reg.partnerDupr} DUPR` : ''}
                </Text>
              ) : reg.partnerStatus === 'choose_later' ? (
                <Text style={[dm.partnerLine, { color: th.textSecondary }]}>Partner: Choose Later</Text>
              ) : null}
              {!!partnerPaymentLabel(reg) && (
                <Text
                  style={[
                    dm.partnerLine,
                    { color: partnerPaymentVariant(reg) === 'green' ? th.success : th.accent },
                  ]}
                >
                  {partnerPaymentLabel(reg)}
                </Text>
              )}
              <Text style={dm.divLine}>{reg.divisionName}  •  {reg.divisionLevel}</Text>
            </View>
            <StatusChip label={statusLabel(reg.status)} variant={statusVariant(reg.status)} />
          </View>

          <View style={dm.divider} />

          {/* ── Fees ── */}
          <View style={dm.feesRow}>
            <View style={dm.feeCell}>
              <Text style={dm.feeCellLabel}>{reg.onsiteTender ? 'Paid On Site' : 'Amount Paid'}</Text>
              <Text style={dm.feeCellValue}>
                {reg.onsiteTender === 'comp' ? 'Comped'
                  : reg.onsiteTender ? `${fmt(reg.onsiteAmountCents ?? 0)} ${reg.onsiteTender === 'cash' ? 'cash' : 'other'}`
                  : fmt(reg.amountPaid)}
              </Text>
            </View>
            <View style={dm.feeDiv} />
            <View style={dm.feeCell}>
              <Text style={dm.feeCellLabel}>Balance Due</Text>
              <Text style={[dm.feeCellValue, reg.balanceDue === 0 && { color: th.success }]}>
                {reg.balanceDue > 0 ? fmt(reg.balanceDue) : 'Paid'}
              </Text>
            </View>
            <View style={dm.feeDiv} />
            <View style={dm.feeCell}>
              <Text style={dm.feeCellLabel}>Registered</Text>
              <Text style={dm.feeCellValue}>{relativeDate(reg.registrationDate)}</Text>
            </View>
          </View>

          <View style={dm.divider} />

          {/* ── Actions ── */}
          <View style={dm.actionsGrid}>
            <TouchableOpacity
              style={[dm.actionBtn, dm.actionBtnGreen, !canCheckIn && dm.actionBtnDisabled]}
              activeOpacity={canCheckIn ? 0.8 : 1}
              onPress={canCheckIn ? () => doAction(() => checkInPlayer(reg.id, tournamentId)) : undefined}
            >
              <Ionicons name="checkmark-circle-outline" size={18} color={canCheckIn ? th.success : th.textSecondary} />
              <Text style={[dm.actionLabel, { color: canCheckIn ? th.success : th.textSecondary }]}>Check In</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[dm.actionBtn, !canWaitlist && dm.actionBtnDisabled]}
              activeOpacity={canWaitlist ? 0.8 : 1}
              onPress={canWaitlist ? () => doAction(() => moveToWaitlist(reg.id)) : undefined}
            >
              <Ionicons name="time-outline" size={18} color={canWaitlist ? th.textPrimary : th.textSecondary} />
              <Text style={[dm.actionLabel, { color: canWaitlist ? th.textPrimary : th.textSecondary }]}>Waitlist</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[dm.actionBtn, !canNoShow && dm.actionBtnDisabled]}
              activeOpacity={canNoShow ? 0.8 : 1}
              onPress={canNoShow ? () => doAction(
                () => markNoShow(reg.id),
                `Mark ${reg.playerName} as no-show?`,
              ) : undefined}
            >
              <Ionicons name="close-circle-outline" size={18} color={canNoShow ? th.accent : th.textSecondary} />
              <Text style={[dm.actionLabel, { color: canNoShow ? th.accent : th.textSecondary }]}>No Show</Text>
            </TouchableOpacity>

            {reg.status === 'waitlisted' && (
              <TouchableOpacity
                style={dm.actionBtn}
                activeOpacity={0.8}
                onPress={() => doAction(() => restoreFromWaitlist(reg.id))}
              >
                <Ionicons name="arrow-up-circle-outline" size={18} color={th.textPrimary} />
                <Text style={[dm.actionLabel, { color: th.textPrimary }]}>Restore</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* ── Undo / restore actions ── */}
          {(reg.canUndoCheckIn || reg.canRestoreNoShow || reg.canRestoreCancelled) && (
            <View style={dm.undoSection}>
              <View style={dm.undoSectionHeader}>
                <Ionicons name="arrow-undo-outline" size={13} color={th.accent} />
                <Text style={dm.undoSectionTitle}>CORRECTIONS</Text>
              </View>
              {reg.canUndoCheckIn && (
                <TouchableOpacity
                  style={dm.undoBtn}
                  activeOpacity={0.8}
                  onPress={() => doAction(
                    () => undoCheckIn(reg.id),
                    `Undo check-in for ${reg.playerName}? They will return to Registered.`,
                  )}
                >
                  <Ionicons name="arrow-undo-circle-outline" size={18} color={th.accent} />
                  <Text style={dm.undoBtnText}>Undo Check-In</Text>
                </TouchableOpacity>
              )}
              {reg.canRestoreNoShow && (
                <TouchableOpacity
                  style={dm.undoBtn}
                  activeOpacity={0.8}
                  onPress={() => doAction(
                    () => restoreNoShow(reg.id),
                    `Restore ${reg.playerName} from No Show? They will return to Registered.`,
                  )}
                >
                  <Ionicons name="arrow-undo-circle-outline" size={18} color={th.accent} />
                  <Text style={dm.undoBtnText}>Restore No-Show</Text>
                </TouchableOpacity>
              )}
              {reg.canRestoreCancelled && (
                <TouchableOpacity
                  style={dm.undoBtn}
                  activeOpacity={0.8}
                  onPress={() => doAction(
                    () => restoreCancelled(reg.id),
                    `Restore ${reg.playerName}'s cancelled registration? They will return to Registered.`,
                  )}
                >
                  <Ionicons name="refresh-circle-outline" size={18} color={th.success} />
                  <Text style={[dm.undoBtnText, { color: th.success }]}>Restore Registration</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {reg.playerUserId && (
            <TouchableOpacity
              style={[dm.msgPlayerBtn, messagingPlayer && dm.actionBtnDisabled]}
              activeOpacity={0.8}
              disabled={messagingPlayer}
              onPress={() => onMessagePlayer(reg.playerUserId!)}
            >
              {messagingPlayer
                ? <ActivityIndicator size="small" color={th.textPrimary} />
                : <Ionicons name="chatbubble-outline" size={16} color={th.textPrimary} />}
              <Text style={dm.msgPlayerBtnText}>Message Player</Text>
            </TouchableOpacity>
          )}

          {!reg.canRestoreCancelled && (
            <TouchableOpacity
              style={[dm.cancelBtn, !canCancel && dm.actionBtnDisabled]}
              activeOpacity={canCancel ? 0.8 : 1}
              onPress={canCancel ? () => doAction(
                // cancelRegistration now goes through the cancel-registration
                // edge function, which also refunds and promotes off the
                // waitlist. It reports failure instead of throwing, so surface
                // it here — doAction only knows how to await a void promise,
                // and a director silently failing to cancel someone looks
                // exactly like success.
                async () => {
                  const result = await cancelRegistration(reg.id);
                  if (!result.cancelled) {
                    Alert.alert(
                      'Could not cancel',
                      result.error === 'not_authorized'
                        ? 'You are not able to cancel this registration.'
                        : 'Something went wrong. Please try again.',
                    );
                    return;
                  }
                  if (result.refundStatus === 'submitted') {
                    Alert.alert('Registration cancelled', `$${(result.refundedCents / 100).toFixed(2)} has been refunded to the player's original payment method.`);
                  } else if (result.refundStatus === 'failed') {
                    Alert.alert('Registration cancelled', 'The refund could not be processed automatically and needs manual follow-up.');
                  } else if (reg.onsiteTender && reg.onsiteTender !== 'comp') {
                    // Collected at the desk, so nothing to refund in-app.
                    Alert.alert('Registration cancelled', `${reg.playerName} paid ${fmt(reg.onsiteAmountCents ?? 0)} on site. Refund them at the desk if needed.`);
                  }
                },
                `Cancel ${reg.playerName}'s registration? This cannot be undone.`,
              ) : undefined}
            >
              <Ionicons name="trash-outline" size={16} color={th.danger} />
              <Text style={dm.cancelBtnText}>Cancel Registration</Text>
            </TouchableOpacity>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const dmStyles = (th: ThemeRoles) => StyleSheet.create({
  backdrop: {
    flex: 1, backgroundColor: 'rgba(10,18,40,0.50)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: th.surface,
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
  },
  handle: {
    width: 36, height: 4, borderRadius: 2, backgroundColor: th.border,
    alignSelf: 'center', marginVertical: 12,
  },

  playerRow: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 12,
    paddingHorizontal: 20, paddingBottom: 16,
  },
  avatar: {
    width: 52, height: 52, borderRadius: 26,
    backgroundColor: th.primary, alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  avatarText: { color: th.onPrimary, fontSize: 18, fontWeight: '800' },
  playerName: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800', marginBottom: 3 },
  partnerLine: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginBottom: 3 },
  divLine: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  divider: { height: StyleSheet.hairlineWidth, backgroundColor: th.border },

  feesRow: { flexDirection: 'row', paddingVertical: 4 },
  feeCell: { flex: 1, alignItems: 'center', paddingVertical: 14 },
  feeDiv: { width: StyleSheet.hairlineWidth, backgroundColor: th.border },
  feeCellLabel: { color: th.textSecondary, fontSize: 10, fontWeight: '600', marginBottom: 4 },
  feeCellValue: { color: th.textPrimary,    fontSize: text.rowValue.size, fontWeight: '800' },

  actionsGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 10,
    paddingHorizontal: 16, paddingVertical: 16,
  },
  actionBtn: {
    flex: 1, minWidth: '28%',
    alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: th.background, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.cta, paddingVertical: 14,
  },
  actionBtnGreen: { borderColor: 'rgba(34,197,94,0.35)', backgroundColor: th.successBg },
  actionBtnDisabled: { opacity: 0.35 },
  actionLabel: { fontSize: text.action.size, fontWeight: '800' },

  msgPlayerBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    marginHorizontal: 16, marginBottom: 8,
    borderWidth: 1.5, borderColor: th.accent, borderRadius: shape.cta,
    paddingVertical: 13, backgroundColor: th.accentSurface,
  },
  msgPlayerBtnText: { color: th.textPrimary, fontSize: text.action.size, fontWeight: '800' },

  cancelBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    marginHorizontal: 16, marginBottom: 8,
    borderWidth: 1.5, borderColor: 'rgba(239,68,68,0.35)', borderRadius: shape.cta,
    paddingVertical: 13, backgroundColor: th.dangerBg,
  },
  cancelBtnText: { color: th.danger, fontSize: text.action.size, fontWeight: '800' },

  undoSection: {
    marginHorizontal: 16, marginBottom: 10,
    borderWidth: 1, borderColor: th.accentBorder,
    borderRadius: shape.card, overflow: 'hidden',
    backgroundColor: th.accentSurface,
  },
  undoSectionHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 14, paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.accentBorder,
  },
  undoSectionTitle: {
    color: th.accent, fontSize: 10, fontWeight: '900', letterSpacing: 0.6,
  },
  undoBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 14, paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: th.accentBorder,
  },
  undoBtnText: { color: th.accent, fontSize: text.action.size, fontWeight: '800', flex: 1 },
});

// ─── Main screen ──────────────────────────────────────────────────────────────

function DirectorWorkspaceScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();

  const [tournament, setTournament]         = useState<Tournament | null>(null);
  const [tab, setTab]                       = useState<FilterTab>('all');
  const [divisionFilter, setDivisionFilter] = useState<string | null>(null);
  const [selected, setSelected]             = useState<DirectorRegistration | null>(null);
  const [messagingPlayer, setMessagingPlayer] = useState(false);
  const [regs, setRegs]                     = useState<DirectorRegistration[]>([]);
  const [cancelledRegs, setCancelledRegs]   = useState<DirectorRegistration[]>([]);
  const [metrics, setMetrics]               = useState<TournamentMetrics>({ total:0,registered:0,checkedIn:0,waitlisted:0,noShow:0,cancelled:0,revenueCents:0,outstandingCents:0 });
  const [divMetrics, setDivMetrics]         = useState<DivisionMetrics[]>([]);
  const [loading, setLoading]               = useState(true);
  // Divisions with an elimination bracket (database, not device memory).
  const [bracketDivs, setBracketDivs]       = useState<Set<string>>(new Set());
  const [search, setSearch]                 = useState('');

  const refresh = useCallback(async () => {
    const [t, divs, allRegs] = await Promise.all([
      fetchTournamentById(id),
      fetchDivisionsForTournament(id),
      fetchTournamentRegistrations(id),
    ]);
    fetchBracketDivisions([id]).then(m => setBracketDivs(m.get(id) ?? new Set())).catch(reportSilentFailure('workspace:bracket-divisions'));
    setTournament(t);
    const active    = allRegs.filter(r => r.status !== 'cancelled');
    const cancelled = allRegs.filter(r => r.status === 'cancelled');
    setRegs(active.map(toDirector));
    setCancelledRegs(cancelled.map(toDirector));
    setMetrics(calcMetrics(allRegs));
    setDivMetrics(calcDivMetrics(allRegs, divs));
    setSelected(null);
    setLoading(false);
  }, [id]);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  const openPlayerDM = useCallback(async (playerUserId: string) => {
    if (!user) {
      Alert.alert('Sign in required', 'Please sign in to send messages.');
      return;
    }
    if (user.id === playerUserId) return;
    setMessagingPlayer(true);
    try {
      const convId = await getOrCreateConversation(user.id, playerUserId);
      setSelected(null);
      router.push(`/conversation/${convId}` as never);
    } catch (e: unknown) {
      Alert.alert('Could not open chat', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setMessagingPlayer(false);
    }
  }, [user]);

  const isDivisionsTab = tab === 'divisions';

  // Filter registrations by active division filter, then by status tab
  const baseRegs = divisionFilter
    ? regs.filter(r => r.divisionId === divisionFilter)
    : regs;

  const baseCancelledRegs = divisionFilter
    ? cancelledRegs.filter(r => r.divisionId === divisionFilter)
    : cancelledRegs;

  const byTab =
    tab === 'cancelled'              ? baseCancelledRegs :
    tab === 'all' || isDivisionsTab  ? baseRegs          :
    baseRegs.filter(r => r.status === tab);
  // Search narrows the list only; tab counts stay whole-tournament totals.
  const filtered = byTab.filter(r => matchesSearch(r, search));
  const searching = search.trim().length > 0;
  const hasAnyRegs = regs.length > 0 || cancelledRegs.length > 0;

  const activeDivMetrics = divMetrics.find(d => d.divisionId === divisionFilter);
  const filterLabel = activeDivMetrics
    ? `${activeDivMetrics.divisionName} ${activeDivMetrics.level}`
    : null;

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: th.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={th.accent} />
      </View>
    );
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
        <View style={{ flex: 1 }}>
          <Text style={s.headerTitle} numberOfLines={1}>{tournament?.name ?? '...'}</Text>
          <Text style={s.headerSub}>Director Workspace</Text>
        </View>
        <TouchableOpacity
          style={s.cmdCenterBtn}
          activeOpacity={0.8}
          onPress={() => router.push(`/tournament/${id}/command-center` as never)}
        >
          <Ionicons name="grid-outline" size={14} color={th.textPrimary} />
          <Text style={s.cmdCenterBtnText}>Center</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={s.checkInBtn}
          activeOpacity={0.85}
          onPress={() => router.push(`/tournament/${id}/check-in` as never)}
        >
          <Ionicons name="scan-outline" size={16} color={th.onPrimary} />
          <Text style={s.checkInBtnText}>Check In</Text>
        </TouchableOpacity>
      </View>

      {/* ── Metrics strip ── */}
      <View style={s.metrics}>
        <MetricTile label="TOTAL"      value={String(metrics.total)}      accent />
        <MetricTile label="CHECKED IN" value={String(metrics.checkedIn)}  />
        <MetricTile label="WAITLISTED" value={String(metrics.waitlisted)} />
        <MetricTile label="REVENUE"    value={fmt(metrics.revenueCents)}  />
      </View>

      {/* ── Outstanding balance note ── */}
      {metrics.outstandingCents > 0 && (
        <View style={s.outstandingBar}>
          <Ionicons name="alert-circle-outline" size={14} color={th.accent} />
          <Text style={s.outstandingText}>
            {fmt(metrics.outstandingCents)} outstanding balance
          </Text>
        </View>
      )}

      {/* ── Collected on site (recorded only; not in Revenue) ── */}
      {(metrics.onsiteCents ?? 0) > 0 && (
        <View style={s.onsiteBar}>
          <Ionicons name="cash-outline" size={14} color={th.success} />
          <Text style={s.outstandingText}>
            {fmt(metrics.onsiteCents ?? 0)} collected on site
          </Text>
        </View>
      )}

      {/* ── Active division filter banner ── */}
      {divisionFilter !== null && (
        <View style={s.filterBanner}>
          <Ionicons name="filter" size={13} color={th.textPrimary} />
          <Text style={s.filterBannerText} numberOfLines={1}>{filterLabel}</Text>
          <TouchableOpacity
            style={s.filterClear}
            activeOpacity={0.7}
            onPress={() => setDivisionFilter(null)}
          >
            <Ionicons name="close-circle" size={15} color={th.textSecondary} />
            <Text style={s.filterClearText}>Show All</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* ── Player search + add (not on Divisions, which lists divisions) ── */}
      {!isDivisionsTab && (
        <View style={s.searchBar}>
        <View style={s.searchRow}>
          <Ionicons name="search-outline" size={15} color={th.textSecondary} style={{ marginRight: 8 }} />
          <TextInput
            style={s.searchInput}
            placeholder="Search players"
            placeholderTextColor={th.textSecondary}
            value={search}
            onChangeText={setSearch}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            accessibilityLabel="Search players"
          />
          {searching && (
            <Pressable onPress={() => setSearch('')} hitSlop={8} accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={16} color={th.textSecondary} />
            </Pressable>
          )}
        </View>
        {/* Walk-ins and no-show replacements. Works after registration
            closes, through the event date (20260928120000). */}
        <TouchableOpacity
          style={s.addPlayerBtn}
          activeOpacity={0.85}
          onPress={() => router.push(`/tournament/${id}/add-registration` as never)}
          accessibilityRole="button"
          accessibilityLabel="Add player"
        >
          <Ionicons name="person-add-outline" size={16} color={th.onPrimary} />
          <Text style={s.addPlayerText}>Add</Text>
        </TouchableOpacity>
        </View>
      )}

      {/* ── Filter tabs ── */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={s.tabScroll}
        contentContainerStyle={s.tabRow}
      >
        {TABS.map(t => {
          const count =
            t.key === 'all'        ? metrics.total      :
            t.key === 'registered' ? metrics.registered :
            t.key === 'checked_in' ? metrics.checkedIn  :
            t.key === 'waitlisted' ? metrics.waitlisted :
            t.key === 'no_show'    ? metrics.noShow     :
            t.key === 'cancelled'  ? metrics.cancelled  :
                                     divMetrics.length;
          const active = tab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              style={[s.tab, active && s.tabActive]}
              activeOpacity={0.7}
              onPress={() => setTab(t.key)}
            >
              <Text style={[s.tabLabel, active && s.tabLabelActive]}>{t.label}</Text>
              <View style={[s.tabBadge, active && s.tabBadgeActive]}>
                <Text style={[s.tabBadgeText, active && s.tabBadgeTextActive]}>{count}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* ── Content ── */}
      {isDivisionsTab ? (
        divMetrics.length === 0 ? (
          <View style={s.empty}>
            <Ionicons name="layers-outline" size={48} color={th.textSecondary} />
            <Text style={s.emptyTitle}>No divisions found</Text>
            <Text style={s.emptySub}>Divisions will appear once configured.</Text>
          </View>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[s.divList, { paddingBottom: insets.bottom + 24 }]}
          >
            {divMetrics.map(dm2 => (
              <DivisionCapacityCard
                key={dm2.divisionId}
                metrics={dm2}
                bracketReady={bracketDivs.has(dm2.divisionId)}
                onPress={() => {
                  setDivisionFilter(dm2.divisionId);
                  setTab('all');
                }}
              />
            ))}
          </ScrollView>
        )
      ) : (
        filtered.length === 0 ? (
          <View style={s.empty}>
            <Ionicons name="people-outline" size={48} color={th.textSecondary} />
            <Text style={s.emptyTitle}>
              {!hasAnyRegs
                ? 'No registrations yet'
                : searching
                  ? `No players match \u201C${search.trim()}\u201D`
                  : 'No players in this category'}
            </Text>
            <Text style={s.emptySub}>
              {!hasAnyRegs
                ? 'Players will appear here once they register.'
                : searching
                  ? 'Check the spelling, or try another tab.'
                  : 'Switch to another tab to see players.'}
            </Text>
            {searching && hasAnyRegs && (
              <TouchableOpacity onPress={() => setSearch('')} activeOpacity={0.7}>
                <Text style={s.clearSearchText}>Clear search</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
          >
            {filtered.map(reg => (
              <RegRow key={reg.id} reg={reg} onPress={() => setSelected(reg)} />
            ))}
          </ScrollView>
        )
      )}

      {/* ── Detail modal ── */}
      {selected && (
        <DetailModal
          reg={selected}
          tournamentId={id}
          onClose={() => setSelected(null)}
          onAction={refresh}
          bottomInset={insets.bottom}
          userId={user?.id}
          onMessagePlayer={openPlayerDM}
          messagingPlayer={messagingPlayer}
        />
      )}
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background },

  header: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 16, paddingVertical: 12,
    backgroundColor: th.surface,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  headerSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 1 },
  cmdCenterBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    borderWidth: 1, borderColor: th.border, borderRadius: shape.cta,
    paddingHorizontal: 9, paddingVertical: 7,
  },
  cmdCenterBtnText: { color: th.textPrimary, fontSize: text.action.size, fontWeight: '800' },

  checkInBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: th.primary, borderRadius: shape.cta,
    paddingHorizontal: 12, paddingVertical: 8,
  },
  checkInBtnText: { color: th.onPrimary, fontSize: text.action.size, fontWeight: '800' },

  metrics: { flexDirection: 'row', gap: 8, padding: 12, paddingBottom: 8 },

  outstandingBar: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    marginHorizontal: 12, marginBottom: 8,
    backgroundColor: th.accentSurface, borderWidth: 1, borderColor: th.accentBorder,
    borderRadius: shape.panel, paddingHorizontal: 12, paddingVertical: 8,
  },
  outstandingText: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '500', flex: 1 },
  onsiteBar: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    marginHorizontal: 12, marginBottom: 8,
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.panel, paddingHorizontal: 12, paddingVertical: 8,
  },

  filterBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    marginHorizontal: 12, marginBottom: 6,
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.accentBorder,
    borderRadius: shape.panel, paddingHorizontal: 12, paddingVertical: 8,
  },
  filterBannerText: { flex: 1, color: th.textPrimary, fontSize: text.action.size, fontWeight: '800' },
  filterClear: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  filterClearText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginHorizontal: 12, marginBottom: 2,
  },
  addPlayerBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: th.primary, borderRadius: shape.panel,
    paddingHorizontal: 12, paddingVertical: 10,
  },
  addPlayerText: { color: th.onPrimary, fontSize: text.action.size, fontWeight: '800' },
  searchRow: {
    flex: 1, flexDirection: 'row', alignItems: 'center',
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.panel, paddingHorizontal: 12, paddingVertical: 9,
  },
  searchInput: { flex: 1, color: th.textPrimary, fontSize: text.body.size, padding: 0 },
  clearSearchText: { color: th.textPrimary, fontSize: text.action.size, fontWeight: '800', textDecorationLine: 'underline' },

  // Same bug, same fix as the bracket screen's round pills (see
  // division-bracket.tsx): maxHeight is a fixed pixel cap while the text
  // scales with the device's accessibility text-size setting, so past the
  // default size the row's HEIGHT clipped the label into fragments — "All",
  // "Registered" etc reading as dashes and dots regardless of length.
  // flexShrink: 0 alongside flexGrow: 0 so the ScrollView neither clips
  // (no cap) nor claims extra space it doesn't need (tabRow already has
  // alignItems: 'center', so this file was never at risk of the OTHER
  // screen's tall-capsule regression — only the clipping half applied here).
  tabScroll: { flexGrow: 0, flexShrink: 0 },
  tabRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 12, gap: 6, paddingVertical: 6,
  },
  tab: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: shape.pill, borderWidth: 1, borderColor: th.border,
    backgroundColor: th.surface, flexShrink: 0,
  },
  tabActive: { backgroundColor: th.primary, borderColor: th.textPrimary },
  // Second bug, also matching the bracket screen: th.textSecondary (#8A9DC0) on
  // white is a 2.84:1 contrast ratio, under WCAG's 4.5:1 floor for normal
  // text. th.textPrimary (#0A1228, ~19:1) is what this file already uses for content
  // meant to be read, not just glanced at (see e.g. the metric tiles above).
  tabLabel: { color: th.textPrimary, fontSize: text.controlLabel.size, fontWeight: '700' },
  tabLabelActive: { color: th.onPrimary },
  tabBadge: {
    backgroundColor: th.background, borderRadius: shape.cta,
    paddingHorizontal: 6, paddingVertical: 1,
  },
  tabBadgeActive: { backgroundColor: 'rgba(255,255,255,0.20)' },
  tabBadgeText: { color: th.textPrimary, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },
  tabBadgeTextActive: { color: th.onPrimary },

  divList: { padding: 12 },

  empty: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 40, gap: 12,
  },
  emptyTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  emptySub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center', lineHeight: 22 },
});

// Director-only route. The screen body above is mounted only after
// DirectorOnly confirms the signed-in user directs this tournament, so its
// effects and fetches never run for anyone else.
export default function DirectorWorkspaceScreenRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <DirectorOnly tournamentId={id}>
      <DirectorWorkspaceScreen />
    </DirectorOnly>
  );
}
