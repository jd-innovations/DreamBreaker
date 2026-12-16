import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { text } from '@shared/tokens';
import type { WalletActivityEntry } from '@/lib/walletTypes';

const EVENT_ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  created:              'add-circle-outline',
  issued:               'add-circle-outline',
  activated:            'checkmark-circle-outline',
  viewed:               'eye-outline',
  opened:               'eye-outline',
  redemption_started:   'time-outline',
  partially_redeemed:   'pricetag-outline',
  redeemed:             'pricetag-outline',
  expired:              'alert-circle-outline',
  revoked:              'close-circle-outline',
  external_link_opened: 'open-outline',
};

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function WalletActivityRow({ entry, last }: { entry: WalletActivityEntry; last?: boolean }) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <View style={[s.row, !last && s.rowBorder]}>
      <View style={s.iconWrap}>
        <Ionicons name={EVENT_ICON[entry.eventType] ?? 'ellipse-outline'} size={16} color={th.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.title}>{entry.title}</Text>
        {!!entry.description && <Text style={s.description}>{entry.description}</Text>}
        <Text style={s.date}>{formatDate(entry.createdAt)}</Text>
      </View>
      {entry.amount != null && (
        <Text style={s.amount}>
          {entry.currencyCode === 'USD' ? '$' : `${entry.currencyCode ?? ''} `}{entry.amount.toFixed(2)}
        </Text>
      )}
    </View>
  );
}

export function WalletActivityEmpty() {
  const s = useThemedStyles(sStyles);
  return <Text style={s.empty}>No activity yet.</Text>;
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 12 },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border },
  iconWrap: {
    width: 30, height: 30, borderRadius: 15, backgroundColor: th.accentBg,
    alignItems: 'center', justifyContent: 'center', marginTop: 2,
  },
  title: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700' },
  description: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 2 },
  date: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 4 },
  amount: { color: th.textPrimary, fontSize: text.rowValue.size, fontWeight: '800' },
  empty: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center', paddingVertical: 20 },
});
