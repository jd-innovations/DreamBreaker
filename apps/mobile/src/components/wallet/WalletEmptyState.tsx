import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { text } from '@shared/tokens';

export function WalletEmptyState() {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <View style={s.root}>
      <View style={s.iconWrap}>
        <Ionicons name="wallet-outline" size={44} color={th.textSecondary} />
      </View>
      <Text style={s.title}>Nothing in your wallet yet</Text>
      <Text style={s.sub}>
        Credits, memberships, and offers you earn or unlock will show up here.
      </Text>
    </View>
  );
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { alignItems: 'center', paddingTop: 60, paddingHorizontal: 32, gap: 12 },
  iconWrap: {
    width: 80, height: 80, borderRadius: 40, backgroundColor: th.background,
    alignItems: 'center', justifyContent: 'center', marginBottom: 4,
  },
  title: { color: th.textPrimary, fontSize: text.modalTitle.size, fontWeight: '900', textAlign: 'center' },
  sub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 21, textAlign: 'center' },
});
