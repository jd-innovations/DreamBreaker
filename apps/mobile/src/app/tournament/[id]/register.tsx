import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  Alert, Image,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { PrimaryButton, SecondaryButton } from '@/components';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/hooks/useSession';
import { requireAuth } from '@/lib/authGuard';
import { getRegistrationAvailability } from '@/lib/registrationGate';
import { fetchTournamentById } from '@/lib/supabase/tournaments';
import {
  isPlayerRegistered,
  fetchPlayerHolds,
  createRegistration,
} from '@/lib/supabase/registrations';
import { useTournamentEntryPayment } from '@/lib/payments/useTournamentEntryPayment';
import { fetchDivisionsForTournament } from '@/lib/supabase/divisions';
import { balanceDueCents, effectiveEntryFeeCents } from '@/lib/tournamentFees';
import type { Tournament } from '@/lib/tournamentTypes';
import { reportSilentFailure } from '@/lib/observability/reportError';


function fmt(cents: number) { return `$${Math.round(cents / 100)}`; }

type Connection = {
  id: string;
  player: { id: string; name: string; dupr: number; location: string; photoUri?: string };
  connectedAt: string;
};

// Real mutual partner-finder connections, mirroring match/connections.tsx's fetchMatches.
async function fetchRealConnections(uid: string): Promise<Connection[]> {
  const { data: matches } = await supabase
    .from('partner_matches')
    .select('id, user_a, user_b, matched_at')
    .or(`user_a.eq.${uid},user_b.eq.${uid}`)
    .order('matched_at', { ascending: false });

  if (!matches || matches.length === 0) return [];

  const otherIds = matches.map(m => (m.user_a === uid ? m.user_b : m.user_a));
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, full_name, avatar_url, dupr, self_rating, location_city, location_state')
    .in('id', otherIds);

  const profileMap = Object.fromEntries((profiles ?? []).map(p => [p.id, p]));

  return matches
    .map((m): Connection | null => {
      const otherId = m.user_a === uid ? m.user_b : m.user_a;
      const p = profileMap[otherId];
      if (!p) return null;
      return {
        id: m.id,
        player: {
          id: p.id,
          name: p.full_name,
          dupr: p.dupr ?? (p.self_rating ? parseFloat(p.self_rating) : 0),
          location: [p.location_city, p.location_state].filter(Boolean).join(', ') || 'Unknown',
          photoUri: p.avatar_url ?? undefined,
        },
        connectedAt: m.matched_at,
      };
    })
    .filter((c): c is Connection => c !== null);
}

function requiresPartner(divisionName: string): boolean {
  return /doubles|mixed/i.test(divisionName);
}

// Shown when Stripe captured the payment but the webhook hadn't reflected it
// before we stopped waiting. This is NOT a failure — saying so would tell
// someone their card payment failed moments after it succeeded, and push them
// into paying twice. Route them to My Tournaments, where it will appear.
function alertPendingConfirmation() {
  Alert.alert(
    'Payment Received',
    "We're still confirming your registration. Check My Tournaments in a moment — no need to pay again.",
    [{ text: 'OK', onPress: () => router.replace('/my-tournaments' as never) }],
  );
}

type PartnerChoice = 'choose_later' | 'select_connection' | 'find';

// ─── Connection Row ───────────────────────────────────────────────────────────

function ConnectionRow({
  conn,
  selected,
  onPress,
}: {
  conn: Connection;
  selected: boolean;
  onPress: () => void;
}) {
  const cr = useThemedStyles(crStyles);
  return (
    <TouchableOpacity
      style={[cr.row, selected && cr.rowSelected]}
      activeOpacity={0.75}
      onPress={onPress}
    >
      {conn.player.photoUri ? (
        <Image source={{ uri: conn.player.photoUri }} style={cr.avatar} />
      ) : (
        <View style={[cr.avatar, cr.avatarFallback]}>
          <Text style={cr.avatarText}>{conn.player.name.charAt(0)}</Text>
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={cr.name} numberOfLines={1}>{conn.player.name}</Text>
        <Text style={cr.sub}>{conn.player.dupr} DUPR  ·  {conn.player.location}</Text>
      </View>
      <View style={[cr.radio, selected && cr.radioSelected]}>
        {selected && <View style={cr.radioDot} />}
      </View>
    </TouchableOpacity>
  );
}

const crStyles = (th: ThemeRoles) => StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 14, paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: th.border,
  },
  rowSelected: { backgroundColor: th.accentSurface },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  avatarFallback: {
    backgroundColor: th.accentBg, alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: th.textPrimary, fontSize: 16, fontWeight: '800' },
  name: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700', marginBottom: 2 },
  sub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  radio: {
    width: 20, height: 20, borderRadius: 10, flexShrink: 0,
    borderWidth: 2, borderColor: th.border,
    alignItems: 'center', justifyContent: 'center',
  },
  radioSelected: { borderColor: th.textPrimary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: th.primary },
});

