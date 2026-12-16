import React, { useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, StyleSheet } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PrimaryButton } from '@/components/PrimaryButton';
import { setRosterSlot, type RosterSlot } from '@/lib/logSessionStore';
import { spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';

type Comparison = 'weaker' | 'similar' | 'stronger';
type Amount = 'slightly' | 'much';

const COMPARISONS: { key: Comparison; icon: keyof typeof Ionicons.glyphMap; label: string | null; color: 'danger' | 'textPrimary' | 'success' }[] = [
  { key: 'weaker', icon: 'arrow-down', label: null, color: 'danger' },
  { key: 'similar', icon: 'swap-horizontal', label: 'Similar', color: 'textPrimary' },
  { key: 'stronger', icon: 'arrow-up', label: null, color: 'success' },
];

function initialsFor(name: string) {
  const trimmed = name.trim();
  if (!trimmed) return '';
  return trimmed.slice(0, 2).toUpperCase();
}

export default function AddPlayerScreen() {
  const styles = useThemedStyles(stylesStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ slot?: RosterSlot; prefillName?: string }>();
  const slot: RosterSlot = params.slot ?? 'partner';
  const [firstName, setFirstName] = useState(params.prefillName ?? '');
  const [comparison, setComparison] = useState<Comparison>('similar');
  const [amount, setAmount] = useState<Amount | null>(null);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar style={statusBarStyle} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.iconBtn} onPress={() => router.back()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={20} color={th.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>Add Player</Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={styles.body}>
        <View style={styles.avatarWrap}>
          <View style={styles.avatar}>
            <Text style={styles.avatarInitials}>{initialsFor(firstName)}</Text>
          </View>
          <TouchableOpacity style={styles.cameraBadge} activeOpacity={0.8}>
            <Ionicons name="camera" size={13} color={th.onPrimary} />
          </TouchableOpacity>
        </View>

        <Text style={styles.fieldLabel}>First name</Text>
        <View style={styles.inputWrap}>
          <TextInput
            style={styles.input}
            value={firstName}
            onChangeText={setFirstName}
            placeholder="e.g. Mike"
            placeholderTextColor={th.textSecondary}
            returnKeyType="done"
          />
        </View>

        <Text style={styles.fieldLabel}>How does this player compare with you today?</Text>
        <View style={styles.comparisonRow}>
          {COMPARISONS.map((option) => {
            const active = comparison === option.key;
            return (
              <TouchableOpacity
                key={option.key}
                style={[styles.comparisonOption, active && styles.comparisonOptionActive]}
                onPress={() => setComparison(option.key)}
                activeOpacity={0.85}
              >
                <Ionicons name={option.icon} size={18} color={th[option.color]} />
                {option.label ? (
                  <Text style={[styles.comparisonLabel, { color: th[option.color] }]}>{option.label}</Text>
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.fieldLabel}>How much? (optional)</Text>
        <View style={styles.amountRow}>
          {(['slightly', 'much'] as Amount[]).map((option) => {
            const active = amount === option;
            return (
              <TouchableOpacity
                key={option}
                style={[styles.amountOption, active && styles.amountOptionActive]}
                onPress={() => setAmount(active ? null : option)}
                activeOpacity={0.85}
              >
                <Text style={[styles.amountLabel, active && styles.amountLabelActive]}>
                  {option === 'slightly' ? 'Slightly' : 'Much'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        <PrimaryButton
          label="Add Player"
          style={styles.addButton}
          textStyle={styles.addButtonText}
          disabled={!firstName.trim()}
          onPress={() => {
            setRosterSlot(slot, {
              temporary: true,
              name: firstName.trim(),
              avatarUrl: null,
              comparison,
              amount,
            });
            router.back();
          }}
        />
        <View style={styles.noteRow}>
          <Ionicons name="information-circle-outline" size={14} color={th.textSecondary} />
          <Text style={styles.noteText}>You can edit this later.</Text>
        </View>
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
  body: { flex: 1, paddingHorizontal: spacing.screenH, paddingTop: spacing.sm },
  avatarWrap: {
    alignSelf: 'center',
    marginBottom: spacing.lg,
  },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: th.background,
    borderWidth: 1,
    borderColor: th.border,
  },
  avatarInitials: {
    fontWeight: '900', color: th.textSecondary,
    fontSize: 28,
  },
  cameraBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: th.primary,
    borderWidth: 2,
    borderColor: th.surface,
  },
  fieldLabel: { fontSize: text.fieldLabel.size,
    color: th.textSecondary,
    fontWeight: '800',
    marginBottom: spacing.sm,
    marginTop: spacing.md,
  },
  inputWrap: {
    borderWidth: 1,
    borderColor: th.border,
    borderRadius: shape.panel,
    paddingHorizontal: spacing.md,
  },
  input: {
    color: th.textPrimary,
    fontSize: text.body.size, fontWeight: '500',
    paddingVertical: 12,
  },
  comparisonRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  comparisonOption: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderWidth: 1.5,
    borderColor: th.border,
    borderRadius: shape.panel,
    paddingVertical: spacing.md,
  },
  comparisonOptionActive: {
    borderColor: th.accent,
    backgroundColor: th.accentSurface,
  },
  comparisonLabel: {
    fontWeight: '800',
    fontSize: text.chipValue.size,
  },
  amountRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  amountOption: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: th.border,
    borderRadius: shape.panel,
    paddingVertical: spacing.md,
  },
  amountOptionActive: {
    borderColor: th.accent,
    backgroundColor: th.accentSurface,
  },
  amountLabel: {
    color: th.textSecondary,
    fontSize: text.rowTitle.size, fontWeight: '700',
  },
  amountLabelActive: {
    color: th.textPrimary,
  },
  footer: {
    paddingHorizontal: spacing.screenH,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: th.border,
    gap: spacing.sm,
  },
  addButton: {
    backgroundColor: th.accent,
  },
  addButtonText: {
    color: th.onAccent,
  },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  noteText: { fontSize: text.caption.size, fontWeight: '500',
    color: th.textSecondary,
  },
});
