// Where a signup-confirmation link lands ON THE PHONE.
//
// Deliberately at /auth/confirm, mirroring the WEB route of the same path. That
// is not cosmetic: iOS opens the app for a universal link only when the path is
// listed in the domain's apple-app-site-association file, and the app must have
// a route at that exact path or the user lands on a blank screen with
// force-quit as the only way out (see that file's own history). One path, two
// implementations -- web/src/app/auth/confirm for anyone without the app
// installed, this for anyone with it.
//
// signUp() used to point emailRedirectTo at the WEB /auth/confirm route, so
// confirming a mobile signup opened Safari: the session ended up in the phone's
// browser rather than the app, and the user had to switch back and sign in by
// hand. Before that it pointed nowhere at all and the token was never redeemed,
// so the account could not be confirmed on mobile in the first place
// (f541d0e / 20260909235500).
//
// Structure deliberately mirrors auth/reset.tsx, the app's other
// email-link screen: Linking.useLinkingURL() for the incoming url, an
// `attempted` ref so a re-render cannot redeem the same single-use token twice,
// and three explicit states rather than a spinner that can hang forever.
//
// On success it routes to "/" rather than to the app or onboarding directly --
// resolveAuthGate() owns that decision, and duplicating it here is how the two
// drift apart.

import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import { router } from 'expo-router';
import * as Linking from 'expo-linking';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { completeEmailConfirmation, describeAuthLink } from '@/lib/auth';
import { ResendConfirmation } from '@/components/auth/ResendConfirmation';
import { spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
import { radius as shape, text } from '@shared/tokens';

type Status = 'verifying' | 'confirmed' | 'invalid';

export default function ConfirmEmailScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const url = Linking.useLinkingURL();
  const [status, setStatus] = useState<Status>('verifying');
  // What the link actually carried, shown on failure. A generic "didn't work"
  // gives the same answer for an expired token, a shape this app cannot redeem,
  // and a GoTrue rejection -- three different problems. Names only, never
  // values: an implicit link carries a live access token.
  const [detail, setDetail] = useState<string | null>(null);
  const attempted = useRef(false);

  useEffect(() => {
    if (!url || attempted.current) return;
    attempted.current = true;
    (async () => {
      try {
        const session = await completeEmailConfirmation(url);
        if (!session) setDetail(`Link carried: ${describeAuthLink(url)}`);
        setStatus(session ? 'confirmed' : 'invalid');
      } catch (err) {
        setDetail(err instanceof Error ? err.message : describeAuthLink(url));
        setStatus('invalid');
      }
    })();
  }, [url]);

  if (status === 'verifying') {
    return (
      <View style={s.center}>
        <StatusBar style={statusBarStyle} />
        <ActivityIndicator size="large" color={th.accent} />
        <Text style={s.body}>Confirming your email…</Text>
      </View>
    );
  }

  if (status === 'confirmed') {
    return (
      <View style={s.center}>
        <StatusBar style={statusBarStyle} />
        <Ionicons name="checkmark-circle" size={56} color={th.success} />
        <Text style={s.title}>Email confirmed</Text>
        <Text style={s.body}>You&apos;re all set. Let&apos;s get you playing.</Text>
        <TouchableOpacity style={s.cta} activeOpacity={0.85} onPress={() => router.replace('/')}>
          <Text style={s.ctaText}>Continue</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Failure (2026-10-02): a way forward instead of a dead end. The usual causes
  // are a link already used, an expired one, or an older email for another
  // account in the same mail thread — a fresh link fixes all three.
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={s.center} keyboardShouldPersistTaps="handled">
        <StatusBar style={statusBarStyle} />
        <Ionicons name="alert-circle-outline" size={56} color={th.textSecondary} />
        <Text style={s.title}>This link didn&apos;t work</Text>
        <Text style={s.body}>
          It may have been used already, expired, or come from an older email. Get a new link
          below, or sign in if your email is already confirmed.
        </Text>
        <ResendConfirmation />
        <TouchableOpacity onPress={() => router.push('/auth/code' as never)} activeOpacity={0.7} accessibilityRole="button">
          <Text style={s.codeLink}>Have a code from the email? Enter it instead</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.cta} activeOpacity={0.85} onPress={() => router.replace('/sign-in')}>
          <Text style={s.ctaText}>Go to Sign In</Text>
        </TouchableOpacity>
        {!!detail && <Text style={s.detail}>{detail}</Text>}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  center: {
    flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xl,
    backgroundColor: th.surface, paddingHorizontal: spacing.xl, gap: spacing.md,
  },
  title: {
    color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800', textAlign: 'center',
  },
  body: {
    color: th.textSecondary, fontSize: text.body.size, fontWeight: '500',
    lineHeight: 20, textAlign: 'center',
  },
  cta: {
    marginTop: spacing.md, borderRadius: shape.cta,
    backgroundColor: th.accent, paddingHorizontal: spacing.xl, paddingVertical: spacing.md,
    minWidth: 200, alignItems: 'center',
  },
  ctaText: { color: th.onAccent, fontSize: text.action.size, fontWeight: '800' },
  codeLink: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '700', textAlign: 'center', marginTop: spacing.sm },
  detail: {
    color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500',
    textAlign: 'center', marginTop: spacing.md, opacity: 0.8,
  },
});
