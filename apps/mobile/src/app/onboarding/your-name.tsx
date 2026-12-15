import React, { useEffect } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { OnboardingCTA, OnboardingProgressBar } from '@/lib/onboarding/components';
import { useOnboarding, validators } from '@/lib/onboarding/state';
import { useProfile } from '@/hooks/useProfile';
import { useOnboardingColors, useOnboardingStyles, type OnboardingColors } from '@/lib/onboarding/palette';


export default function YourNameScreen() {
  const s = useOnboardingStyles(styles);
  const { t, o } = useOnboardingColors();
  const insets = useSafeAreaInsets();
  const { draft, update } = useOnboarding();
  const { profile } = useProfile();
  const canContinue = validators.yourName(draft);

  // Prefill from the account when it already knows the name. resolveAuthGate
  // routes a SIGNED-IN user through onboarding whenever their profile is
  // incomplete, so someone whose full_name is already set can land here and be
  // asked to type it again.
  //
  // Deliberately prefills rather than skipping the step: skipping changes
  // navigation, and a wrong guess there strands the user on a screen with no
  // way forward. Filling the fields keeps every route reachable and still means
  // nobody retypes what the app already has.
  //
  // Only fills EMPTY fields, and only once anything is present -- it must never
  // overwrite what the user is in the middle of typing, and the create-account
  // step already prefills these from OAuth metadata.
  useEffect(() => {
    const full = profile?.full_name?.trim();
    if (!full) return;
    if (draft.firstName || draft.lastName) return;
    const [first, ...rest] = full.split(/\s+/);
    if (first) update('firstName', first);
    if (rest.length) update('lastName', rest.join(' '));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.full_name]);

  function continueNext() {
    update('firstName', draft.firstName.trim());
    update('lastName', draft.lastName.trim());
    router.push('/onboarding/brings-you-here');
  }

  return (
    <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={[s.root, { paddingTop: insets.top + 8 }]}> 
        <View style={s.header}>
          <TouchableOpacity
            style={s.headerBtn}
            activeOpacity={0.7}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Go back">
            <Ionicons name="chevron-back" size={26} color={t.textPrimary} />
          </TouchableOpacity>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[s.scrollContent, { paddingBottom: 180 + insets.bottom }]}
        >
          <View style={s.formWrap}>
            <View style={s.titleBlock}>
              <Text style={s.title}>{"What's your name?"}</Text>
              <Text style={s.subtitle}>This is how other players will see you.</Text>
            </View>

            <View style={s.field}>
              <Text style={s.label}>First Name</Text>
              <TextInput
                style={s.input}
                placeholder="Enter your first name"
                placeholderTextColor={o.textHint}
                value={draft.firstName}
                onChangeText={v => update('firstName', v)}
                autoCapitalize="words"
                autoComplete="given-name"
                returnKeyType="next"
              />
            </View>

            <View style={s.fieldLast}>
              <Text style={s.label}>Last Name</Text>
              <TextInput
                style={s.input}
                placeholder="Enter your last name"
                placeholderTextColor={o.textHint}
                value={draft.lastName}
                onChangeText={v => update('lastName', v)}
                autoCapitalize="words"
                autoComplete="family-name"
                returnKeyType="done"
                onSubmitEditing={canContinue ? continueNext : undefined}
              />
            </View>
          </View>
        </ScrollView>

        <View style={[s.footer, { paddingBottom: insets.bottom + 16 }]}> 
          <OnboardingProgressBar progress={72} />
          <OnboardingCTA label="Continue" disabled={!canContinue} onPress={continueNext} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = ({ t, o }: OnboardingColors) => StyleSheet.create({
  flex: { flex: 1, backgroundColor: t.backgroundWarm },
  root: { flex: 1, backgroundColor: t.backgroundWarm },
  header: {
    height: 40,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  headerBtn: { width: 36, height: 36, alignItems: 'flex-start', justifyContent: 'center' },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  formWrap: {
    width: '100%',
    paddingBottom: spacing.xxl,
  },
  titleBlock: { alignItems: 'center', marginBottom: spacing.xxxl },
  title: { color: t.textPrimary, fontSize: text.pageTitle.size, fontWeight: '900', lineHeight: 36, textAlign: 'center' },
  subtitle: { color: o.textHint, fontSize: text.body.size, fontWeight: '500', lineHeight: 22, textAlign: 'center', marginTop: spacing.sm },
  field: { marginBottom: spacing.xl },
  fieldLast: { marginBottom: 0 },
  label: { color: o.textLabel, fontSize: text.fieldLabel.size, fontWeight: '800', marginBottom: spacing.sm },
  input: {
    minHeight: 54,
    borderWidth: 1.5,
    borderColor: t.borderWarm,
    borderRadius: shape.cta,
    backgroundColor: o.glassStrong,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    color: t.textPrimary,
    fontSize: text.body.size,
    fontWeight: '500',
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: t.backgroundWarm,
    gap: spacing.md,
  },
});
