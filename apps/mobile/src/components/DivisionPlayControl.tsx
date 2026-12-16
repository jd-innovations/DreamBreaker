import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { fixedColors, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { setDivisionPlayStatus, type DivisionPlayStatus } from '@/lib/supabase/divisions';

export type DivisionPlayState = DivisionPlayStatus | 'complete';

export const PLAY_STATE_LABEL: Record<DivisionPlayState, string> = {
  not_started: 'Not started',
  live:        'Live',
  paused:      'Paused',
  complete:    'Complete',
};

const tones = (th: ThemeRoles): Record<DivisionPlayState, { bg: string; fg: string; border: string }> => ({
  not_started: { bg: th.background,       fg: th.textSecondary, border: th.border },
  live:        { bg: th.successBg,  fg: th.success, border: th.success },
  paused:      { bg: th.accentBg,     fg: th.accent,    border: th.accentBorder },
  complete:    { bg: th.primary,       fg: th.onPrimary,   border: th.primary },
});

/** "Complete" isn't stored: it's the stored status overridden by a finished bracket. */
export function playState(status: DivisionPlayStatus | undefined, bracketComplete: boolean): DivisionPlayState {
  if (bracketComplete) return 'complete';
  return status ?? 'not_started';
}

/**
 * `onCourt`: this division's unfinished matches that hold a court. A division
 * that isn't live can still have some (hand-assigned, or placed before play
 * status existed), and the chip says so rather than claiming nothing is
 * happening while its matches occupy courts.
 */
export function DivisionPlayChip({ state, onCourt = 0 }: { state: DivisionPlayState; onCourt?: number }) {
  const st = useThemedStyles(stStyles);
  const { roles: th } = useTheme();
  const TONE = tones(th);
  const flagged = state !== 'live' && state !== 'complete' && onCourt > 0;
  const t = flagged ? TONE.paused : TONE[state];
  return (
    <View style={[st.chip, { backgroundColor: t.bg, borderColor: t.border }]}>
      {state === 'live' && <View style={[st.dot, { backgroundColor: t.fg }]} />}
      <Text style={[st.chipText, { color: t.fg }]} numberOfLines={1}>
        {PLAY_STATE_LABEL[state].toUpperCase()}{flagged ? ` · ${onCourt} ON COURT` : ''}
      </Text>
    </View>
  );
}

/**
 * Start / Pause / Resume for one division (20260928180000). Only live
 * divisions get courts. Going live fills free courts at once; pausing never
 * takes anyone off a court.
 */
export function DivisionPlayControl({
  divisionId,
  state,
  onChanged,
  compact = false,
}: {
  divisionId: string;
  state: DivisionPlayState;
  onChanged: (status: DivisionPlayStatus) => void;
  compact?: boolean;
}) {
  const st = useThemedStyles(stStyles);
  const { roles: th } = useTheme();
  const [busy, setBusy] = useState(false);
  if (state === 'complete') return null;

  const next: DivisionPlayStatus = state === 'live' ? 'paused' : 'live';
  const label = state === 'live' ? 'Pause' : state === 'paused' ? 'Resume' : 'Start';
  const icon = state === 'live' ? 'pause' : 'play';

  async function apply() {
    setBusy(true);
    const result = await setDivisionPlayStatus(divisionId, next);
    setBusy(false);
    if (!result.ok) {
      Alert.alert('Status not changed', result.error);
      return;
    }
    onChanged(next);
  }

  function press() {
    if (next === 'paused') {
      Alert.alert(
        'Pause this division?',
        'Matches already on court keep playing. The division gets no new courts until you resume it.',
        [{ text: 'Cancel', style: 'cancel' }, { text: 'Pause', onPress: () => { void apply(); } }],
      );
    } else {
      void apply();
    }
  }

  return (
    <TouchableOpacity
      style={[st.btn, state === 'live' ? st.btnPause : st.btnStart, compact && st.btnCompact]}
      onPress={press}
      disabled={busy}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={`${label} division`}
    >
      {busy
        ? <ActivityIndicator size="small" color={state === 'live' ? th.textPrimary : fixedColors.onStatus} />
        : (
          <>
            <Ionicons name={icon} size={compact ? 12 : 14} color={state === 'live' ? th.textPrimary : fixedColors.onStatus} />
            <Text style={[st.btnText, state === 'live' && { color: th.textPrimary }]}>{label}</Text>
          </>
        )}
    </TouchableOpacity>
  );
}

const stStyles = (th: ThemeRoles) => StyleSheet.create({
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 9, paddingVertical: 3, borderRadius: shape.pill, borderWidth: 1,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  chipText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  btn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: shape.cta, minWidth: 84,
  },
  btnCompact: { paddingHorizontal: 10, paddingVertical: 6, minWidth: 0 },
  btnStart: { backgroundColor: th.success },
  btnPause: { backgroundColor: th.surface, borderWidth: 1, borderColor: th.border },
  btnText: { color: fixedColors.onStatus, fontSize: text.action.size, fontWeight: '800' },
});