// ─── Option Card ─────────────────────────────────────────────────────────────

function OptionCard({
  label,
  sublabel,
  icon,
  selected,
  onPress,
  children,
}: {
  label: string;
  sublabel?: string;
  icon: string;
  selected: boolean;
  onPress: () => void;
  children?: React.ReactNode;
}) {
  const oc = useThemedStyles(ocStyles);
  const { roles: th } = useTheme();
  return (
    <View style={[oc.card, selected && oc.cardSelected]}>
      <TouchableOpacity
        style={oc.row}
        activeOpacity={0.75}
        onPress={onPress}
      >
        <View style={[oc.iconCircle, selected && oc.iconCircleSelected]}>
          <Ionicons name={icon as never} size={18} color={selected ? th.textPrimary : th.textSecondary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[oc.label, selected && oc.labelSelected]}>{label}</Text>
          {!!sublabel && <Text style={oc.sublabel} numberOfLines={1}>{sublabel}</Text>}
        </View>
        <View style={[oc.radio, selected && oc.radioSelected]}>
          {selected && <View style={oc.radioDot} />}
        </View>
      </TouchableOpacity>
      {children}
    </View>
  );
}

const ocStyles = (th: ThemeRoles) => StyleSheet.create({
  card: {
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, marginBottom: 10, overflow: 'hidden',
  },
  cardSelected: { borderColor: th.textPrimary },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 14, paddingVertical: 14,
  },
  iconCircle: {
    width: 36, height: 36, borderRadius: 18, flexShrink: 0,
    backgroundColor: th.background, alignItems: 'center', justifyContent: 'center',
  },
  iconCircleSelected: { backgroundColor: th.accentBg },
  label: { color: th.textSecondary, fontSize: text.rowTitle.size, fontWeight: '700' },
  labelSelected: { color: th.textPrimary },
  sublabel: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 1 },
  radio: {
    width: 20, height: 20, borderRadius: 10, flexShrink: 0,
    borderWidth: 2, borderColor: th.border,
    alignItems: 'center', justifyContent: 'center',
  },
  radioSelected: { borderColor: th.textPrimary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: th.primary },
});

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function TournamentRegisterScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  const { payTournamentEntry, payTournamentBalance, payTournamentTeamEntry } = useTournamentEntryPayment();
  const p = useLocalSearchParams<{
    id: string;
    tournamentName: string;
    divisionId: string;
    divisionName: string;
    divisionLevel: string;
    holdAmountCents: string;
    entryAmountCents: string;
    date: string;
    venue: string;
    city: string;
    state: string;
  }>();

  const tournamentId   = p.id              ?? '';
  const tournamentName = p.tournamentName  ?? 'Tournament';
  const divisionId     = p.divisionId      ?? '';
  const divisionName   = p.divisionName    ?? 'Division';
  const divisionLevel  = p.divisionLevel   ?? '';
  const paramEntryCents = parseInt(p.entryAmountCents ?? '0', 10);
  const date           = p.date  ?? '—';
  const venue          = p.venue ?? '—';
  const city           = p.city  ?? '';
  const state          = p.state ?? '';
  const location       = city ? `${venue}, ${city} ${state}` : venue;

  const partnerRequired = requiresPartner(divisionName);

  // The entry fee arrives as a route param, but this is the last screen before
  // a card is charged, so it is re-resolved from the division itself rather
  // than trusted. A param carrying the tournament base fee for a division that
  // overrides it quoted one price and charged another; a stale 0 would also
  // send a paid division down the free-registration path below.
  const [resolvedEntryCents, setResolvedEntryCents] = useState<number | null>(null);
  const entryCents   = resolvedEntryCents ?? paramEntryCents;

  // The deposit is what this player ACTUALLY paid to hold a spot, so it can
  // only come from their own hold row. The `holdAmountCents` route param is
  // not that: select-division and the tournament detail screen pass the
  // tournament's CONFIGURED hold fee, which exists whether or not the player
  // ever held anything. Subtracting it quoted a $1-deposit tournament's $10
  // entry as "$9 balance due" to a player who had paid nothing, while the
  // entry edge function charged the full $10.
  //
  // Until the hold resolves the deposit is treated as zero rather than
  // optimistically filled from the param: showing the full entry fee and then
  // dropping it is safe, showing a discount and then raising it is the bug.
  const [resolvedHoldCents, setResolvedHoldCents] = useState<number | null>(null);
  const holdCents    = resolvedHoldCents ?? 0;
  const balanceCents = balanceDueCents(entryCents, holdCents);

  const [connections,        setConnections]        = useState<Connection[]>([]);
  const [partnerChoice,      setPartnerChoice]      = useState<PartnerChoice>('choose_later');
  const [selectedConnection, setSelectedConnection] = useState<Connection | null>(null);
  const [agreed,             setAgreed]             = useState(false);
  const [submitting,         setSubmitting]         = useState(false);
  const [fetchedTournament,  setFetchedTournament]  = useState<Tournament | null>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    if (user?.id) {
      fetchRealConnections(user.id).then(conns => { if (active) setConnections(conns); }).catch(reportSilentFailure('register:connections'));
      // Same lookup handleSubmit makes before choosing between the balance and
      // the full-entry charge — read here so the quoted balance and the branch
      // that charges the card agree on whether a deposit exists.
      fetchPlayerHolds(user.id).then(holds => {
        if (!active) return;
        const hold = holds.find(h => h.tournamentId === tournamentId && h.divisionId === divisionId);
        setResolvedHoldCents(hold?.holdAmountCents ?? 0);
      }).catch(() => { if (active) setResolvedHoldCents(0); });
    } else {
      setConnections([]);
      setResolvedHoldCents(0);
    }
    fetchDivisionsForTournament(tournamentId).then(divs => {
      if (!active) return;
      const div = divs.find(d => d.id === divisionId);
      // Resolved against the tournament we may not have loaded yet, so read the
      // base fee from the param as the fallback leg (it is the tournament fee
      // in every caller that doesn't know the division's override).
      setResolvedEntryCents(effectiveEntryFeeCents(div?.entryFeeCents, paramEntryCents));
    }).catch(reportSilentFailure('register:division-fee'));
    fetchTournamentById(tournamentId).then(t => {
      if (!active) return;
      if (t) {
        setFetchedTournament(t);
        const ra = getRegistrationAvailability(t);
        if (!ra.available) {
          Alert.alert('Registration Unavailable', ra.label, [
            { text: 'OK', onPress: () => router.back() },
          ]);
        }
      }
    });
    return () => { active = false; };
  }, [tournamentId, divisionId, paramEntryCents, user?.id]));

  function handleChoicePress(choice: PartnerChoice) {
    setPartnerChoice(choice);
    if (choice !== 'select_connection') setSelectedConnection(null);
    if (choice === 'find') {
      router.push('/(tabs)/finder' as never);
    }
  }

  function handleSubmit() {
    if (!agreed) {
      Alert.alert('Agreement Required', 'Please agree to the tournament policies.');
      return;
    }
    if (fetchedTournament) {
      const ra = getRegistrationAvailability(fetchedTournament);
      if (!ra.available) {
        Alert.alert('Registration Unavailable', ra.label);
        return;
      }
    }
    requireAuth(user?.id, async () => {
      // Never decide "free vs paid" from an unresolved fee — that decision
      // routes between a direct client insert and a real charge.
      if (resolvedEntryCents === null) {
        Alert.alert('One moment', 'Still loading this division’s pricing. Please try again in a second.');
        return;
      }

      setSubmitting(true);
      const alreadyReg = await isPlayerRegistered(tournamentId, user!.id);
      if (alreadyReg) {
        setSubmitting(false);
        Alert.alert('Already Registered', 'You are already registered for this tournament.');
        return;
      }

      const partner = partnerChoice === 'select_connection' ? selectedConnection : null;
      const partnerStatus = !partnerRequired
        ? 'none' as const
        : partnerChoice === 'select_connection' && selectedConnection
          ? 'selected' as const
          : 'choose_later' as const;

      const holds = await fetchPlayerHolds(user!.id);
      const existingHold = holds.find(h => h.tournamentId === tournamentId && h.divisionId === divisionId);

      let success = false;
      let teamGroupId = '';
      if (existingHold) {
        const result = await payTournamentBalance({
          registrationId: existingHold.id,
          tournamentId,
          playerId: user!.id,
          partnerId: partner?.player.id,
        });

        if (!result.ok) {
          setSubmitting(false);
          if (result.reason === 'canceled') return;
          if (result.reason === 'offline') {
            Alert.alert(
              "You're Offline",
              'Connect to the internet and try again. Nothing was charged.',
            );
            return;
          }
          if (result.reason === 'pending_confirmation') {
            alertPendingConfirmation();
            return;
          }
          Alert.alert('Payment Failed', 'We could not complete your balance payment. Please try again.');
          return;
        }
        success = true;
      } else if (resolvedEntryCents === 0) {
        // Genuinely free entry (confirmed against the division, not inferred
        // from a route param) — no payment involved, nothing to confirm.
        const reg = await createRegistration({
          tournamentId,
          divisionId,
          playerId:          user!.id,
          entryFeePaidCents: 0,
          needsPartner:      partnerRequired,
          partnerId:         partner?.player.id,
        });
        success = reg != null;
      } else if (partnerRequired && partner) {
        // Doubles/mixed with a named partner: each player owes their OWN
        // entry fee. This charges the initiating player for their share
        // only and leaves the partner an invite they pay separately — the
        // team is not confirmed until both have paid (see
        // supabase/functions/create-tournament-team-entry-payment-intent).
        const result = await payTournamentTeamEntry({
          tournamentId,
          divisionId,
          playerId:  user!.id,
          partnerId: partner.player.id,
        });

        if (!result.ok) {
          setSubmitting(false);
          if (result.reason === 'canceled') return;
          if (result.reason === 'offline') {
            Alert.alert(
              "You're Offline",
              'Connect to the internet and try again. Nothing was charged.',
            );
            return;
          }
          if (result.reason === 'already_registered') {
            Alert.alert('Already Registered', 'You are already registered for this tournament.');
            return;
          }
          if (result.reason === 'partner_already_registered') {
            Alert.alert(
              'Partner Unavailable',
              `${partner.player.name} is already registered for this tournament. Choose a different partner.`,
            );
            return;
          }
          if (result.reason === 'pending_confirmation') {
            alertPendingConfirmation();
            return;
          }
          Alert.alert('Payment Failed', 'We could not complete your payment. Please try again.');
          return;
        }
        teamGroupId = result.groupId;
        success = true;
      } else {
        // Paid entry: the client never declares payment success itself. It
        // only presents Stripe's PaymentSheet; the registration row is
        // created server-side, only after a webhook-confirmed PaymentIntent
        // (see supabase/functions/create-tournament-entry-payment-intent and
        // web/src/app/api/stripe/webhooks/route.ts).
        const result = await payTournamentEntry({
          tournamentId,
          divisionId,
          playerId:     user!.id,
          needsPartner: partnerRequired,
          partnerId:    partner?.player.id,
        });

        if (!result.ok) {
          setSubmitting(false);
          if (result.reason === 'canceled') return;
          if (result.reason === 'offline') {
            Alert.alert(
              "You're Offline",
              'Connect to the internet and try again. Nothing was charged.',
            );
            return;
          }
          if (result.reason === 'already_registered') {
            Alert.alert('Already Registered', 'You are already registered for this tournament.');
            return;
          }
          if (result.reason === 'pending_confirmation') {
            alertPendingConfirmation();
            return;
          }
          Alert.alert('Payment Failed', 'We could not complete your payment. Please try again.');
          return;
        }
        success = true;
      }

      setSubmitting(false);

      if (!success) {
        Alert.alert('Error', 'Failed to complete registration. Please try again.');
        return;
      }

      router.replace({
        pathname: `/tournament/${tournamentId}/registration-success` as never,
        params: {
          tournamentName,
        divisionName,
        divisionLevel,
        holdAmountCents:  String(holdCents),
        entryAmountCents: String(entryCents),
        date,
        venue,
        city,
        state,
        partnerName:   partner?.player.name ?? '',
        partnerStatus,
        // Set only on the per-player team path. The success screen uses it to
        // say "you're paid, your partner still owes" instead of implying the
        // whole team is in.
        teamGroupId,
        // Add to Calendar needs the raw event date (not the pre-formatted
        // `date` display string above) plus street address -- both already
        // loaded on fetchedTournament, so no extra fetch is needed. Omitted
        // if the tournament somehow hasn't loaded by submit time; the
        // registration-success screen treats a missing eventDate as "no
        // calendar CTA" rather than guessing.
        eventDate:    fetchedTournament?.eventDate ?? '',
        venueAddress: fetchedTournament?.venueAddress ?? '',
        zipCode:      fetchedTournament?.zipCode ?? '',
      },
    } as never);
    });
  }

  return (
    <View style={s.root}>
      <StatusBar style={statusBarStyle} />

      {/* ── Header ── */}
      {/* Safe-area inset on the HEADER, not the root, so the white header
          colour runs to the top of the screen. Pattern from wallet.tsx. */}
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity style={s.backBtn} onPress={() => router.back()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={24} color={th.textPrimary} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Complete Registration</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 32 }]}
      >
        {/* ── Tournament summary ── */}
        <View style={s.summaryCard}>
          <View style={s.summaryLogoCol}>
            <View style={s.summaryLogo}>
              <Ionicons name="trophy-outline" size={22} color={th.accent} />
            </View>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.summaryName}>{tournamentName}</Text>
            <Text style={s.summaryDiv}>{divisionName}  •  {divisionLevel}</Text>
            <View style={s.summaryMeta}>
              <Ionicons name="calendar-outline" size={12} color={th.textSecondary} />
              <Text style={s.summaryMetaText}>{date}</Text>
              <Ionicons name="location-outline" size={12} color={th.textSecondary} />
              <Text style={s.summaryMetaText} numberOfLines={1}>{location}</Text>
            </View>
          </View>
        </View>

        {/* ── Fees ── */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>FEES</Text>
          <View style={s.feesCard}>
            <View style={s.feeRow}>
              <Text style={s.feeLabel}>Entry Fee{partnerRequired ? ' (per player)' : ''}</Text>
              <Text style={s.feeValue}>{fmt(entryCents)}</Text>
            </View>
            {holdCents > 0 && (
              <View style={[s.feeRow, s.feeRowBorder]}>
                <Text style={s.feeLabel}>Deposit Applied</Text>
                <Text style={[s.feeValue, { color: th.success }]}>−{fmt(holdCents)}</Text>
              </View>
            )}
            <View style={[s.feeRow, s.balanceRow]}>
              <Text style={s.balanceLabel}>Balance Due</Text>
              <Text style={s.balanceValue}>{fmt(balanceCents)}</Text>
            </View>
          </View>
          {/* Per-player billing is the single most surprising thing about a
              doubles entry — say it before the card is charged, not after. */}
          {partnerRequired && (
            <Text style={s.feeNote}>
              This is your entry fee only. Your partner pays their own {fmt(entryCents)} separately, and
              your team isn&apos;t confirmed until both of you have paid.
            </Text>
          )}
        </View>

        {/* ── Partner section ── */}
        {partnerRequired && (
          <View style={s.section}>
            <Text style={s.sectionTitle}>PARTNER</Text>

            <OptionCard
              label="No Partner / Choose Later"
              sublabel="You can assign a partner before the deadline"
              icon="time-outline"
              selected={partnerChoice === 'choose_later'}
              onPress={() => handleChoicePress('choose_later')}
            />

            <OptionCard
              label="Select Existing Connection"
              sublabel={
                selectedConnection
                  ? selectedConnection.player.name
                  : 'Choose from your connections'
              }
              icon="people-outline"
              selected={partnerChoice === 'select_connection'}
              onPress={() => handleChoicePress('select_connection')}
            >
              {partnerChoice === 'select_connection' && (
                connections.length > 0 ? (
                  connections.map(conn => (
                    <ConnectionRow
                      key={conn.id}
                      conn={conn}
                      selected={selectedConnection?.id === conn.id}
                      onPress={() => setSelectedConnection(
                        selectedConnection?.id === conn.id ? null : conn,
                      )}
                    />
                  ))
                ) : (
                  <View style={s.emptyConnections}>
                    <Ionicons name="person-add-outline" size={24} color={th.textSecondary} />
                    <Text style={s.emptyConnectionsText}>No accepted connections yet</Text>
                    <SecondaryButton
                      label="Find Partner"
                      onPress={() => router.push('/(tabs)/finder' as never)}
                      style={{ marginTop: 8, alignSelf: 'center' }}
                    />
                  </View>
                )
              )}
            </OptionCard>

            <OptionCard
              label="Find Partner"
              sublabel="Browse and connect with players"
              icon="search-outline"
              selected={partnerChoice === 'find'}
              onPress={() => handleChoicePress('find')}
            />
          </View>
        )}

        {/* ── Agreement ── */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>AGREEMENT</Text>
          <TouchableOpacity
            style={s.agreeRow}
            activeOpacity={0.75}
            onPress={() => setAgreed(v => !v)}
          >
            <View style={[s.checkbox, agreed && s.checkboxChecked]}>
              {agreed && <Ionicons name="checkmark" size={14} color={th.onPrimary} />}
            </View>
            <Text style={s.agreeText}>
              I understand and agree to the tournament policies, including the non-refundable deposit policy and registration deadline.
            </Text>
          </TouchableOpacity>
        </View>

        {/* ── CTA ── */}
        <PrimaryButton
          label={submitting ? 'Registering…' : 'Complete Registration'}
          onPress={handleSubmit}
        />
      </ScrollView>
    </View>
  );
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12, backgroundColor: th.surface,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },

  scroll: { paddingHorizontal: 16, paddingTop: 20 },

  summaryCard: {
    flexDirection: 'row', gap: 12, alignItems: 'flex-start',
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, padding: 14, marginBottom: 20,
  },
  summaryLogoCol: { flexShrink: 0 },
  summaryLogo: {
    width: 48, height: 48, borderRadius: shape.panel,
    backgroundColor: th.accentBg, alignItems: 'center', justifyContent: 'center',
  },
  summaryName: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800', marginBottom: 2 },
  summaryDiv: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginBottom: 6 },
  summaryMeta: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  summaryMetaText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  section: { marginBottom: 20 },
  sectionTitle: { color: th.textPrimary, fontSize: text.sectionLabel.size, fontWeight: '800', letterSpacing: text.sectionLabel.letterSpacing, marginBottom: 10 },

  feesCard: {
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, overflow: 'hidden',
  },
  feeRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 14,
  },
  feeRowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: th.border },
  balanceRow: {
    borderTopWidth: 1, borderTopColor: th.border,
    backgroundColor: th.accentSurface, paddingHorizontal: 16, paddingVertical: 14,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
  },
  feeLabel: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  feeValue: { color: th.textPrimary,    fontSize: text.rowValue.size, fontWeight: '800' },
  balanceLabel: { color: th.textPrimary,    fontSize: text.rowTitle.size, fontWeight: '700' },
  balanceValue: { color: th.textPrimary,    fontSize: text.titleSm.size, fontWeight: '800' },
  feeNote: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 17, marginTop: 8 },

  emptyConnections: {
    alignItems: 'center', paddingVertical: 20, paddingHorizontal: 16,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: th.border,
  },
  emptyConnectionsText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 8, marginBottom: 4 },

  agreeRow: {
    flexDirection: 'row', gap: 12, alignItems: 'flex-start',
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, padding: 16,
  },
  checkbox: {
    width: 22, height: 22, borderRadius: shape.badge, flexShrink: 0,
    borderWidth: 2, borderColor: th.border,
    alignItems: 'center', justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: th.primary, borderColor: th.primary },
  agreeText: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 20, flex: 1 },
});
