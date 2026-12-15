import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { gradients, spacing } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { OnboardingCTA, OnboardingProgressBar, selectWithHaptic } from '@/lib/onboarding/components';
import { useOnboarding, validators } from '@/lib/onboarding/state';
import { SELF_RATING_OPTIONS } from '@/lib/onboarding/mockData';
import { DateOfBirthField } from '@/lib/onboarding/DateOfBirthField';
import { useOnboardingColors, useOnboardingStyles, type OnboardingColors } from '@/lib/onboarding/palette';

// Screen 2 - Profile setup defaults. These pre-selected choices keep onboarding
// lightweight while still letting players tune their matching profile up front.
export default function SelfRatingScreen() {
  const s = useOnboardingStyles(styles);
  const { t } = useOnboardingColors();
  const insets = useSafeAreaInsets();
  const { draft, update } = useOnboarding();
  const canContinue = validators.selfRating(draft);

  return (
    <LinearGradient colors={gradients.appLight} style={s.root}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.scrollContent, { paddingTop: insets.top + 24, paddingBottom: 180 + insets.bottom }]}
      >
        <View style={s.titleBlock}>
          <Text style={s.title}>Lets Set Up Your Profile</Text>
          <Text style={s.subtitle}>we have pre-selected few settings to get you started</Text>
        </View>

        <Section title="Skill Level">
          <View style={s.chipGrid}>
            {SELF_RATING_OPTIONS.map(opt => (
              <SetupChip
                key={opt.key}
                label={opt.label}
                selected={draft.selfRating === opt.key}
                onPress={() => update('selfRating', opt.key)}
              />
            ))}
          </View>
        </Section>

        <Section title="Date of Birth">
          <DateOfBirthField value={draft.dateOfBirth} onChange={iso => update('dateOfBirth', iso)} />
          <View style={s.noteRow}>
            <Ionicons name="lock-closed-outline" size={14} color={t.textSecondary} />
            <Text style={s.noteText}>Only you can see your birthday.</Text>
          </View>
        </Section>
      </ScrollView>

      <View style={[s.footer, { paddingBottom: insets.bottom + 16 }]}>
        <OnboardingProgressBar progress={18} />
        <OnboardingCTA label="Continue" disabled={!canContinue} onPress={() => router.push('/onboarding/gender')} />
      </View>
    </LinearGradient>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const s = useOnboardingStyles(styles);
  return (
    <View style={s.section}>
      <Text style={s.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function SetupChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const s = useOnboardingStyles(styles);
  return (
    <TouchableOpacity
      style={[s.chip, selected && s.chipSelected]}
      onPress={() => selectWithHaptic(selected, onPress)}
      activeOpacity={0.75}
    >
      <Text style={[s.chipText, selected && s.chipTextSelected]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = ({ t, o }: OnboardingColors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: t.surface },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.xxl,
    justifyContent: 'center',
  },
  titleBlock: { marginBottom: spacing.xxxl },
  title: { color: t.textPrimary, fontSize: text.pageTitle.size, fontWeight: '900', lineHeight: 36, textAlign: 'center' },
  subtitle: { color: o.textHint, fontSize: text.body.size, fontWeight: '500', lineHeight: 22, textAlign: 'center', marginTop: spacing.sm },
  section: { marginBottom: spacing.xxxl },
  sectionTitle: { color: t.textPrimary, fontSize: text.sectionTitle.size, fontWeight: '900', marginBottom: spacing.md },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.md },
  noteText: { fontSize: text.caption.size, fontWeight: '500', color: t.textSecondary },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    borderWidth: 1.5,
    borderColor: o.lineCool,
    borderRadius: shape.pill,
    backgroundColor: t.surface,
    paddingHorizontal: spacing.lg,
    paddingVertical: 11,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipSelected: { backgroundColor: t.accent, borderColor: t.accent },
  chipText: { color: t.textPrimary, fontSize: text.rowValue.size, fontWeight: '800' },
  chipTextSelected: { color: t.onAccent },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: o.glassStrong,
    gap: spacing.md,
  },
  progressCard: {
    backgroundColor: o.glass,
    borderRadius: 22,
    paddingHorizontal: spacing.xxxl,
    paddingVertical: spacing.lg,
    shadowColor: t.shadow,
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: o.track,
    justifyContent: 'center',
  },
  progressFill: {
    position: 'absolute',
    left: 0,
    width: '18%',
    height: 8,
    borderRadius: 999,
    backgroundColor: t.accent,
  },
  progressKnob: {
    position: 'absolute',
    left: '18%',
    width: 34,
    height: 34,
    marginLeft: -17,
    borderRadius: 17,
    backgroundColor: t.accent,
    borderWidth: 2,
    borderColor: o.markerRing,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressKnobText: { color: o.onGold, fontSize: text.fieldLabel.size, fontWeight: '800', letterSpacing: -1 },
});