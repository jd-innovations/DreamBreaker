// "Is this right?" card on a player's own home court (Home Court Check, 2026-12-05).
//
// Shown by the court page only when this court is the player's current home
// court and they have not confirmed it in RECHECK_DAYS (or arrived from a
// ?check=1 link). "All correct" confirms; "Fix something" opens the existing
// Suggest-an-Edit sheet. Design: docs/HOME_COURT_CHECK_DESIGN.md.

import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing } from '@/theme';
import { radius as shape, text } from '@shared/tokens';
import type { Facility } from '@/lib/supabase/facilities';
import { confirmHomeCourt, LISTING_CHANGED } from '@/lib/supabase/homeCourtCheck';
import { haptics } from '@/lib/haptics';

const NOT_LISTED = 'Not listed';

function yesNo(v: boolean | null | undefined, yes: string, no: string): string {
  return v === true ? yes : v === false ? no : NOT_LISTED;
}

function courtsLine(f: Facility): string {
  const total = f.court_count ?? 0;
  if (total <= 0) return NOT_LISTED;
  const parts = [
    (f.outdoor_courts ?? 0) > 0 ? `${f.outdoor_courts} outdoor` : null,
    (f.indoor_courts ?? 0) > 0 ? `${f.indoor_courts} indoor` : null,
  ].filter(Boolean);
  return `${total} ${total === 1 ? 'court' : 'courts'}${parts.length ? ` · ${parts.join(', ')}` : ''}`;
}

function surfaceLine(v: string | null | undefined): string {
  const t = (v ?? '').replace(/_/g, ' ').trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : NOT_LISTED;
}

export function HomeCourtCheckCard({
  facility, onFix, onConfirmed, onListingChanged,
}: {
  facility: Facility;
  onFix: () => void;
  onConfirmed: (confirmedAt: string) => void;
  /** The listing changed since it was loaded: reload it so the player sees the new details. */
  onListingChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rows: [string, string][] = [
    ['Courts', courtsLine(facility)],
    ['Lights', yesNo(facility.lighting, 'Yes', 'No')],
    ['Access', yesNo(facility.public_access, 'Open to the public', 'Members only')],
    ['Open play', yesNo(facility.open_play_available, 'Yes', 'No')],
    ['Surface', surfaceLine(facility.surface_type)],
    ['Hours', facility.hours_summary?.trim() || NOT_LISTED],
  ];

  async function confirm() {
    setBusy(true); setError(null);
    try {
      const at = await confirmHomeCourt(facility.id, facility.updated_at);
      haptics.success();
      setDone(true);
      onConfirmed(at);
    } catch (e) {
      haptics.error();
      const msg = e instanceof Error ? e.message : '';
      if (msg === LISTING_CHANGED) {
        setError('The listing just changed. Take another look, then confirm.');
        onListingChanged();
      } else {
        setError(msg || 'Something went wrong. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <View style={[s.card, s.cardDone]} accessibilityLiveRegion="polite">
        <Ionicons name="checkmark-circle" size={22} color={colors.success} />
        <Text style={s.doneText}>Thanks for keeping {facility.name} accurate for everyone who plays there.</Text>
      </View>
    );
  }

  return (
    <View style={s.card}>
      <View style={s.header}>
        <Ionicons name="home-outline" size={16} color={colors.navy} />
        <Text style={s.eyebrow}>Your home court</Text>
      </View>
      <Text style={s.title}>Is this right?</Text>

      <View style={s.rows}>
        {rows.map(([label, value]) => (
          <View key={label} style={s.row}>
            <Text style={s.rowLabel}>{label}</Text>
            <Text style={[s.rowValue, value === NOT_LISTED && s.rowMissing]} numberOfLines={2}>{value}</Text>
          </View>
        ))}
      </View>

      {!!error && <Text style={s.error} accessibilityLiveRegion="polite">{error}</Text>}

      <View style={s.actions}>
        <TouchableOpacity
          style={[s.primary, busy && s.disabled]}
          onPress={() => { void confirm(); }}
          disabled={busy}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          {busy ? <ActivityIndicator color={colors.bg} /> : <Text style={s.primaryText}>All correct</Text>}
        </TouchableOpacity>
        <TouchableOpacity
          style={s.secondary}
          onPress={onFix}
          disabled={busy}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <Text style={s.secondaryText}>Fix something</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: colors.bg, borderRadius: shape.card, borderWidth: 1, borderColor: colors.border,
    padding: spacing.md, gap: spacing.sm,
  },
  cardDone: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  eyebrow: { color: colors.textSub, fontSize: text.caption.size, fontWeight: '700' },
  title: { color: colors.navy, fontSize: text.modalTitle.size, fontWeight: '900' },
  rows: { gap: 6 },
  row: { flexDirection: 'row', gap: spacing.sm },
  rowLabel: { width: 84, color: colors.textSub, fontSize: text.caption.size, fontWeight: '600' },
  rowValue: { flex: 1, color: colors.navy, fontSize: text.caption.size, fontWeight: '700' },
  rowMissing: { color: colors.textSub, fontStyle: 'italic', fontWeight: '500' },
  error: { color: colors.danger, fontSize: text.caption.size, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: 4 },
  primary: {
    flex: 1, backgroundColor: colors.navy, borderRadius: shape.cta, paddingVertical: 12,
    alignItems: 'center', justifyContent: 'center',
  },
  primaryText: { color: colors.bg, fontSize: text.action.size, fontWeight: '800' },
  secondary: {
    flex: 1, borderRadius: shape.cta, paddingVertical: 12, borderWidth: 1, borderColor: colors.navy,
    alignItems: 'center', justifyContent: 'center',
  },
  secondaryText: { color: colors.navy, fontSize: text.action.size, fontWeight: '800' },
  disabled: { opacity: 0.6 },
  doneText: { flex: 1, color: colors.navy, fontSize: text.caption.size, fontWeight: '700', lineHeight: 19 },
});
