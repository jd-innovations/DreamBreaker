import React, { useState } from 'react';
import {
  Alert,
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
import { OnboardingCTA } from '@/lib/onboarding/components';
import { useOnboarding, validators } from '@/lib/onboarding/state';
import { MIN_PASSWORD_LENGTH, PASSWORD_PLACEHOLDER, isPasswordLongEnough } from '@/lib/authPolicy';
import { probeExistingAccount, resendConfirmation, signUp } from '@/lib/auth';
import { draftToProfileFields } from '@/lib/onboarding/finalize';
import { useOnboardingColors, useOnboardingStyles, type OnboardingColors } from '@/lib/onboarding/palette';


/**
 * GoTrue's weak_password carries `reasons` ('length' | 'characters' | 'pwned');
 * say each in plain words instead of the raw server message.
 */
function signUpErrorMessage(e: unknown): string {
  const err = e as { code?: string; message?: string; reasons?: string[] } | null;
  if (err?.code === 'weak_password') {
    const reasons = err.reasons ?? [];
    if (reasons.includes('pwned')) return 'This password has appeared in a data breach. Please choose a different one.';
    if (reasons.includes('characters')) return 'Please make your password stronger: mix letters, numbers and a symbol.';
    return `Your password needs at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (err?.code === 'over_email_send_rate_limit') return 'Too many attempts. Please wait a minute and try again.';
  if (err?.code === 'email_address_invalid') return 'That email address does not look right. Please check it.';
  return err?.message || 'Please check your connection and try again.';
}

export default function EmailAccountScreen() {
  const s = useOnboardingStyles(styles);
  const { t } = useOnboardingColors();
  const insets = useSafeAreaInsets();
  const { draft, update } = useOnboarding();
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const canContinue = validators.emailAccount(draft) && !busy;
  const passwordOk = isPasswordLongEnough(draft.emailPassword);

  // The account is created HERE, not at the end of onboarding (2026-11-24).
  // It used to be created by all-set's "Let's Go!", after a screen that
  // already said "Profile created": a new user left on that screen and had no
  // account at all. Now the account exists from this step, the code is
  // verified on the next screen, and the remaining answers are saved to a
  // signed-in account by finalizeOnboarding()'s session path.
  async function next() {
    if (!canContinue) return;
    const email = draft.profileEmail.trim().toLowerCase();
    update('profileEmail', email);
    setBusy(true);
    try {
      // Never sign up blindly: a repeat signUp() for an unconfirmed account
      // REPLACES its password (see finalizeOnboarding / probeExistingAccount).
      const existing = await probeExistingAccount(email, draft.emailPassword);
      if (existing === 'signed_in') {
        router.push('/onboarding/your-name');
        return;
      }
      if (existing === 'unconfirmed') {
        await resendConfirmation(email);
        router.push({ pathname: '/onboarding/verify-email', params: { email } } as never);
        return;
      }
      // The answers so far (rating, gender, area, court, radius) ride into the
      // account's metadata, so they are kept even if the user stops here.
      await signUp(email, draft.emailPassword, '', draftToProfileFields({ ...draft, profileEmail: email }));
      router.push({ pathname: '/onboarding/verify-email', params: { email } } as never);
    } catch (e: unknown) {
      Alert.alert('Could not create your account', signUpErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={[s.root, { paddingTop: insets.top + 8 }]}> 
        <View style={s.header}>
          <TouchableOpacity
            style={s.backBtn}
            activeOpacity={0.7}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Go back">
            <Ionicons name="chevron-back" size={26} color={t.textPrimary} />
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={s.titleBlock}>
            <Text style={s.title}>Create with email</Text>
            <Text style={s.subtitle}>Add your email and password. We will email you a code to confirm it.</Text>
          </View>

          <View style={s.formCard}>
            <View style={s.field}>
              <Text style={s.label}>Email</Text>
              <View style={s.inputShell}>
                <Ionicons name="mail-outline" size={20} color={t.accent} />
                <TextInput
                  style={s.input}
                  value={draft.profileEmail}
                  // An email never contains whitespace. Android keyboards autocorrect
                  // email fields (iOS does not) and can slip in a space, which kept
                  // Continue disabled with a valid-looking address (2026-12-15).
                  onChangeText={value => update('profileEmail', value.replace(/\s/g, ''))}
                  placeholder="you@email.com"
                  placeholderTextColor={t.textSecondary}
                  autoCapitalize="none"
                  autoCorrect={false}
                  spellCheck={false}
                  keyboardType="email-address"
                  autoComplete="email"
                  returnKeyType="next"
                />
              </View>
            </View>

            <View style={s.fieldLast}>
              <Text style={s.label}>Password</Text>
              <View style={s.inputShell}>
                <Ionicons name="lock-closed-outline" size={20} color={t.accent} />
                <TextInput
                  style={s.input}
                  value={draft.emailPassword}
                  onChangeText={value => update('emailPassword', value)}
                  placeholder={PASSWORD_PLACEHOLDER}
                  placeholderTextColor={t.textSecondary}
                  secureTextEntry={!showPassword}
                  autoComplete="new-password"
                  returnKeyType="done"
                  onSubmitEditing={canContinue ? () => { void next(); } : undefined}
                />
                <TouchableOpacity style={s.eyeBtn} activeOpacity={0.7} onPress={() => setShowPassword(value => !value)}>
                  <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={t.textSecondary} />
                </TouchableOpacity>
              </View>
              {/* Say the rule as they type, so a greyed-out Continue is never a
                  mystery (a new user's suggestion, 2026-11-24). */}
              <View style={s.ruleRow} accessibilityLiveRegion="polite">
                <Ionicons
                  name={passwordOk ? 'checkmark-circle' : 'ellipse-outline'}
                  size={15}
                  color={passwordOk ? t.success : t.textSecondary}
                />
                <Text style={[s.ruleText, passwordOk && { color: t.success }]}>
                  At least {MIN_PASSWORD_LENGTH} characters
                </Text>
              </View>
            </View>
          </View>

          <Text style={s.note}>Your email will be attached to your player profile.</Text>
        </ScrollView>

        <View style={[s.footer, { paddingBottom: insets.bottom + 16 }]}> 
          <OnboardingCTA label={busy ? 'Creating account…' : 'Continue'} disabled={!canContinue} onPress={() => { void next(); }} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = ({ t, o }: OnboardingColors) => StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: t.backgroundWarm,
  },
  root: {
    flex: 1,
    backgroundColor: t.backgroundWarm,
  },
  header: {
    height: 40,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  backBtn: {
    width: 36,
    height: 36,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: 24,
  },
  titleBlock: {
    alignItems: 'center',
    marginBottom: spacing.xl,
  },
  title: {
    color: t.textPrimary,
    fontSize: text.pageTitle.size,
    lineHeight: 36,
    fontWeight: '900',
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  subtitle: {
    color: t.textPrimary,
    fontSize: text.body.size, fontWeight: '500',
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 292,
  },
  formCard: {
    borderWidth: 1,
    borderColor: t.borderWarm,
    borderRadius: shape.card,
    backgroundColor: o.glass,
    padding: spacing.lg,
    shadowColor: t.shadow,
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
  },
  field: {
    marginBottom: spacing.lg,
  },
  fieldLast: {
    marginBottom: 0,
  },
  ruleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, marginLeft: 2 },
  ruleText: { color: t.textSecondary, fontSize: text.caption.size, fontWeight: '600' },
  label: {
    color: t.textPrimary,
    fontSize: text.fieldLabel.size,
    fontWeight: '800',
    marginBottom: spacing.sm,
  },
  inputShell: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: t.borderWarm,
    borderRadius: shape.cta,
    backgroundColor: t.surface,
    paddingHorizontal: spacing.md,
  },
  input: {
    flex: 1,
    color: t.textPrimary,
    fontSize: text.body.size,
    fontWeight: '500',
    paddingVertical: 12,
  },
  eyeBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  note: {
    color: t.textSecondary,
    fontSize: text.caption.size, fontWeight: '500',
    lineHeight: 19,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: t.backgroundWarm,
  },
});
