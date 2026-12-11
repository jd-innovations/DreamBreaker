import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, KeyboardAvoidingView, Platform,
  ScrollView, ActivityIndicator, Alert, Animated, Easing,
} from 'react-native';
import { resendWithAlert } from '@/components/auth/ResendConfirmation';
import { router, useLocalSearchParams } from 'expo-router';
import { safeReturnTo } from '@shared/deep-link';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as AppleAuthentication from 'expo-apple-authentication';
import { signIn, signInWithGoogle, signInWithApple } from '@/lib/auth';
import { colors, useTheme, type ThemeRoles } from '@/theme';
import { looksLikeEmail } from '@shared/authResend';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { haptics } from '@/lib/haptics';

const INPUT_BG = '#EAF1FF';
const MUTED_BLUE = '#8297C3';

export default function SignInScreen() {
  const insets = useSafeAreaInsets();
  const { scheme, roles } = useTheme();
  const dark = scheme === 'dark';
  const s = useMemo(() => makeStyles(roles, dark), [roles, dark]);
  const placeholderColor = dark ? s.placeholderDark.color : MUTED_BLUE;
  const params = useLocalSearchParams<{ returnTo?: string }>();
  // In-app paths only: an outside URL here would be opened after login (see safeReturnTo).
  const returnTo = safeReturnTo(params.returnTo);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [appleLoading, setAppleLoading] = useState(false);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const ctaScale = useRef(new Animated.Value(1)).current;
  const ctaGlow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    AppleAuthentication.isAvailableAsync().then(setAppleAvailable).catch(() => setAppleAvailable(false));
  }, []);

  useEffect(() => {
    if (loading) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(ctaGlow, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
        Animated.timing(ctaGlow, { toValue: 0, duration: 1300, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [ctaGlow, loading]);

  async function handleSignIn() {
    // The button is never disabled for empty fields (2026-12-11): it stays
    // solid and readable on the photo, and says what's wrong when tapped.
    if (!email.trim() || !password) {
      haptics.error();
      Alert.alert('Missing fields', 'Please enter your email and password.');
      return;
    }
    if (!looksLikeEmail(email)) {
      haptics.error();
      Alert.alert('Check your email', 'Please enter a valid email address.');
      return;
    }
    haptics.medium();
    setLoading(true);
    try {
      await signIn(email.trim().toLowerCase(), password);
      haptics.success();
      // No returnTo -> hand off to the root gate (item 1.1) rather than picking
      // a destination here, so a signed-in user with an incomplete profile is
      // routed to onboarding immediately instead of on their next cold start.
      // An explicit returnTo means the user was mid-way through a protected
      // action, so it still wins.
      router.replace((returnTo ?? '/') as never);
    } catch (e: any) {
      haptics.error();
      // Right password, unconfirmed email: offer a new link (2026-10-02) instead
      // of the server's bare "Email not confirmed". GoTrue only returns this
      // code after the password checks out, so it reveals nothing new.
      if (e?.code === 'email_not_confirmed') {
        const address = email.trim().toLowerCase();
        Alert.alert(
          'Confirm your email first',
          `We sent a confirmation link to ${address}. Open the newest email from us, or get a new link.`,
          [
            { text: 'OK', style: 'cancel' },
            { text: 'Send new link', onPress: () => { void resendWithAlert(address); } },
          ],
        );
        return;
      }
      // An account made with Apple or Google has no password, so the email form
      // always answers invalid_credentials. GoTrue won't say which method an
      // account uses (same code for "no such user"), so the hint is general,
      // with a one-tap way into each provider (2026-11-24: a new Apple signup
      // got stuck here after onboarding).
      if (e?.code === 'invalid_credentials') {
        Alert.alert(
          'Sign in failed',
          "That email and password don't match.\n\nSigned up with Apple or Google? Those accounts have no password. Use that button instead.",
          [
            { text: 'OK', style: 'cancel' },
            ...(appleAvailable ? [{ text: 'Continue with Apple', onPress: () => { void handleAppleSignIn(); } }] : []),
            { text: 'Continue with Google', onPress: () => { void handleGoogleSignIn(); } },
          ],
        );
        return;
      }
      Alert.alert('Sign in failed', e.message ?? 'Please check your credentials and try again.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    haptics.medium();
    setGoogleLoading(true);
    try {
      const session = await signInWithGoogle();
      if (session) {
        haptics.success();
        // Same reasoning as the email path above — let the root gate decide.
        router.replace((returnTo ?? '/') as never);
      }
    } catch (e: any) {
      haptics.error();
      Alert.alert('Sign in failed', e.message ?? 'Something went wrong. Please try again.');
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleAppleSignIn() {
    haptics.medium();
    setAppleLoading(true);
    try {
      const session = await signInWithApple();
      if (session) {
        haptics.success();
        // Same reasoning as the email path above — let the root gate decide.
        router.replace((returnTo ?? '/') as never);
      }
      // session === null means the user cancelled -- no haptic, no alert,
      // stay on this screen (Phase 7 Step 15).
    } catch (e: any) {
      haptics.error();
      Alert.alert('Sign in failed', e.message ?? 'Something went wrong. Please try again.');
    } finally {
      setAppleLoading(false);
    }
  }

  function pressIn() {
    if (loading) return;
    Animated.spring(ctaScale, { toValue: 0.975, friction: 7, tension: 180, useNativeDriver: true }).start();
  }

  function pressOut() {
    Animated.spring(ctaScale, { toValue: 1, friction: 6, tension: 160, useNativeDriver: true }).start();
  }

  const glowOpacity = ctaGlow.interpolate({ inputRange: [0, 1], outputRange: [0.14, 0.36] });
  const glowScale = ctaGlow.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1.035] });

  return (
    <KeyboardAvoidingView
      style={s.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={[s.container, { paddingTop: insets.top + 28, paddingBottom: insets.bottom + 20 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Equal flexible space above the form and above the footer centres
            the form; on a short screen both shrink to nothing and the form
            starts at the top, scrolling as before. */}
        <View style={s.spacer} />
        <View style={s.content}>
          <View style={s.heroBlock}>
            <Text style={s.heading}>Welcome back</Text>
            <Text style={s.sub}>Sign in to your account</Text>
          </View>

          <View style={s.form}>
            <View style={s.field}>
              <Text style={s.label}>Email</Text>
              <TextInput
                style={s.input}
                value={email}
                onChangeText={setEmail}
                placeholder="you@email.com"
                placeholderTextColor={placeholderColor}
                autoCapitalize="none"
                keyboardType="email-address"
                autoComplete="email"
                returnKeyType="next"
              />
            </View>

            <View style={s.field}>
              <Text style={s.label}>Password</Text>
              <View style={s.inputRow}>
                <TextInput
                  style={[s.input, s.inputFlex]}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Password"
                  placeholderTextColor={placeholderColor}
                  secureTextEntry={!showPassword}
                  autoComplete="password"
                  returnKeyType="done"
                  onSubmitEditing={handleSignIn}
                />
                <TouchableOpacity
                  style={s.eyeBtn}
                  onPress={() => setShowPassword(v => !v)}
                  activeOpacity={0.7}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={21} color={placeholderColor} />
                </TouchableOpacity>
              </View>
            </View>

            <TouchableOpacity style={s.forgotBtn} onPress={() => router.push('/forgot-password')} activeOpacity={0.7}>
              <Text style={s.forgotText}>Forgot password?</Text>
            </TouchableOpacity>
          </View>

          <Animated.View style={[s.ctaWrap, { transform: [{ scale: ctaScale }] }]}> 
            {!loading && <Animated.View pointerEvents="none" style={[s.ctaGlow, { opacity: glowOpacity, transform: [{ scale: glowScale }] }]} />}
            <TouchableOpacity
              style={[s.btn, loading && s.btnLoading]}
              onPress={handleSignIn}
              onPressIn={pressIn}
              onPressOut={pressOut}
              disabled={loading}
              activeOpacity={0.92}
            >
              {loading
                ? <ActivityIndicator color={colors.navy} />
                : <Text style={s.btnText}>Sign In</Text>}
            </TouchableOpacity>
          </Animated.View>

          <View style={s.divider}>
            <View style={s.dividerLine} />
            <Text style={s.dividerText}>or</Text>
            <View style={s.dividerLine} />
          </View>

          {appleAvailable && (
            appleLoading ? (
              <View style={[s.googleBtn, s.btnLoading]}>
                <ActivityIndicator color={colors.navy} />
              </View>
            ) : (
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
                buttonStyle={dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                cornerRadius={shape.card}
                style={s.appleBtn}
                onPress={handleAppleSignIn}
              />
            )
          )}

          <TouchableOpacity
            style={[s.googleBtn, googleLoading && s.btnLoading]}
            onPress={handleGoogleSignIn}
            disabled={loading || googleLoading}
            activeOpacity={0.85}
          >
            {googleLoading ? (
              <ActivityIndicator color={s.googleBtnText.color} />
            ) : (
              <View style={s.googleBtnContent}>
                <Ionicons name="logo-google" size={20} color="#4285F4" />
                <Text style={s.googleBtnText}>Continue with Google</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
        <View style={s.spacer} />

          {/* Onboarding, not /sign-up. That screen asks Full name, then creates
              a profile with ONLY a name -- which cannot satisfy
              isProfileCompleteForEntry (it wants a name AND a rating, and only
              onboarding collects a rating). resolveAuthGate then pushes the
              user straight into onboarding, which asks for the name a second
              time. Sending them there directly asks once. */}
          <TouchableOpacity style={s.linkBtn} onPress={() => router.push({ pathname: '/onboarding/welcome', params: returnTo ? { returnTo } : {} })} activeOpacity={0.7}>
            <Text style={s.linkText}>{"Don't have an account?"} <Text style={s.linkAccent}>Create one</Text></Text>
          </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// Over the photo (see AuthBackground): text from the theme roles, secondary
// text as primary at reduced opacity because textSecondary is too faint on the
// tinted photo.
const makeStyles = (r: ThemeRoles, dark: boolean) => StyleSheet.create({
  flex: { flex: 1, backgroundColor: 'transparent' },
  container: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  spacer: { flexGrow: 1, flexShrink: 1, minHeight: 0 },
  placeholderDark: { color: r.textSecondary },
  content: {
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
  },

  heroBlock: {
    alignItems: 'center',
    marginBottom: 30,
  },
  heading: {
    color: r.textPrimary,
    fontSize: text.pageTitle.size,
    lineHeight: 36,
    fontWeight: '900',
    textAlign: 'center',
  },
  sub: {
    color: r.textPrimary,
    opacity: 0.78,
    fontSize: text.body.size, fontWeight: '500',
    lineHeight: 22,
    marginTop: 5,
    textAlign: 'center',
  },

  form: { gap: 18 },
  field: { gap: 8 },
  forgotBtn: { alignSelf: 'flex-end', marginTop: -6 },
  forgotText: { color: colors.gold, fontSize: text.link.size, fontWeight: '700' },
  label: {
    color: r.textPrimary,
    fontSize: text.fieldLabel.size,
    fontWeight: '800',
  },
  input: {
    minHeight: 48,
    backgroundColor: dark ? r.surfaceElevated : INPUT_BG,
    borderWidth: 1,
    borderColor: dark ? r.border : 'rgba(130,151,195,0.18)',
    borderRadius: shape.panel,
    paddingHorizontal: 15,
    color: r.textPrimary,
    fontSize: text.body.size,
    fontWeight: '500',
  },
  inputRow: { position: 'relative', flexDirection: 'row', alignItems: 'center' },
  inputFlex: { flex: 1, paddingRight: 48 },
  eyeBtn: {
    position: 'absolute',
    right: 14,
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },

  ctaWrap: {
    position: 'relative',
    marginTop: 30,
  },
  ctaGlow: {
    position: 'absolute',
    left: 12,
    right: 12,
    top: 5,
    bottom: -7,
    borderRadius: shape.cta,
    backgroundColor: colors.gold,
    shadowColor: colors.gold,
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
    elevation: 7,
  },
  btn: {
    minHeight: 54,
    backgroundColor: colors.gold,
    borderRadius: shape.cta,
    borderWidth: 2,
    borderColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.navy,
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  btnLoading: { opacity: 0.78 },
  btnText: {
    color: colors.navy,
    fontSize: text.actionLarge.size,
    fontWeight: '800',
  },

  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 30,
    marginBottom: 26,
  },
  // Stronger than the old #E4E9F4 hairline, which vanished on the photo.
  dividerLine: { flex: 1, height: 1, backgroundColor: r.textMuted },
  dividerText: { color: r.textPrimary, opacity: 0.78, fontSize: text.controlLabel.size, fontWeight: '700' },

  appleBtn: {
    height: 54,
    width: '100%',
    marginBottom: 14,
  },
  googleBtn: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: dark ? r.border : '#E7DED0',
    borderRadius: shape.card,
    backgroundColor: dark ? r.surface : 'rgba(255,255,255,0.86)',
    marginBottom: 20,
  },
  googleBtnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  googleBtnText: { color: r.textPrimary, fontSize: text.actionLarge.size, fontWeight: '800' },

  // White in both themes, over the bottom of the photo (the light tint shades
  // it there for exactly this); the shadow keeps it legible on bright spots.
  linkBtn: { alignItems: 'center', paddingTop: 12 },
  linkText: {
    color: colors.white, fontSize: text.link.size, fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6,
  },
  linkAccent: { color: colors.white, fontWeight: '900', textDecorationLine: 'underline' },
});
