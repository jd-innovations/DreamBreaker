import React, { useState, useCallback, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator, Image,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { StatusChip } from '@/components';
import { type Tournament } from '@/lib/tournamentTypes';
import { type TournamentMetrics } from '@/lib/directorRegistrationAdapter';
import { useProfile } from '@/hooks/useProfile';
import { fetchDirectorTournaments, fetchDirectorTournamentMetrics } from '@/lib/supabase/tournaments';
import {
  getTournamentStatus,
  getTournamentStatusInfo,
} from '@/lib/tournamentStatus';
import { useSupportContext } from '@/lib/support/supportContext';
import { fetchBracketDivisions } from '@/lib/supabase/brackets';

// ─── Theme alias ──────────────────────────────────────────────────────────────


// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(cents: number) {
  return `$${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

function readAuthAvatarUrl(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== 'object') return null;
  const record = metadata as Record<string, unknown>;
  const value = record.avatar_url ?? record.picture;
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

function pct(n: number, d: number): number {
  return d > 0 ? Math.round((n / d) * 100) : 0;
}

type TournamentGroup = 'active' | 'upcoming' | 'completed' | 'cancelled';

function getGroup(t: Tournament): TournamentGroup {
  const s = getTournamentStatus(t);
  // Checked first, same reasoning as getTournamentStatus itself: cancelled
  // isn't a variant of completed or upcoming. Before getTournamentStatus
  // recognized 'cancelled' at all, a cancelled tournament fell into whichever
  // of the three buckets its (wrong) derived status happened to match —
  // 'upcoming' for one still in the future. There is no CANCELLED summary
  // card, so it is simply excluded from all three counts below rather than
  // miscounted into one.
  if (s === 'cancelled') return 'cancelled';
  if (s === 'completed') return 'completed';
  if (t.status === 'filling_fast' || t.status === 'full' || s === 'registration_closed') return 'active';
  return 'upcoming';
}

// ─── Summary card ─────────────────────────────────────────────────────────────

function SummaryCard({
  label, value, accent, warn,
}: {
  label: string; value: string | number; accent?: boolean; warn?: boolean;
}) {
  const sc = useThemedStyles(scStyles);
  const { roles: th } = useTheme();
  const bg  = accent ? th.accentSurface : warn ? th.dangerBg  : th.surface;
  const bd  = accent ? th.accentBorder : warn ? 'rgba(239,68,68,0.25)' : th.border;
  const col = accent ? th.accent      : warn ? th.danger    : th.textPrimary;
  return (
    <View style={[sc.card, { backgroundColor: bg, borderColor: bd }]}>
      <Text style={[sc.value, { color: col }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={sc.label}>{label}</Text>
    </View>
  );
}

const scStyles = (th: ThemeRoles) => StyleSheet.create({
  card: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderRadius: shape.card,
    paddingVertical: 12, paddingHorizontal: 4, gap: 3, minHeight: 70,
  },
  value: { fontSize: text.cardTitle.size, fontWeight: '800' },
  label: { color: th.textSecondary, fontSize: 9, fontWeight: '700', letterSpacing: 0.5, textAlign: 'center' },
});

// ─── Quick action button ──────────────────────────────────────────────────────

function QuickAction({
  icon, label, onPress, accent, disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  accent?: boolean;
  disabled?: boolean;
}) {
  const qa = useThemedStyles(qaStyles);
  const { roles: th } = useTheme();
  return (
    <TouchableOpacity
      style={[qa.btn, accent && qa.btnAccent, disabled && qa.btnDisabled]}
      activeOpacity={disabled ? 1 : 0.8}
      onPress={disabled ? undefined : onPress}
    >
      <Ionicons
        name={icon}
        size={20}
        color={disabled ? th.textSecondary : accent ? th.onPrimary : th.textPrimary}
      />
      <Text
        style={[qa.label, accent && qa.labelAccent, disabled && qa.labelDisabled]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const qaStyles = (th: ThemeRoles) => StyleSheet.create({
  btn: {
    flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, paddingVertical: 14, paddingHorizontal: 4,
    minWidth: 72, minHeight: 76,
  },
  btnAccent: { backgroundColor: th.primary, borderColor: th.textPrimary },
  btnDisabled: { opacity: 0.5 },
  label: { color: th.textPrimary, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing, textAlign: 'center' },
  labelAccent: { color: th.onPrimary },
  labelDisabled: { color: th.textSecondary },
});

// ─── Tournament card ──────────────────────────────────────────────────────────

function TournamentCard({
  tournament: t,
  metrics,
  bracketCount,
  divCount,
}: {
  tournament: Tournament;
  metrics: TournamentMetrics;
  bracketCount: number;
  divCount: number;
}) {
  const tc = useThemedStyles(tcStyles);
  const { roles: th } = useTheme();
  const statusKey  = getTournamentStatus(t);
  const statusInfo = getTournamentStatusInfo(statusKey);
  const fillPct    = pct(t.spotsFilled, t.drawSize);
  const spotsLeft  = t.drawSize - t.spotsFilled;
  const barColor   =
    fillPct >= 90 ? th.danger :
    fillPct >= 70 ? th.accent   : th.success;

  return (
    <View style={tc.card}>
      {/* ── Card header ── */}
      <View style={tc.cardHeader}>
        <View style={tc.logoBox}>
          <Ionicons name="trophy-outline" size={20} color={th.accent} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={tc.name} numberOfLines={1}>{t.name}</Text>
          <Text style={tc.sub}>
            {t.date}  ·  {t.city}, {t.state}
          </Text>
        </View>
        <StatusChip label={statusInfo.label} variant={statusInfo.variant} />
      </View>

      {/* ── Health row ── */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={tc.healthRow}
        contentContainerStyle={tc.healthRowContent}
      >
        <View style={tc.healthCell}>
          <Text style={tc.healthValue}>{divCount}</Text>
          <Text style={tc.healthLabel}>Divisions</Text>
        </View>
        <View style={tc.healthDivider} />
        <View style={tc.healthCell}>
          <Text style={tc.healthValue}>{t.spotsFilled}/{t.drawSize}</Text>
          <Text style={tc.healthLabel}>Registered</Text>
        </View>
        <View style={tc.healthDivider} />
        <View style={tc.healthCell}>
          <Text style={[tc.healthValue, metrics.waitlisted > 0 && { color: th.accent }]}>
            {metrics.waitlisted}
          </Text>
          <Text style={tc.healthLabel}>Waitlisted</Text>
        </View>
        <View style={tc.healthDivider} />
        <View style={tc.healthCell}>
          <Text style={[tc.healthValue, metrics.checkedIn > 0 && { color: th.success }]}>
            {metrics.checkedIn}
          </Text>
          <Text style={tc.healthLabel}>Checked In</Text>
        </View>
        <View style={tc.healthDivider} />
        <View style={tc.healthCell}>
          <Text style={tc.healthValue}>{bracketCount}</Text>
          <Text style={tc.healthLabel}>Brackets</Text>
        </View>
      </ScrollView>

      {/* ── Fill bar ── */}
      <View style={tc.fillSection}>
        <View style={tc.fillRow}>
          <View style={tc.fillTrack}>
            <View style={[tc.fillBar, { width: `${fillPct}%` as `${number}%`, backgroundColor: barColor }]} />
          </View>
          <Text style={tc.fillLabel}>
            {statusKey === 'registration_closed' ? 'FULL' : `${spotsLeft} left`}
          </Text>
        </View>
      </View>

      {/* ── Actions ── */}
      <View style={tc.actions}>
        <TouchableOpacity
          style={[tc.actionBtn, tc.actionBtnPrimary]}
          activeOpacity={0.8}
          onPress={() => router.push(`/tournament/${t.id}/command-center` as never)}
        >
          <Ionicons name="construct-outline" size={18} color={th.onPrimary} />
          <Text style={[tc.actionLabel, tc.actionLabelPrimary]} numberOfLines={1}>MANAGE</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={tc.actionBtn}
          activeOpacity={0.8}
          onPress={() => router.push(`/tournament/${t.id}/workspace` as never)}
        >
          <Ionicons name="people-outline" size={18} color={th.textPrimary} />
          <Text style={tc.actionLabel} numberOfLines={1}>REGISTRATIONS</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={tc.actionBtn}
          activeOpacity={0.8}
          onPress={() => router.push(`/tournament/${t.id}/brackets` as never)}
        >
          <Ionicons name="git-branch-outline" size={18} color={th.textPrimary} />
          <Text style={tc.actionLabel} numberOfLines={1}>BRACKETS</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const tcStyles = (th: ThemeRoles) => StyleSheet.create({
  card: {
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, marginBottom: 12, overflow: 'hidden',
  },
  cardHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 14, paddingTop: 14, paddingBottom: 10,
  },
  logoBox: {
    width: 40, height: 40, borderRadius: shape.cta, flexShrink: 0,
    backgroundColor: th.accentBg, alignItems: 'center', justifyContent: 'center',
  },
  name: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800', lineHeight: 22, marginBottom: 2 },
  sub: { color: th.textSecondary, fontSize: 11 },

  healthRow: {
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: th.border,
  },
  healthRowContent: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 10, paddingHorizontal: 14, gap: 14,
  },
  healthCell: { alignItems: 'center', gap: 2, minWidth: 58 },
  healthDivider: { width: StyleSheet.hairlineWidth, height: 28, backgroundColor: th.border },
  healthValue: { color: th.textPrimary, fontSize: text.rowValue.size, fontWeight: '800' },
  healthLabel: { color: th.textSecondary, fontSize: 9, fontWeight: '600', letterSpacing: 0.3 },

  fillSection: {
    paddingHorizontal: 14, paddingBottom: 12,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: th.border,
    paddingTop: 10,
  },
  fillRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fillTrack: { flex: 1, height: 5, backgroundColor: th.background, borderRadius: 3, overflow: 'hidden' },
  fillBar: { height: '100%', borderRadius: 3 },
  fillLabel: { color: th.textSecondary, fontSize: text.microLabel.size, fontWeight: '700', minWidth: 40, textAlign: 'right' },

  actions: {
    flexDirection: 'row', gap: 10,
    paddingHorizontal: 14, paddingBottom: 14,
  },
  actionBtn: {
    flex: 1, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: th.background, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.cta, paddingVertical: 12, minHeight: 64,
  },
  actionBtnPrimary: { backgroundColor: th.primary, borderColor: th.textPrimary },
  actionLabel: { color: th.textPrimary,    fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  actionLabelPrimary: { color: th.onPrimary },
});

// ─── Section header ───────────────────────────────────────────────────────────

function SectionHeader({ title, count }: { title: string; count: number }) {
  const sh = useThemedStyles(shStyles);
  return (
    <View style={sh.row}>
      <Text style={sh.title}>{title}</Text>
      <View style={sh.badge}>
        <Text style={sh.badgeText}>{count}</Text>
      </View>
    </View>
  );
}

const shStyles = (th: ThemeRoles) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  title: { color: th.textPrimary, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },
  badge: { backgroundColor: th.accentBg, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 },
  badgeText: { color: th.accent, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },
});

// ─── Empty state ──────────────────────────────────────────────────────────────

function EmptyState() {
  const es = useThemedStyles(esStyles);
  const { roles: th } = useTheme();
  return (
    <View style={es.root}>
      <View style={es.iconWrap}>
        <Ionicons name="trophy-outline" size={44} color={th.textSecondary} />
      </View>
      <Text style={es.title}>No tournaments yet</Text>
      <Text style={es.sub}>
        Once you create a tournament it will appear here with full management tools.
      </Text>
      <TouchableOpacity
        style={es.cta}
        activeOpacity={0.8}
        onPress={() => router.push('/director/create-tournament' as never)}
      >
        <Text style={es.ctaText}>Create Your First Tournament</Text>
        <Ionicons name="arrow-forward" size={14} color={th.onPrimary} />
      </TouchableOpacity>
    </View>
  );
}

const esStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { alignItems: 'center', paddingTop: 60, paddingHorizontal: 32, gap: 12 },
  iconWrap: {
    width: 80, height: 80, borderRadius: 40, backgroundColor: th.background,
    alignItems: 'center', justifyContent: 'center', marginBottom: 4,
  },
  title: { color: th.textPrimary, fontSize: text.modalTitle.size, fontWeight: '900', textAlign: 'center' },
  sub: { color: th.textSecondary, fontSize: text.body.size, fontWeight: '500', lineHeight: 21, textAlign: 'center' },
  cta: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: th.primary, borderRadius: shape.cta,
    paddingHorizontal: 20, paddingVertical: 12, marginTop: 8,
  },
  ctaText: { color: th.onPrimary, fontSize: text.action.size, fontWeight: '800' },
});

// ─── Not-a-director / pending states ──────────────────────────────────────────

const notDirectorStyles = (th: ThemeRoles) => StyleSheet.create({
  root: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 32, gap: 12,
  },
  title: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800', textAlign: 'center', marginTop: 4 },
  sub: { color: th.textSecondary, fontSize: text.body.size, fontWeight: '500', lineHeight: 21, textAlign: 'center' },
  cta: {
    backgroundColor: th.primary, borderRadius: shape.cta,
    paddingHorizontal: 20, paddingVertical: 12, marginTop: 8,
  },
  ctaText: { color: th.onPrimary, fontSize: text.action.size, fontWeight: '800' },
});

// ─── Snapshot type (avoids re-computing on every render) ─────────────────────

type TournamentSnapshot = {
  tournament: Tournament;
  metrics: TournamentMetrics;
  bracketCount: number;
  divCount: number;
};

// One chip per real `tournaments.status` value, not the app-level grouping
// (active/upcoming/completed) the summary cards above use — a director
// filtering by "Registration Closed" should see exactly that, not whatever
// broader bucket it happens to fall into today.
const STATUS_FILTERS: { value: Tournament['rawStatus'] | 'all'; label: string }[] = [
  { value: 'open',                label: 'Open' },
  { value: 'filling_fast',        label: 'Filling Fast' },
  { value: 'registration_closed', label: 'Registration Closed' },
  { value: 'in_progress',         label: 'In Progress' },
  { value: 'draft',               label: 'Draft' },
  { value: 'pending_approval',    label: 'Pending Review' },
  { value: 'completed',           label: 'Completed' },
  { value: 'cancelled',           label: 'Cancelled' },
  { value: 'all',                 label: 'All' },
];

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function DirectorDashboard() {
  const notDirector = useThemedStyles(notDirectorStyles);
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { user, profile, loading: authLoading } = useProfile();
  const avatarUrl = profile?.avatar_url ?? readAuthAvatarUrl(user?.user_metadata) ?? null;

  // Cheap: tournament rows only. Always unfiltered — the summary cards must
  // reflect every tournament this director has, independent of which status
  // the filter row below is currently showing.
  const [allTournaments, setAllTournaments] = useState<Tournament[]>([]);
  // Expensive: divisions + registrations + brackets, one round trip per
  // tournament. Populated only for whichever tournaments the current filter
  // selects — this is the fix for fetching every historical tournament's full
  // detail on every visit, which stops scaling as a director accumulates
  // tournaments over time.
  const [snapshots, setSnapshots] = useState<TournamentSnapshot[]>([]);
  const [loading, setLoading]     = useState(true);
  const [statusFilter, setStatusFilter] = useState<Tournament['rawStatus'] | 'all'>('open');

  useSupportContext({
    feature: 'director',
    visibility: 'minimized',
    metadata: { is_director: true },
  });

  useEffect(() => {
    if (!authLoading && !user) router.replace('/sign-in' as never);
  }, [user, authLoading]);

  // F5 fix (PERFORMANCE_REGRESSION_AUDIT.md): previously fetched divisions +
  // registrations per tournament in a Promise.all fan-out (2N requests for N
  // tournaments, re-run on every focus). Now one aggregate query
  // (get_director_tournament_metrics, migration 20260907120000) does the same
  // metric math server-side. bracketCount comes from one bracket_matches query
  // for all listed tournaments (it used to be directorBracketStore, device
  // memory, which was empty on any other phone or after a restart).
  const loadSnapshots = useCallback(async () => {
    if (!user?.id) return;
    const tournaments = await fetchDirectorTournaments(user.id);
    setAllTournaments(tournaments);

    const filtered = statusFilter === 'all'
      ? tournaments
      : tournaments.filter(t => t.rawStatus === statusFilter);
    const [metricsById, bracketDivs] = await Promise.all([
      fetchDirectorTournamentMetrics(filtered.map(t => t.id)),
      fetchBracketDivisions(filtered.map(t => t.id)),
    ]);
    const snaps = filtered.map(t => {
      const row = metricsById.get(t.id);
      const metrics: TournamentMetrics = row ?? {
        total: 0, registered: 0, checkedIn: 0, waitlisted: 0,
        noShow: 0, cancelled: 0, revenueCents: 0, outstandingCents: 0,
      };
      return { tournament: t, metrics, bracketCount: bracketDivs.get(t.id)?.size ?? 0, divCount: row?.divCount ?? 0 };
    });
    setSnapshots(snaps);
    setLoading(false);
  }, [user?.id, statusFilter]);

  useFocusEffect(useCallback(() => { loadSnapshots(); }, [loadSnapshots]));

  // ── Derived summary values ────────────────────────────────────────────────
  // From `allTournaments` (cheap rows), independent of the status filter —
  // the top summary cards always reflect the full picture, not the filtered
  // list rendered below.

  const activeAll    = allTournaments.filter(t => getGroup(t) === 'active');
  const upcomingAll  = allTournaments.filter(t => getGroup(t) === 'upcoming');
  const completedAll = allTournaments.filter(t => getGroup(t) === 'completed');
  // spots_filled is an authoritative column on the tournament row itself, so
  // the running total needs no per-tournament registration fetch — unlike the
  // snapshot metrics above, which do, and are now scoped to the filtered set.
  const totalFilled  = allTournaments.reduce((sum, t) => sum + t.spotsFilled, 0);

  const isEmpty    = allTournaments.length === 0;
  const noMatches  = !isEmpty && !loading && snapshots.length === 0;

  if (loading || authLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: th.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={th.accent} />
      </View>
    );
  }

  // Not a director at all — shouldn't normally be reachable (profile.tsx only
  // links here for directors), but guard direct/deep-linked navigation.
  if (!profile?.is_director) {
    return (
      <View style={{ flex: 1, backgroundColor: th.background }}>
        <StatusBar style={statusBarStyle} />
        <View style={notDirector.root}>
          <Ionicons name="shield-outline" size={44} color={th.textSecondary} />
          <Text style={notDirector.title}>Director Access Required</Text>
          <Text style={notDirector.sub}>You need to apply to be a tournament director to access this page.</Text>
          <TouchableOpacity
            style={notDirector.cta}
            activeOpacity={0.8}
            onPress={() => router.replace('/apply-director' as never)}
          >
            <Text style={notDirector.ctaText}>Apply to Be a Director</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // is_director but not yet approved (or suspended) — no dashboard access
  // yet; tournaments: director insert RLS requires director_status='approved'.
  if (profile.director_status !== 'approved') {
    const suspended = profile.director_status === 'suspended';
    return (
      <View style={{ flex: 1, backgroundColor: th.background }}>
        <StatusBar style={statusBarStyle} />
        <View style={notDirector.root}>
          <Ionicons
            name={suspended ? 'alert-circle-outline' : 'time-outline'}
            size={44}
            color={suspended ? th.danger : th.accent}
          />
          <Text style={notDirector.title}>
            {suspended ? 'Director Access Suspended' : 'Application Pending Review'}
          </Text>
          <Text style={notDirector.sub}>
            {suspended
              ? 'Your director access was suspended. Contact support to be reinstated.'
              : 'Your director application is being reviewed. We’ll notify you once it’s approved.'}
          </Text>
        </View>
      </View>
    );
  }

  function goCreate() {
    router.push('/director/create-tournament' as never);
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
        <View style={{ flex: 1 }}>
          <Text style={s.headerTitle}>Director Hub</Text>
        </View>
        <View style={s.directorPill}>
          <Ionicons name="sync-circle-outline" size={12} color={th.accent} />
          <Text style={s.directorPillText}>DIRECTOR</Text>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 32 }]}
      >

        {/* ── Director identity ── */}
        <View style={s.identityCard}>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => router.push('/profile' as never)}
          >
            {avatarUrl ? (
              <Image source={{ uri: avatarUrl }} style={s.avatarImg} />
            ) : (
              <View style={s.avatar}>
                <Text style={s.avatarText}>{initials(profile?.full_name ?? '')}</Text>
              </View>
            )}
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={s.directorName}>{(profile?.full_name ?? 'Director').toUpperCase()}</Text>
            <Text style={s.directorSub}>
              Tournament Director  ·  {allTournaments.length} tournament{allTournaments.length !== 1 ? 's' : ''}
            </Text>
          </View>
          {/* Reaching this point already guarantees director_status === 'approved' — see the gate above */}
          <View style={s.verifiedBadge}>
            <Ionicons name="shield-checkmark" size={14} color={th.info} />
            <Text style={s.verifiedText}>Verified</Text>
          </View>
        </View>

        {/* ── Summary cards ── */}
        {/* Always the full picture (allTournaments), independent of the status
            filter below — a director filtering to "Draft" should not see the
            ACTIVE card drop to 0. */}
        <View style={s.summaryRow}>
          <SummaryCard label="ACTIVE"    value={activeAll.length}    accent />
          <SummaryCard label="UPCOMING"  value={upcomingAll.length}  />
          <SummaryCard label="COMPLETED" value={completedAll.length} />
          <SummaryCard label="TOTAL REGS" value={totalFilled}        />
        </View>

        {/* ── Quick actions ── */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>QUICK ACTIONS</Text>
          <View style={s.actionsRow}>
            <QuickAction
              icon="add-circle-outline"
              label="Create"
              onPress={goCreate}
              accent
            />
            <QuickAction
              icon="people-outline"
              label="Registrations"
              onPress={() => {
                const first = allTournaments[0];
                if (first) router.push(`/tournament/${first.id}/workspace` as never);
              }}
            />
            <QuickAction
              icon="git-branch-outline"
              label="Brackets"
              onPress={() => {
                const first = allTournaments[0];
                if (first) router.push(`/tournament/${first.id}/brackets` as never);
              }}
            />
            <QuickAction
              icon="trophy-outline"
              label="Results"
              onPress={() => {
                const done = completedAll[0];
                if (done) router.push(`/tournament/${done.id}/results` as never);
                else Alert.alert('No Results Yet', 'Complete a tournament to view results.');
              }}
            />
          </View>
        </View>

        {/* ── Status filter ── */}
        {/* Drives which tournaments get the expensive divisions/registrations
            fetch in loadSnapshots — not a client-side hide/show over an
            already-fully-loaded list. Defaults to "Open" so a director with a
            long history is not paying for every past tournament's detail on
            every visit to this screen. */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>FILTER</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.filterRow}
          >
            {STATUS_FILTERS.map(f => {
              const selected = statusFilter === f.value;
              return (
                <TouchableOpacity
                  key={f.value}
                  style={[s.filterChip, selected && s.filterChipSelected]}
                  activeOpacity={0.8}
                  onPress={() => setStatusFilter(f.value)}
                >
                  <Text style={[s.filterChipText, selected && s.filterChipTextSelected]}>
                    {f.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* ── Filtered tournaments ── */}
        {snapshots.length > 0 && (
          <View style={s.section}>
            <SectionHeader
              title={STATUS_FILTERS.find(f => f.value === statusFilter)?.label.toUpperCase() ?? 'TOURNAMENTS'}
              count={snapshots.length}
            />
            {snapshots.map(({ tournament: t, metrics, bracketCount, divCount }) => (
              <TournamentCard
                key={t.id}
                tournament={t}
                metrics={metrics}
                bracketCount={bracketCount}
                divCount={divCount}
              />
            ))}
          </View>
        )}

        {/* ── No tournaments match the current filter (but some exist) ── */}
        {noMatches && (
          <View style={s.noMatches}>
            <Text style={s.noMatchesText}>
              No tournaments are currently {STATUS_FILTERS.find(f => f.value === statusFilter)?.label.toLowerCase()}.
            </Text>
            <TouchableOpacity onPress={() => setStatusFilter('all')} activeOpacity={0.7}>
              <Text style={s.noMatchesLink}>Show all tournaments</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── Empty state: no tournaments at all ── */}
        {isEmpty && <EmptyState />}

      </ScrollView>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12, backgroundColor: th.surface,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  directorPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: th.accentBg, borderRadius: shape.panel, paddingHorizontal: 9, paddingVertical: 4,
    borderWidth: 1, borderColor: th.accentBorder,
  },
  directorPillText: { color: th.accent, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },

  scroll: { paddingHorizontal: 16, paddingTop: 16 },

  identityCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, padding: 14, marginBottom: 16,
  },
  avatar: {
    width: 48, height: 48, borderRadius: 24, flexShrink: 0,
    backgroundColor: th.primary, alignItems: 'center', justifyContent: 'center',
  },
  avatarImg: { width: 48, height: 48, borderRadius: 24, flexShrink: 0 },
  avatarText: { color: th.onPrimary, fontSize: 16, fontWeight: '800' },
  directorName: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', marginBottom: 2, letterSpacing: 0.3 },
  directorSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  verifiedBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  verifiedText: { color: th.info, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },

  summaryRow: {
    flexDirection: 'row', gap: 8, marginBottom: 20,
  },

  section: { marginBottom: 20 },
  sectionTitle: {
    color: th.textPrimary, fontSize: text.cardLabel.size, fontWeight: '800',
    letterSpacing: text.cardLabel.letterSpacing, marginBottom: 10,
  },
  actionsRow: { flexDirection: 'row', gap: 8 },
  filterRow: { flexDirection: 'row', gap: 8, paddingRight: 4 },
  filterChip: {
    paddingHorizontal: 14, paddingVertical: 8,
    borderRadius: shape.pill, borderWidth: 1, borderColor: th.border,
    backgroundColor: th.surface,
  },
  filterChipSelected: {
    backgroundColor: th.primary, borderColor: th.textPrimary,
  },
  filterChipText: {
    color: th.textPrimary, fontSize: text.body.size, fontWeight: '700',
  },
  filterChipTextSelected: {
    color: th.background,
  },
  noMatches: {
    alignItems: 'center', paddingVertical: 24, gap: 6,
  },
  noMatchesText: {
    color: th.textSecondary, fontSize: text.body.size, textAlign: 'center',
  },
  noMatchesLink: {
    color: th.accent, fontSize: text.body.size, fontWeight: '700',
  },
});
