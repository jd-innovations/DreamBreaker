import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '@/components/AppIcon';
import { PrimaryButton } from '@/components/PrimaryButton';
import { clearLogSession, setSessionFormat, type SessionFormat } from '@/lib/logSessionStore';
import { spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';

type Format = SessionFormat;

const FORMATS: { key: Format; icon: 'people'; label: string; sub: string }[] = [
  { key: 'doubles', icon: 'people', label: 'Doubles', sub: 'Two vs Two' },
  { key: 'singles', icon: 'people', label: 'Singles', sub: 'One vs One' },
];

export default function ChooseFormatScreen() {
  const styles = useThemedStyles(stylesStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const [format, setFormat] = useState<Format>('doubles');

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar style={statusBarStyle} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={20} color={th.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>Choose Format</Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={styles.body}>
        <Text style={styles.question}>What type of game are you playing?</Text>

        <View style={styles.options}>
          {FORMATS.map((option) => {
            const active = format === option.key;
            return (
              <TouchableOpacity
                key={option.key}
                style={[styles.option, active && styles.optionActive]}
                onPress={() => setFormat(option.key)}
                activeOpacity={0.85}
              >
                <View style={[styles.optionIcon, active && styles.optionIconActive]}>
                  <AppIcon name={option.icon} size={22} color={active ? th.accent : th.textSecondary} />
                </View>
                <View style={styles.optionText}>
                  <Text style={styles.optionLabel}>{option.label}</Text>
                  <Text style={styles.optionSub}>{option.sub}</Text>
                </View>
                {active ? (
                  <View style={styles.checkCircle}>
                    <Ionicons name="checkmark" size={14} color={th.onGold} />
                  </View>
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.noteRow}>
          <Ionicons name="information-circle-outline" size={16} color={th.textSecondary} />
          <Text style={styles.noteText}>You can change this later if needed.</Text>
        </View>
      </View>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        <PrimaryButton
          label="Next"
          style={styles.nextButton}
          textStyle={styles.nextButtonText}
          onPress={() => {
            clearLogSession();
            setSessionFormat(format);
            router.push('/log-session/add-players');
          }}
        />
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
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  title: { color: th.textPrimary, fontSize: text.sectionTitle.size, fontWeight: '900' },
  body: { flex: 1, paddingHorizontal: spacing.screenH, paddingTop: spacing.md },
  question: {
    color: th.textSecondary,
    fontSize: text.body.size, fontWeight: '500',
    marginBottom: spacing.lg,
  },
  options: { gap: spacing.md },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1.5,
    borderColor: th.border,
    borderRadius: shape.card,
    padding: spacing.md,
    backgroundColor: th.surface,
  },
  optionActive: {
    borderColor: th.accent,
    backgroundColor: th.accentSurface,
  },
  optionIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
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
    fontSize: text.actionLarge.size, fontWeight: '800',
  },
  optionSub: { fontSize: text.caption.size, fontWeight: '500',
    color: th.textSecondary,
    marginTop: 2,
  },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: th.accent,
  },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.lg,
  },
  noteText: { fontSize: text.caption.size, fontWeight: '500',
    color: th.textSecondary,
  },
  footer: {
    paddingHorizontal: spacing.screenH,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: th.border,
  },
  nextButton: {
    backgroundColor: th.accent,
  },
  nextButtonText: {
    color: th.onAccent,
  },
});