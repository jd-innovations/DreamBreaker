import React from 'react';
import { View, StyleSheet } from 'react-native';
import { radius, useThemedStyles, type ThemeRoles } from '@/theme';

function SkeletonCard() {
  const s = useThemedStyles(sStyles);
  return (
    <View style={s.card}>
      <View style={s.header}>
        <View style={s.avatar} />
        <View style={{ flex: 1, gap: 6 }}>
          <View style={[s.bar, { width: '60%' }]} />
          <View style={[s.bar, { width: '40%', height: 8 }]} />
        </View>
      </View>
      <View style={[s.bar, { width: '90%', marginTop: 12 }]} />
    </View>
  );
}

export function WalletSkeleton() {
  return (
    <View>
      <SkeletonCard />
      <SkeletonCard />
      <SkeletonCard />
    </View>
  );
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  card: {
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: radius.card, padding: 14, marginBottom: 12,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: th.background },
  bar: { height: 12, borderRadius: 6, backgroundColor: th.background },
});
