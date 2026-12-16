import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';

import { buildTeamLabels } from '@/lib/logSessionPersistence';
import { useSession } from '@/hooks/useSession';

type OptionKey = 'keep' | 'rotate' | 'change';

export default function NextGameOptionsScreen() {
  const styles = useThemedStyles(stylesStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ gameNumber?: string }>();
  const gameNumber = Number(params.gameNumber ?? 2);
  const { user } = useSession();
  const myName = String(user?.user_metadata?.full_name ?? user?.email?.split('@')[0] ?? 'You').split(/\s+/)[0];
  const { myTeamLabel, opponentsLabel } = buildTeamLabels(myName);
  const [selected, setSelected] = useState<OptionKey>('keep');

  function choose(option: OptionKey) {
    setSelected(option);
    if (option === 'change') {
      router.push('/log-session/add-players');
      return;
    }
    if (option === 'rotate') {
      router.push({
        pathname: '/log-session/rotate-partners',
        params: { gameNumber: String(gameNumber) },
      });
      return;
    }
    router.push({
      pathname: '/log-session/game-score',
      params: { gameNumber: String(gameNumber) },
    });
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar style={statusBarStyle} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.iconBtn} onPress={() => router.back()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={20} color={th.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>Add Game {gameNumber}</Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={styles.body}>
        <Text style={styles.prompt}>What would you like to do?</Text>

        <TouchableOpacity
          style={[styles.option, selected === 'keep' && styles.optionActive]}
          activeOpacity={0.85}
          onPress={() => choose('keep')}
        >
          <View style={styles.optionRow}>
            <View style={[styles.optionIcon, selected === 'keep' && styles.optionIconActive]}>
              <Ionicons name="people" size={20} color={selected === 'keep' ? th.accent : th.textSecondary} />
            </View>
            <View style={styles.optionText}>
              <Text style={styles.optionLabel}>Keep same teams</Text>
              <Text style={styles.optionTeams}>{myTeamLabel}</Text>
              <Text style={styles.optionVs}>vs</Text>
              <Text style={styles.optionTeams}>{opponentsLabel}</Text>
            </View>
            {selected === 'keep' ? (
              <View style={styles.checkCircle}>
                <Ionicons name="checkmark" size={14} color={th.onGold} />
              </View>
            ) : null}
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.option, selected === 'rotate' && styles.optionActive]}
          activeOpacity={0.85}
          onPress={() => choose('rotate')}
        >
          <View style={styles.optionRow}>
            <View style={[styles.optionIcon, selected === 'rotate' && styles.optionIconActive]}>
              <Ionicons name="swap-vertical" size={20} color={selected === 'rotate' ? th.accent : th.textSecondary} />
            </View>
            <View style={styles.optionText}>
              <Text style={styles.optionLabel}>Rotate partners</Text>
              <Text style={styles.optionSub}>Switch partners and play again</Text>
            </View>
            {selected === 'rotate' ? (
              <View style={styles.checkCircle}>
                <Ionicons name="checkmark" size={14} color={th.onGold} />
              </View>
            ) : null}
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.option, selected === 'change' && styles.optionActive]}
          activeOpacity={0.85}
          onPress={() => choose('change')}
        >
          <View style={styles.optionRow}>
            <View style={[styles.optionIcon, selected === 'change' && styles.optionIconActive]}>
              <Ionicons name="people" size={20} color={selected === 'change' ? th.accent : th.textSecondary} />
            </View>
            <View style={styles.optionText}>
              <Text style={styles.optionLabel}>Change players</Text>
              <Text style={styles.optionSub}>Add or remove players</Text>
            </View>
            {selected === 'change' ? (
              <View style={styles.checkCircle}>
                <Ionicons name="checkmark" size={14} color={th.onGold} />
              </View>
            ) : null}
          </View>
        </TouchableOpacity>
      </View>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        <TouchableOpacity style={styles.cancelButton} activeOpacity={0.8} onPress={() => router.back()}>
          <Text style={styles.cancelButtonText}>Cancel</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const stylesStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.surface },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.screenH,
    paddingVertical: 12,
  },
  iconBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  title: { color: th.textPrimary, fontSize: text.sectionTitle.size, fontWeight: '900' },
  body: { flex: 1, paddingHorizontal: spacing.screenH, paddingTop: spacing.md, gap: spacing.md },
  prompt: { fontSize: text.caption.size,
    color: th.textSecondary,
    fontWeight: '500',
    marginBottom: spacing.xs,
  },
  option: {
    borderWidth: 1.5,
    borderColor: th.border,
    borderRadius: shape.card,
    padding: spacing.md,
  },
  optionActive: {
    borderColor: th.accent,
    backgroundColor: th.accentSurface,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  optionIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: th.background,
  },
  optionIconActive: {
    backgroundColor: th.accentBg,
  },
  optionText: { flex: 1 },
  optionLabel: {
    color: th.textPrimary,
    fontSize: text.body.size, fontWeight: '500',
  },
  optionSub: { fontSize: text.caption.size, fontWeight: '500',
    color: th.textSecondary,
    marginTop: 2,
  },
  optionTeams: { fontSize: text.caption.size, fontWeight: '500',
    color: th.textSecondary,
    marginTop: 2,
  },
  optionVs: {
    fontWeight: '400', color: th.textSecondary,
    fontSize: 10,
    marginTop: 1,
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: th.accent,
  },
  footer: {
    paddingHorizontal: spacing.screenH,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: th.border,
  },
  cancelButton: {
    borderWidth: 1,
    borderColor: th.border,
    borderRadius: shape.cta,
    paddingVertical: 15,
    alignItems: 'center',
  },
  cancelButtonText: {
    color: th.textPrimary,
    fontSize: text.actionLarge.size, fontWeight: '800',
  },
});
