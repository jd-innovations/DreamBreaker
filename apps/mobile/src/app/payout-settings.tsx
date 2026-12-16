import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect } from 'expo-router';
import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { goBack } from '@/lib/navigation';
import { useProfile } from '@/hooks/useProfile';
import { notifyProfileUpdated } from '@/lib/profileEvents';
import { useSupportContext } from '@/lib/support/supportContext';
import { startConnectOnboarding, connectErrorMessage, type ConnectRole } from '@/lib/payments/connectOnboarding';
import { isOnlineNow } from '@/lib/network';
import { fetchCoachEarnings, formatCents, type CoachEarnings } from '@/lib/coach/earnings';

// Stripe Connect payouts.
//
// Until now the app had no Connect flow for any role. Four places — the coach
// dashboard twice, and the entry-fee validation in both create-tournament and
// tournament/[id]/edit — told people to "connect Stripe payouts on the
// Pickleball App website", linked nowhere, and named a coach-facing web page
// that does not exist. This screen is the one place that owns it; all four now
// point here.
//
// Role-generic: one Express account per person, whichever hat they wear. A
// director who is also a coach onboards once.


export default function PayoutSettingsScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { profile, loading } = useProfile();
  const [starting, setStarting] = useState(false);
  const [earnings, setEarnings] = useState<CoachEarnings | null>(null);

  // Re-read on focus: a sale can land while this screen sits open, and a stale
  // balance is the one number here nobody would forgive being wrong.
  useFocusEffect(useCallback(() => {
    if (!profile?.id || !profile.is_coach) { setEarnings(null); return; }
    let active = true;
    fetchCoachEarnings(profile.id)
      .then(e => { if (active) setEarnings(e); })
      .catch(() => { if (active) setEarnings(null); });
    return () => { active = false; };
  }, [profile?.id, profile?.is_coach]));

  useSupportContext({ feature: 'payouts' });

  // useProfile reloads on navigation focus, which is not enough here: the
  // Stripe browser is an overlay, so this screen never loses focus and the
  // hook never re-fires on return. notifyProfileUpdated() is the hook's own
  // invalidation channel — the same one profile edits use.

  const isCoach = !!profile?.is_coach;
  const isDirector = !!profile?.is_director;
  const onboarded = !!profile?.stripe_connect_onboarded_at;
  const restricted = profile?.coach_status === 'restricted';

  async function handleConnect() {
    // Whichever role the account actually holds. Director takes precedence
    // only because its eligibility check is the stricter of the two — a
    // director who is also a coach passes either way, and both roles share
    // one Express account regardless.
    const role: ConnectRole = isDirector ? 'director' : 'coach';

    setStarting(true);
    try {
      if (!(await isOnlineNow())) {
        Alert.alert('Offline', connectErrorMessage('offline'));
        return;
      }
      const result = await startConnectOnboarding(role);
      if (!result.ok) {
        Alert.alert('Could not start setup', connectErrorMessage(result.code));
        return;
      }
      notifyProfileUpdated();
      if (result.completed) {
        // Deliberately not "you're connected": Stripe reviews the submission,
        // and the badge only appears once its webhook confirms the account can
        // take charges. Claiming success here would be the same false-confirm
        // the payment hooks poll to avoid.
        Alert.alert(
          'Setup submitted',
          'Stripe is reviewing your details. Payouts turn on automatically once they approve it — usually within a few minutes.',
        );
      }
    } finally {
      setStarting(false);
    }
  }

  return (
    <View style={s.root}>
      <StatusBar style={statusBarStyle} />
      <View style={[s.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity style={s.back} onPress={() => goBack('/account-settings')} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={24} color={th.textPrimary} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Payouts</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32, gap: 14 }}>
        {loading ? (
          <ActivityIndicator size="large" color={th.accent} style={{ marginTop: 40 }} />
        ) : !isCoach && !isDirector ? (
          <View style={s.card}>
            <Ionicons name="information-circle-outline" size={22} color={th.textSecondary} />
            <Text style={s.cardText}>
              Payouts are for coaches and tournament directors. Turn on Coach Mode, or apply to be a
              director, to set up payments.
            </Text>
          </View>
        ) : (
          <>
            {earnings && earnings.lessonsSold > 0 && (
              <View style={s.earningsCard}>
                <Text style={s.earningsLabel}>You&rsquo;ve earned</Text>
                <Text style={s.earningsAmount}>{formatCents(earnings.netCents)}</Text>
                <Text style={s.earningsSub}>
                  from {earnings.lessonsSold} {earnings.lessonsSold === 1 ? 'lesson' : 'lessons'} sold
                </Text>

                <View style={s.breakdown}>
                  <View style={s.breakdownRow}>
                    <Text style={s.breakdownLabel}>Players paid</Text>
                    <Text style={s.breakdownValue}>{formatCents(earnings.grossCents)}</Text>
                  </View>
                  <View style={s.breakdownRow}>
                    <Text style={s.breakdownLabel}>Platform commission</Text>
                    <Text style={s.breakdownValue}>-{formatCents(earnings.commissionCents)}</Text>
                  </View>
                  <View style={[s.breakdownRow, s.breakdownTotal]}>
                    <Text style={s.breakdownTotalLabel}>Your earnings</Text>
                    <Text style={s.breakdownTotalValue}>{formatCents(earnings.netCents)}</Text>
                  </View>
                </View>

                {/* Says plainly that nothing has moved. Calling this "available
                    to withdraw" would promise a payout run that does not exist
                    yet, and the first coach to tap a Withdraw button that did
                    nothing would stop trusting the number entirely. */}
                <Text style={s.earningsNote}>
                  {onboarded
                    ? 'Automatic payouts are not switched on yet. Your earnings are recorded and will be paid once they are.'
                    : 'Connect a payout account below so this can be paid to you.'}
                </Text>
              </View>
            )}

            <View style={[
              s.statusCard,
              onboarded ? s.statusOk : restricted ? s.statusBad : s.statusPending,
            ]}>
              <Ionicons
                name={onboarded ? 'checkmark-circle' : restricted ? 'alert-circle' : 'time-outline'}
                size={22}
                color={onboarded ? th.success : restricted ? th.danger : th.accent}
              />
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={s.statusTitle}>
                  {onboarded ? 'Payouts active' : restricted ? 'Action needed' : 'Payouts not set up'}
                </Text>
                <Text style={s.statusBody}>
                  {onboarded
                    ? 'Your Stripe account is connected and can receive payouts.'
                    : restricted
                      ? 'Stripe needs more information before you can be paid. Reconnect to finish.'
                      : 'Connect a Stripe account to receive money from lessons and tournament entries.'}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={[s.connectBtn, starting && s.connectBtnDisabled]}
              activeOpacity={0.85}
              disabled={starting}
              onPress={handleConnect}
            >
              {starting
                ? <ActivityIndicator size="small" color={th.onPrimary} />
                : (
                  <>
                    <Ionicons name="link-outline" size={18} color={th.onPrimary} />
                    <Text style={s.connectBtnText}>
                      {onboarded ? 'Manage Payout Account' : restricted ? 'Reconnect Stripe' : 'Connect Stripe'}
                    </Text>
                  </>
                )}
            </TouchableOpacity>

            <Text style={s.note}>
              Stripe handles the details and collects your identity and bank information directly —
              we never see or store them. Opens in your browser.
            </Text>

            {!onboarded && (
              <View style={s.card}>
                <Ionicons name="lock-closed-outline" size={20} color={th.textSecondary} />
                <Text style={s.cardText}>
                  {isDirector && isCoach
                    ? 'Until this is set up you cannot charge a tournament entry fee or be paid for lessons.'
                    : isDirector
                      ? 'Until this is set up you cannot charge a tournament entry fee.'
                      : 'Until this is set up you cannot be paid for lessons.'}
                </Text>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingBottom: 12, backgroundColor: th.surface,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },

  earningsCard: {
    alignItems: 'center', gap: 2, padding: 20,
    backgroundColor: th.surface, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.border,
  },
  earningsLabel: { color: th.textSecondary, fontSize: text.fieldLabel.size, fontWeight: '800' },
  earningsAmount: { color: th.textPrimary, fontSize: 38, fontWeight: '900', letterSpacing: -0.5 },
  earningsSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  breakdown: {
    alignSelf: 'stretch', marginTop: 16, gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: th.border, paddingTop: 14,
  },
  breakdownRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  breakdownLabel: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  breakdownValue: { color: th.textPrimary, fontSize: text.fieldLabel.size, fontWeight: '800' },
  breakdownTotal: {
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: th.border,
    paddingTop: 8, marginTop: 2,
  },
  breakdownTotalLabel: { color: th.textPrimary, fontSize: text.rowValue.size, fontWeight: '800' },
  breakdownTotalValue: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500' },
  earningsNote: { color: th.textSecondary, fontSize: 11, lineHeight: 17, textAlign: 'center', marginTop: 14 },

  statusCard: {
    flexDirection: 'row', gap: 12, padding: 16,
    borderRadius: shape.card, borderWidth: 1,
  },
  statusOk: { backgroundColor: th.successBg, borderColor: 'rgba(34,197,94,0.30)' },
  statusPending: { backgroundColor: th.accentBg,    borderColor: th.accentBorder },
  statusBad: { backgroundColor: th.dangerBg,  borderColor: 'rgba(239,68,68,0.30)' },
  statusTitle: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500' },
  statusBody: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 19 },

  connectBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: th.primary, borderRadius: shape.cta, paddingVertical: 15, minHeight: 52,
  },
  connectBtnDisabled: { opacity: 0.5 },
  connectBtnText: { color: th.onPrimary, fontSize: text.actionLarge.size, fontWeight: '800' },

  note: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 18, textAlign: 'center', paddingHorizontal: 8 },

  card: {
    flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 14,
    backgroundColor: th.surface, borderRadius: shape.card, borderWidth: 1, borderColor: th.border,
  },
  cardText: { flex: 1, color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 19 },
});
