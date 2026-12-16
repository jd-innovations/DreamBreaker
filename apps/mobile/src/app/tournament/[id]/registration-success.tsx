import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { PrimaryButton, SecondaryButton, AddToCalendarButton } from '@/components';
import { appLinks } from '@/lib/appLinks';
import { withLink, type CalendarEventInput } from '@/lib/calendarEvents';
import { useSession } from '@/hooks/useSession';
import {
  fetchRegistrationGroup,
  teammatesOf,
  type RegistrationGroup,
} from '@/lib/supabase/registrationGroups';
import { reportSilentFailure } from '@/lib/observability/reportError';


function fmt(cents: number) { return `$${Math.round(cents / 100)}`; }

function Row({ icon, label, value, last }: {
  icon: string; label: string; value: string; last?: boolean;
}) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <>
      <View style={s.row}>
        <Ionicons name={icon as never} size={16} color={th.textSecondary} style={{ marginTop: 1 }} />
        <View style={{ flex: 1 }}>
          <Text style={s.rowLabel}>{label}</Text>
          <Text style={s.rowValue}>{value}</Text>
        </View>
      </View>
      {!last && <View style={s.divider} />}
    </>
  );
}

export default function RegistrationSuccessScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const p = useLocalSearchParams<{
    id: string;
    tournamentName: string;
    divisionName: string;
    divisionLevel: string;
    holdAmountCents: string;
    entryAmountCents: string;
    date: string;
    venue: string;
    city: string;
    state: string;
    partnerName?: string;
    partnerStatus?: string;
    teamGroupId?: string;
    eventDate?: string;
    venueAddress?: string;
    zipCode?: string;
  }>();

  const tournamentName = p.tournamentName ?? 'Tournament';
  const divisionName   = p.divisionName   ?? 'Division';
  const divisionLevel  = p.divisionLevel  ?? '';
  const holdCents      = parseInt(p.holdAmountCents  ?? '0', 10);
  const entryCents     = parseInt(p.entryAmountCents ?? '0', 10);
  const date           = p.date  ?? '—';
  const venue          = p.venue ?? '—';
  const city           = p.city  ?? '';
  const state          = p.state ?? '';
  const partnerName    = p.partnerName   ?? '';
  const partnerStatus  = p.partnerStatus ?? '';
  const balanceCents   = entryCents - holdCents;
  const location       = city ? `${venue}, ${city} ${state}` : venue;

  // Doubles/mixed per-player payments: what just succeeded is THIS player's
  // own entry fee, not the team's. Read the real obligation states rather
  // than assuming the partner is pending — they may already have paid.
  const { user } = useSession();
  const teamGroupId = p.teamGroupId ?? '';
  const [team, setTeam] = useState<RegistrationGroup | null>(null);

  useEffect(() => {
    if (!teamGroupId) return;
    let active = true;
    fetchRegistrationGroup(teamGroupId)
      .then(g => { if (active) setTeam(g); })
      .catch(reportSilentFailure('registration-success:team'));
    return () => { active = false; };
  }, [teamGroupId]);

  const unpaidTeammates = team && user?.id
    ? teammatesOf(team, user.id).filter(m => m.paymentState !== 'paid')
    : [];
  const teamConfirmed = !!team && team.status === 'confirmed';

  // Add to Calendar: same all-day-event design as the tournament detail
  // screen (apps/mobile/src/app/tournament/[id].tsx) -- tournaments only
  // store a calendar date (no time-of-day, no timezone anywhere in the
  // schema), so this is represented as a single-day all-day event rather
  // than guessing a start time. Registration just succeeded, so the CTA is
  // always offered here (no cancelled/past-event gate needed -- you can't
  // be on this screen for a tournament that wasn't open for registration).
  let calendarEvent: CalendarEventInput | null = null;
  if (p.eventDate) {
    const [y, m, d] = p.eventDate.split('-').map(Number);
    const eventDay = new Date(y, (m ?? 1) - 1, d ?? 1);
    const locationLines = [venue, p.venueAddress || undefined, [city, state, p.zipCode].filter(Boolean).join(', ')]
      .filter((part): part is string => !!part);
    calendarEvent = {
      title: tournamentName,
      startDate: eventDay,
      endDate: eventDay,
      allDay: true,
      location: locationLines.join('\n'),
      notes: withLink(`Division: ${divisionName}`, appLinks.tournament(p.id)),
    };
  }

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <StatusBar style={statusBarStyle} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 32 }]}
      >
        {/* ── Hero ── */}
        <View style={s.hero}>
          <View style={s.iconCircle}>
            <Ionicons name="checkmark" size={48} color={th.accent} />
          </View>
          <Text style={s.title}>
            {teamGroupId && !teamConfirmed ? 'Your Payment\nConfirmed' : 'Registration\nComplete!'}
          </Text>
          <Text style={s.subtitle}>
            {teamGroupId && !teamConfirmed ? "Your entry fee is paid for\n" : "You're registered for\n"}
            <Text style={s.subtitleBold}>{tournamentName}</Text>
          </Text>

          <View style={s.statusPill}>
            <Ionicons name="shield-checkmark" size={14} color={th.success} />
            <Text style={s.statusText}>
              {teamGroupId && !teamConfirmed ? 'You’re Paid' : 'Registered'}
            </Text>
          </View>
        </View>

        {/* ── Team payment state ──
            Each player on a doubles/mixed team pays their own entry fee, so
            this never claims the team is set while a partner still owes. */}
        {!!teamGroupId && unpaidTeammates.length > 0 && (
          <View style={s.reminder}>
            <Ionicons name="hourglass-outline" size={16} color={th.accent} style={{ flexShrink: 0, marginTop: 1 }} />
            <Text style={s.reminderText}>
              {`${unpaidTeammates.map(m => m.name || 'Your partner').join(' and ')} still ${
                unpaidTeammates.length > 1 ? 'owe' : 'owes'
              } ${fmt(unpaidTeammates[0].amountDueCents)}. Your team isn't confirmed until every player has paid — we've sent them a reminder.`}
            </Text>
          </View>
        )}
        {!!teamGroupId && teamConfirmed && (
          <View style={s.reminder}>
            <Ionicons name="people-outline" size={16} color={th.success} style={{ flexShrink: 0, marginTop: 1 }} />
            <Text style={s.reminderText}>Both players have paid — your team is confirmed.</Text>
          </View>
        )}

        {/* ── Registration summary ── */}
        <View style={s.card}>
          <Text style={s.cardTitle}>{tournamentName}</Text>
          <View style={s.divider} />
          <Row icon="trophy-outline"   label="Division"      value={`${divisionName}  •  ${divisionLevel}`} />
          <View style={s.divider} />
          <Row icon="calendar-outline" label="Date"          value={date} />
          <View style={s.divider} />
          <Row icon="location-outline" label="Venue"         value={location} />
          <View style={s.divider} />
          <Row icon="cash-outline"     label="Deposit Paid"  value={fmt(holdCents)} />
          <View style={s.divider} />
          <Row
            icon="card-outline"
            label="Balance Due"
            value={balanceCents > 0 ? fmt(balanceCents) : 'Paid in Full'}
            last={partnerStatus !== 'selected' && partnerStatus !== 'choose_later'}
          />
          {partnerStatus === 'selected' && !!partnerName && (
            <>
              <View style={s.divider} />
              <Row icon="person-outline" label="Partner" value={partnerName} last />
            </>
          )}
          {partnerStatus === 'choose_later' && (
            <>
              <View style={s.divider} />
              <Row icon="time-outline" label="Partner" value="Choose Later" last />
            </>
          )}
        </View>

        {/* ── Balance reminder ── */}
        {balanceCents > 0 && (
          <View style={s.reminder}>
            <Ionicons name="time-outline" size={16} color={th.accent} style={{ flexShrink: 0, marginTop: 1 }} />
            <Text style={s.reminderText}>
              Your {fmt(balanceCents)} balance is due before the registration deadline. We'll send a reminder.
            </Text>
          </View>
        )}

        {/* ── CTAs ── */}
        <PrimaryButton
          label="View My Tournaments"
          onPress={() => router.replace('/my-tournaments' as never)}
          style={{ marginBottom: 12 }}
        />
        {calendarEvent && (
          <AddToCalendarButton event={calendarEvent} style={{ marginBottom: 12 }} />
        )}
        <SecondaryButton
          label="Back to Tournament"
          onPress={() => router.replace(`/tournament/${p.id}` as never)}
          style={{ marginBottom: 12 }}
        />
        <SecondaryButton
          label="Browse More Tournaments"
          onPress={() => router.replace('/(tabs)/tournaments' as never)}
        />
      </ScrollView>
    </View>
  );
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.surface },
  scroll: { paddingHorizontal: 24, paddingTop: 40, alignItems: 'stretch' },

  hero: { alignItems: 'center', marginBottom: 32 },
  iconCircle: {
    width: 100, height: 100, borderRadius: 50,
    backgroundColor: th.accentBg,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 20,
    shadowColor: th.accent, shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22, shadowRadius: 16, elevation: 8,
  },
  title: {
    color: th.textPrimary, fontSize: text.pageTitle.size, fontWeight: '900', letterSpacing: 0.2,
    marginBottom: 10, textAlign: 'center', lineHeight: 36,
  },
  subtitle: { color: th.textSecondary, fontSize: text.body.size, fontWeight: '500', textAlign: 'center', lineHeight: 24, marginBottom: 14 },
  subtitleBold: { color: th.textPrimary, fontWeight: '800' },
  statusPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: th.successBg, borderRadius: shape.pill,
    paddingHorizontal: 14, paddingVertical: 6,
  },
  statusText: { color: th.success, fontSize: text.chipValue.size, fontWeight: '800' },

  card: {
    borderWidth: 1, borderColor: th.border, borderRadius: shape.card,
    backgroundColor: th.surface, marginBottom: 16, overflow: 'hidden',
  },
  cardTitle: {
    color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800',
    paddingHorizontal: 16, paddingVertical: 14,
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: th.border },

  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingHorizontal: 16, paddingVertical: 13 },
  rowLabel: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginBottom: 2 },
  rowValue: { color: th.textPrimary,    fontSize: text.rowValue.size, fontWeight: '800' },

  reminder: {
    flexDirection: 'row', gap: 10, alignItems: 'flex-start',
    backgroundColor: th.accentSurface, borderWidth: 1, borderColor: th.accentBorder,
    borderRadius: shape.card, padding: 14, marginBottom: 28,
  },
  reminderText: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 19, flex: 1 },
});
