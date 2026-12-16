import React, { useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, Alert, ActivityIndicator, RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { StatusChip } from '@/components';
import { type DivisionMetrics } from '@/lib/directorRegistrationAdapter';
import type { TournamentRegistration } from '@/lib/registrationStore';
import { fetchTournamentById, submitTournamentForApproval } from '@/lib/supabase/tournaments';
import { fetchDivisionsForTournament } from '@/lib/supabase/divisions';
import { fetchTournamentRegistrations } from '@/lib/supabase/registrations';
import type { Tournament } from '@/lib/tournamentTypes';
import type { DivisionData } from '@/data/divisions';
// Brackets and match counts come from the database, not directorBracketStore
// (device memory, which only knew brackets generated on this phone this session).
import { fetchAllBrackets, getBracketMatchCounts } from '@/lib/supabase/brackets';
import type { DirectorBracket } from '@/lib/directorBracketStore';
import { getTournamentStatus, getTournamentStatusInfo } from '@/lib/tournamentStatus';
import { exportRosterCsv } from '@/lib/tournamentReport';
import { DirectorOnly } from '@/components/DirectorOnly';
import { CourtsSheet } from '@/components/CourtsSheet';
import { courtCountLabel } from '@/lib/tournamentCourts';
import { formatLabel } from '@/lib/tournamentFormats';
import { useTournamentLive } from '@/hooks/useTournamentLive';
import { DivisionPlayChip, DivisionPlayControl, playState } from '@/components/DivisionPlayControl';
import { fetchCourtsInUse, onCourtByDivision } from '@/lib/supabase/matches';

// ─── Theme alias ──────────────────────────────────────────────────────────────


// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(cents: number) { return `$${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })}`; }
function pct(n: number, d: number): number { return d > 0 ? Math.round((n / d) * 100) : 0; }

// Tournament status helpers imported from central lib — see tournamentStatus.ts

// ─── Division readiness ───────────────────────────────────────────────────────

type DivReadiness = 'ready' | 'low' | 'attention';

function divReadiness(dm: DivisionMetrics): DivReadiness {
  const fillPct = dm.capacity > 0 ? dm.registeredCount / dm.capacity : 0;
  if (fillPct >= 0.75) return 'ready';
  if (fillPct >= 0.25) return 'low';
  return 'attention';
}

function divReadinessLabel(r: DivReadiness): string {
  switch (r) {
    case 'ready':     return 'Ready';
    case 'low':       return 'Low Registration';
    case 'attention': return 'Needs Attention';
  }
}

function divReadinessVariant(r: DivReadiness): 'green' | 'gold' | 'red' {
  switch (r) {
    case 'ready':     return 'green';
    case 'low':       return 'gold';
    case 'attention': return 'red';
  }
}

// ─── Shared section header ────────────────────────────────────────────────────

function SectionHeader({ title, icon }: { title: string; icon: keyof typeof Ionicons.glyphMap }) {
  const sh = useThemedStyles(shStyles);
  const { roles: th } = useTheme();
  return (
    <View style={sh.row}>
      <Ionicons name={icon} size={14} color={th.accent} />
      <Text style={sh.text}>{title}</Text>
    </View>
  );
}

const shStyles = (th: ThemeRoles) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  text: { color: th.textPrimary, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing, textTransform: 'uppercase' },
});

// ─── Metric card ──────────────────────────────────────────────────────────────

function MetricCard({
  label, value, sub, accent, warn,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
  warn?: boolean;
}) {
  const mc = useThemedStyles(mcStyles);
  const { roles: th } = useTheme();
  const bgColor = accent ? th.accentSurface : warn ? th.dangerBg : th.surface;
  const bdColor = accent ? th.accentBorder : warn ? 'rgba(239,68,68,0.30)' : th.border;
  const valColor = accent ? th.accent : warn ? th.danger : th.textPrimary;

  return (
    <View style={[mc.card, { backgroundColor: bgColor, borderColor: bdColor }]}>
      <Text style={[mc.value, { color: valColor }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={mc.label}>{label}</Text>
      {sub ? <Text style={mc.sub}>{sub}</Text> : null}
    </View>
  );
}

const mcStyles = (th: ThemeRoles) => StyleSheet.create({
  card: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderRadius: shape.card,
    paddingVertical: 12, paddingHorizontal: 4, gap: 3, minHeight: 76,
  },
  value: { fontSize: text.statValueSm.size, fontWeight: '900' },
  label: { color: th.textSecondary, fontSize: 9, fontWeight: '700', letterSpacing: 0.5, textAlign: 'center' },
  sub: { color: th.textSecondary, fontSize: 10, textAlign: 'center', marginTop: 1 },
});

// ─── Checklist item ───────────────────────────────────────────────────────────

function ChecklistItem({ label, complete }: { label: string; complete: boolean }) {
  const ci = useThemedStyles(ciStyles);
  const { roles: th } = useTheme();
  return (
    <View style={ci.row}>
      <View style={[ci.dot, complete ? ci.dotDone : ci.dotWarn]}>
        <Ionicons
          name={complete ? 'checkmark' : 'alert'}
          size={12}
          color={complete ? th.success : th.accent}
        />
      </View>
      <Text style={ci.label}>{label}</Text>
      <Text style={[ci.status, { color: complete ? th.success : th.accent }]}>
        {complete ? 'Complete' : 'Attention Required'}
      </Text>
    </View>
  );
}

const ciStyles = (th: ThemeRoles) => StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  dot: {
    width: 24, height: 24, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  dotDone: { backgroundColor: th.successBg },
  dotWarn: { backgroundColor: th.accentSurface },
  label: { flex: 1, color: th.textPrimary, fontSize: text.controlLabel.size, fontWeight: '700' },
  status: { fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },
});

// ─── Quick action button ──────────────────────────────────────────────────────

function QuickAction({
  icon, label, onPress, accent,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  accent?: boolean;
}) {
  const qa = useThemedStyles(qaStyles);
  const { roles: th } = useTheme();
  return (
    <TouchableOpacity
      style={[qa.btn, accent && qa.btnAccent]}
      activeOpacity={0.8}
      onPress={onPress}
    >
      <Ionicons name={icon} size={20} color={accent ? th.onPrimary : th.textPrimary} />
      <Text style={[qa.label, accent && qa.labelAccent]}>{label}</Text>
    </TouchableOpacity>
  );
}

const qaStyles = (th: ThemeRoles) => StyleSheet.create({
  btn: {
    flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.cta, paddingVertical: 16, minWidth: '28%',
  },
  btnAccent: { backgroundColor: th.primary, borderColor: th.textPrimary },
  label: { color: th.textPrimary, fontSize: text.controlLabel.size, fontWeight: '700', textAlign: 'center' },
  labelAccent: { color: th.onPrimary },
});

const draftBannerStyles = (th: ThemeRoles) => StyleSheet.create({
  card: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    backgroundColor: th.accentSurface, borderWidth: 1, borderColor: th.accentBorder,
    borderRadius: shape.card, padding: 14, marginBottom: 10,
  },
  title: { color: th.textPrimary, fontSize: text.sectionLabel.size, fontWeight: '800', letterSpacing: text.sectionLabel.letterSpacing, marginBottom: 2 },
  sub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 17 },
  btn: {
    backgroundColor: th.primary, borderRadius: shape.cta,
    paddingVertical: 13, alignItems: 'center', justifyContent: 'center',
  },
  btnText: { color: th.onPrimary, fontSize: text.action.size, fontWeight: '800' },
  btnRow: { flexDirection: 'row', gap: 10 },
  editBtn: {
    flex: 1, borderWidth: 1.5, borderColor: th.border, borderRadius: shape.cta,
    paddingVertical: 13, alignItems: 'center', justifyContent: 'center',
  },
  editBtnText: { color: th.textPrimary, fontSize: text.action.size, fontWeight: '800' },
  submitBtn: { flex: 1 },
});

// ─── Main screen ──────────────────────────────────────────────────────────────

function CommandCenterScreen() {
  const sh = useThemedStyles(shStyles);
  const draftBanner = useThemedStyles(draftBannerStyles);
  const dsb = useThemedStyles(dsbStyles);
  const divs = useThemedStyles(divsStyles);
  const ci4 = useThemedStyles(ci4Styles);
  const rh = useThemedStyles(rhStyles);
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [tournament, setTournament] = React.useState<Tournament | null>(null);
  const [allDivisions, setAllDivisions] = React.useState<DivisionData[]>([]);
  const emptyMetrics = { total:0,registered:0,checkedIn:0,waitlisted:0,noShow:0,cancelled:0,revenueCents:0,outstandingCents:0 };
  const [metrics, setMetrics]           = React.useState(emptyMetrics);
  const [divMetrics, setDivMetrics]     = React.useState<DivisionMetrics[]>([]);
  const [cancelledCount, setCancelledCount] = React.useState(0);
  const [allBrackets, setAllBrackets]   = React.useState<DirectorBracket[]>([]);
  const [onCourt, setOnCourt]           = React.useState<Map<string, number>>(new Map());
  const [matchCounts, setMatchCounts]   = React.useState({ total: 0, completed: 0, remaining: 0, completionPct: 0 });
  const [loading, setLoading]           = React.useState(true);
  // Separate from `loading`: that one gates the initial full-screen spinner
  // only (see the `if (loading || !tournament)` guard below) and never flips
  // back to true on a refocus refetch. Without a distinct flag, pull-to-refresh
  // would have to either reuse `loading` (re-triggering the full-screen
  // spinner on every pull) or silently do nothing while the request is in
  // flight -- neither is what a "pull down to refresh" gesture should do.
  const [refreshing, setRefreshing]     = React.useState(false);
  const [roster, setRoster]             = React.useState<TournamentRegistration[]>([]);
  const [exporting, setExporting]       = React.useState(false);
  const [submittingApproval, setSubmittingApproval] = React.useState(false);
  const [courtsOpen, setCourtsOpen] = React.useState(false);

  const refresh = useCallback(async () => {
    const [t, divs, regs] = await Promise.all([
      fetchTournamentById(id),
      fetchDivisionsForTournament(id),
      fetchTournamentRegistrations(id),
    ]);
    setTournament(t);
    setAllDivisions(divs);
    const active = regs.filter((r: TournamentRegistration) => r.status !== 'cancelled');
    setMetrics({
      total:            active.length,
      registered:       active.filter((r: TournamentRegistration) => r.status === 'registered').length,
      checkedIn:        active.filter((r: TournamentRegistration) => r.status === 'checked_in').length,
      waitlisted:       active.filter((r: TournamentRegistration) => r.status === 'waitlisted').length,
      noShow:           active.filter((r: TournamentRegistration) => r.status === 'no_show').length,
      cancelled:        regs.filter((r: TournamentRegistration) => r.status === 'cancelled').length,
      revenueCents:     active.reduce((s: number, r: TournamentRegistration) => s + r.amountPaid, 0),
      outstandingCents: active.filter((r: TournamentRegistration) => r.status !== 'no_show').reduce((s: number, r: TournamentRegistration) => s + r.balanceDue, 0),
    });
    setDivMetrics(divs.map(d => {
      const divRegs = active.filter((r: TournamentRegistration) => r.divisionId === d.id);
      const registeredCount = divRegs.filter((r: TournamentRegistration) => r.status === 'registered' || r.status === 'checked_in').length;
      return {
        divisionId: d.id, divisionName: d.name, level: d.level, capacity: d.capacity,
        registeredCount, checkedInCount: divRegs.filter((r: TournamentRegistration) => r.status === 'checked_in').length,
        waitlistedCount: divRegs.filter((r: TournamentRegistration) => r.status === 'waitlisted').length,
        noShowCount: divRegs.filter((r: TournamentRegistration) => r.status === 'no_show').length,
        openSpots: Math.max(0, d.capacity - registeredCount),
        revenueCollected: divRegs.reduce((s: number, r: TournamentRegistration) => s + r.amountPaid, 0),
        outstandingBalance: divRegs.filter((r: TournamentRegistration) => r.status !== 'no_show').reduce((s: number, r: TournamentRegistration) => s + r.balanceDue, 0),
      };
    }));
    setCancelledCount(regs.filter((r: TournamentRegistration) => r.status === 'cancelled').length);
    const divNameMap: Record<string, string> = {};
    for (const d of divs) divNameMap[d.id] = d.name;
    const [brackets, counts, inUse] = await Promise.all([fetchAllBrackets(id, divNameMap), getBracketMatchCounts(id), fetchCourtsInUse(id)]);
    setAllBrackets(brackets);
    setOnCourt(onCourtByDivision(inUse));
    setMatchCounts(counts);
    setRoster(regs);
    setLoading(false);
  }, [id]);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  // Live: scores, courts, check-ins and walk-ins from any device.
  useTournamentLive(id, () => { void refresh(); }, { registrations: true });

  // Manual refresh: a director approving their own tournament from the web
  // admin console (the only place approval happens today -- there is no
  // mobile approve action) has no way to see that land here short of leaving
  // this screen and coming back, since refresh() only re-runs on focus.
  // Pull-to-refresh gives them an on-demand way to confirm it went through
  // without navigating away.
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }, [refresh]);

  async function handleExportRoster() {
    if (!tournament) return;
    if (roster.length === 0) {
      Alert.alert('Nothing to Export', 'This tournament has no registrations yet.');
      return;
    }
    setExporting(true);
    try {
      await exportRosterCsv(tournament.name, roster);
    } catch (e) {
      Alert.alert('Export Failed', e instanceof Error ? e.message : 'Could not export the roster.');
    } finally {
      setExporting(false);
    }
  }

  async function handleSubmitForApproval() {
    if (!tournament) return;

    setSubmittingApproval(true);
    const result = await submitTournamentForApproval(id);
    setSubmittingApproval(false);

    if (!result.ok) {
      Alert.alert('Submit Failed', result.error);
      return;
    }
    Alert.alert('Submitted', 'Your tournament was submitted for admin approval.');
    refresh();
  }

  if (loading || !tournament) {
    return (
      <View style={{ flex: 1, backgroundColor: th.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={th.accent} />
      </View>
    );
  }

  // ── Derived values ────────────────────────────────────────────────────────

  const totalRegs        = metrics.total;
  const checkedInPct     = pct(metrics.checkedIn, totalRegs);
  const activeDivisions  = allDivisions.length;
  const avgPaidPct       = metrics.revenueCents + metrics.outstandingCents > 0
    ? pct(metrics.revenueCents, metrics.revenueCents + metrics.outstandingCents)
    : 0;
  const waitlistRevPotential = metrics.waitlisted * tournament.entryFeeCents;

  // Readiness checklist
  const divisionsBalanced = divMetrics.every(d => divReadiness(d) !== 'attention');
  const bracketReady      =
    allDivisions.length > 0 &&
    allDivisions.every(d => allBrackets.some(b => b.divisionId === d.id));
  const resultsReady = allBrackets.length > 0 && allBrackets.every(b => b.status === 'completed');

  // Phase 11: extended status reflects tournament completion
  const tournamentStatusKey = getTournamentStatus(tournament);

  const checklist = [
    { label: 'Registrations Reviewed',  complete: totalRegs > 0 },
    { label: 'Divisions Balanced',       complete: divisionsBalanced },
    { label: 'Check-In Ready',           complete: totalRegs > 0 },
    { label: 'Bracket Ready',            complete: bracketReady },
    { label: 'Results Ready',            complete: resultsReady },
  ];

  // Phase 9: bracket metrics
  const completedDivs = allBrackets.filter(b => b.status === 'completed').length;
  const totalDivisions = allDivisions.length;

  return (
    <View style={s.root}>
      <StatusBar style={statusBarStyle} />

      {/* ── SECTION 1 — HEADER ── */}
      {/* Safe-area inset on the HEADER, not the root, so the white header
          colour runs to the top of the screen. Pattern from wallet.tsx. */}
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity style={s.backBtn} onPress={() => router.back()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={24} color={th.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.headerTitle} numberOfLines={1}>{tournament.name}</Text>
          <Text style={s.headerSub}>{tournament.date}  •  {tournament.city}, {tournament.state}</Text>
          <Text style={s.headerSub} numberOfLines={1}>{formatLabel(tournament.tournamentFormat)}</Text>
        </View>
        <StatusChip
          label={getTournamentStatusInfo(tournamentStatusKey).label}
          variant={getTournamentStatusInfo(tournamentStatusKey).variant}
        />
      </View>

      {/* ── Header action row ── */}
      <View style={s.headerActions}>
        <TouchableOpacity
          style={s.headerAction}
          activeOpacity={0.8}
          onPress={() => router.push(`/tournament/${id}/check-in` as never)}
        >
          <Ionicons name="scan-outline" size={15} color={th.textPrimary} />
          <Text style={s.headerActionText}>Check-In</Text>
        </TouchableOpacity>
        {/* Longest label of the three — flexes to take the row's remaining
            width instead of splitting it evenly, so its own outline actually
            wraps the text instead of the label overflowing past the pill. */}
        <TouchableOpacity
          style={[s.headerAction, s.headerActionGrow]}
          activeOpacity={0.8}
          onPress={() => router.push(`/tournament/${id}/workspace` as never)}
        >
          <Ionicons name="people-outline" size={15} color={th.textPrimary} />
          <Text style={s.headerActionText} numberOfLines={1}>Registrations</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={s.headerAction}
          activeOpacity={0.8}
          onPress={() => router.push(`/tournament/${id}/brackets` as never)}
        >
          <Ionicons name="git-branch-outline" size={15} color={th.textPrimary} />
          <Text style={s.headerActionText}>Bracket</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 100 }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={th.accent} />
        }
      >

        {/* ── SECTION 2 — OPERATIONS SUMMARY ── */}
        <View style={s.section}>
          <SectionHeader title="Operations Summary" icon="grid-outline" />

          <View style={s.metricRow}>
            <MetricCard label="REGISTERED"       value={String(totalRegs)}            accent />
            <MetricCard label="CHECKED IN"        value={String(metrics.checkedIn)}    />
            <MetricCard label="ACTIVE DIVISIONS"  value={String(activeDivisions)}      />
            <MetricCard label="REVENUE"           value={fmt(metrics.revenueCents)}    />
          </View>

          <View style={[s.metricRow, { marginTop: 8 }]}>
            <MetricCard
              label="OUTSTANDING"
              value={fmt(metrics.outstandingCents)}
              warn={metrics.outstandingCents > 0}
            />
            <MetricCard label="WAITLISTED"   value={String(metrics.waitlisted)} />
            <MetricCard label="NO SHOWS"     value={String(metrics.noShow)}     />
            <MetricCard
              label="COMPLETION"
              value={`${checkedInPct}%`}
              sub={`${metrics.checkedIn} / ${totalRegs}`}
            />
          </View>
        </View>

        {/* ── SECTION 2B — BRACKET METRICS ── */}
        {allBrackets.length > 0 && (
          <View style={s.section}>
            <SectionHeader title="Bracket Progress" icon="git-branch-outline" />

            <View style={s.metricRow}>
              <MetricCard label="COMPLETED DIVS"   value={`${completedDivs}/${totalDivisions}`} accent={completedDivs === totalDivisions && totalDivisions > 0} />
              <MetricCard label="MATCHES PLAYED"   value={String(matchCounts.completed)} />
              <MetricCard label="REMAINING"        value={String(matchCounts.remaining)} warn={matchCounts.remaining > 0} />
              <MetricCard
                label="TOURNAMENT %"
                value={`${matchCounts.completionPct}%`}
                accent={matchCounts.completionPct === 100}
              />
            </View>
          </View>
        )}

        {/* ── SECTION 3 — DIVISION STATUS BOARD ── */}
        <View style={s.section}>
          <View style={divs.sectionRow}>
            <View style={[sh.row, { marginBottom: 0 }]}>
              <Ionicons name="layers-outline" size={14} color={th.accent} />
              <Text style={sh.text}>Division Status Board</Text>
            </View>
            <TouchableOpacity
              style={divs.addBtn}
              onPress={() => router.push(`/tournament/${id}/divisions/create` as never)}
              activeOpacity={0.75}
            >
              <Ionicons name="add" size={14} color={th.textPrimary} />
              <Text style={divs.addBtnText}>Add Division</Text>
            </TouchableOpacity>
          </View>

          {divMetrics.length === 0 ? (
            <TouchableOpacity
              style={divs.emptyState}
              onPress={() => router.push(`/tournament/${id}/divisions/create` as never)}
              activeOpacity={0.8}
            >
              <Ionicons name="layers-outline" size={28} color={th.textSecondary} />
              <Text style={divs.emptyTitle}>No divisions yet</Text>
              <Text style={divs.emptySub}>Tap to add the first division for this tournament.</Text>
              <View style={divs.emptyBtn}>
                <Text style={divs.emptyBtnText}>+ Add Division</Text>
              </View>
            </TouchableOpacity>
          ) : (
            <View style={s.divBoard}>
              {divMetrics.map(dm => {
                const status  = divReadiness(dm);
                const fillPct = dm.capacity > 0 ? Math.min(dm.registeredCount / dm.capacity, 1) : 0;
                return (
                  <View key={dm.divisionId} style={dsb.row}>
                    {/* Name + level */}
                    <View style={dsb.nameCol}>
                      <Text style={dsb.name}>{dm.divisionName}</Text>
                      <View style={dsb.levelBadge}>
                        <Text style={dsb.levelText}>{dm.level}</Text>
                      </View>
                    </View>

                    {/* Counts */}
                    <View style={dsb.counts}>
                      <Text style={dsb.countItem}>
                        <Text style={dsb.countNum}>{dm.registeredCount}</Text>
                        <Text style={dsb.countLabel}> reg</Text>
                      </Text>
                      <Text style={dsb.countItem}>
                        <Text style={dsb.countNum}>{dm.openSpots}</Text>
                        <Text style={dsb.countLabel}> open</Text>
                      </Text>
                      <Text style={dsb.countItem}>
                        <Text style={dsb.countNum}>{dm.waitlistedCount}</Text>
                        <Text style={dsb.countLabel}> wait</Text>
                      </Text>
                      <Text style={dsb.countItem}>
                        <Text style={dsb.countNum}>{dm.checkedInCount}</Text>
                        <Text style={dsb.countLabel}> in</Text>
                      </Text>
                    </View>

                    {/* Progress + status */}
                    <View style={dsb.statusCol}>
                      <View style={dsb.barBg}>
                        <View style={[
                          dsb.barFill,
                          { width: `${Math.round(fillPct * 100)}%` as `${number}%` },
                          status === 'ready'     && dsb.barGreen,
                          status === 'low'       && dsb.barGold,
                          status === 'attention' && dsb.barRed,
                        ]} />
                      </View>
                      <StatusChip
                        label={divReadinessLabel(status)}
                        variant={divReadinessVariant(status)}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* ── SECTION 4 — CHECK-IN PROGRESS ── */}
        <View style={s.section}>
          <SectionHeader title="Check-In Progress" icon="scan-outline" />

          <TouchableOpacity
            style={ci4.card}
            activeOpacity={0.85}
            onPress={() => router.push(`/tournament/${id}/check-in` as never)}
          >
            <View style={ci4.top}>
              <Text style={ci4.fraction}>
                {metrics.checkedIn}
                <Text style={ci4.total}> / {totalRegs} Checked In</Text>
              </Text>
              <Text style={ci4.pct}>{checkedInPct}%</Text>
            </View>
            <View style={ci4.barBg}>
              <View style={[ci4.barFill, { width: `${checkedInPct}%` as `${number}%` }]} />
            </View>
            <View style={ci4.footer}>
              <Text style={ci4.footerText}>Tap to open Check-In screen</Text>
              <Ionicons name="chevron-forward" size={14} color={th.textSecondary} />
            </View>
          </TouchableOpacity>
        </View>

        {/* ── SECTION 5 — REGISTRATION HEALTH ── */}
        <View style={s.section}>
          <SectionHeader title="Registration Health" icon="people-outline" />

          <View style={s.card}>
            {[
              { label: 'Registered',  count: metrics.registered,  variant: 'gold'  as const },
              { label: 'Checked In',  count: metrics.checkedIn,   variant: 'green' as const },
              { label: 'Waitlisted',  count: metrics.waitlisted,  variant: 'gray'  as const },
              { label: 'No Show',     count: metrics.noShow,      variant: 'red'   as const },
              { label: 'Cancelled',   count: cancelledCount,      variant: 'gray'  as const },
            ].map((item, i, arr) => (
              <View
                key={item.label}
                style={[rh.row, i === arr.length - 1 && rh.rowLast]}
              >
                <View style={rh.statusCol}>
                  <StatusChip label={item.label} variant={item.variant} />
                </View>
                <Text style={rh.count}>{item.count}</Text>
                <View style={rh.barBg}>
                  <View style={[
                    rh.barFill,
                    {
                      width: `${totalRegs > 0 ? Math.round((item.count / totalRegs) * 100) : 0}%` as `${number}%`,
                      backgroundColor:
                        item.variant === 'gold'  ? th.accent    :
                        item.variant === 'green' ? th.success :
                        item.variant === 'red'   ? th.danger  : th.border,
                    },
                  ]} />
                </View>
                <Text style={rh.pct}>
                  {totalRegs > 0 ? Math.round((item.count / totalRegs) * 100) : 0}%
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* ── SECTION 6 — FINANCIAL HEALTH ── */}
        <View style={s.section}>
          <SectionHeader title="Financial Health" icon="cash-outline" />

          <View style={s.metricRow}>
            <MetricCard label="COLLECTED"   value={fmt(metrics.revenueCents)}    accent />
            <MetricCard
              label="OUTSTANDING"
              value={fmt(metrics.outstandingCents)}
              warn={metrics.outstandingCents > 0}
            />
          </View>
          <View style={[s.metricRow, { marginTop: 8 }]}>
            <MetricCard label="AVG PAID"        value={`${avgPaidPct}%`}              sub="of total potential" />
            <MetricCard label="WAITLIST POTENTIAL" value={fmt(waitlistRevPotential)}  sub="if converted" />
          </View>
        </View>

        {/* ── SECTION 7 — TOURNAMENT READINESS ── */}
        <View style={s.section}>
          <SectionHeader title="Tournament Readiness" icon="checkmark-circle-outline" />

          <View style={s.card}>
            {checklist.map((item, i) => (
              <ChecklistItem key={i} label={item.label} complete={item.complete} />
            ))}
          </View>
        </View>

        {/* ── DRAFT BANNER — submit for approval ── */}
        {tournament.status === 'draft' && (
          <View style={s.section}>
            <View style={draftBanner.card}>
              <Ionicons name="cloud-upload-outline" size={20} color={th.accent} />
              <View style={{ flex: 1 }}>
                <Text style={draftBanner.title}>This tournament is a draft</Text>
                <Text style={draftBanner.sub}>
                  It&rsquo;s not visible to players yet. Submit it for admin review when you&rsquo;re ready to go live.
                </Text>
              </View>
            </View>
            <View style={draftBanner.btnRow}>
              <TouchableOpacity
                style={draftBanner.editBtn}
                activeOpacity={0.85}
                onPress={() => router.push(`/tournament/${id}/edit` as never)}
              >
                <Text style={draftBanner.editBtnText}>Edit Tournament</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[draftBanner.btn, draftBanner.submitBtn, submittingApproval && { opacity: 0.6 }]}
                activeOpacity={0.85}
                onPress={submittingApproval ? undefined : handleSubmitForApproval}
                disabled={submittingApproval}
              >
                <Text style={draftBanner.btnText}>
                  {submittingApproval ? 'Submitting…' : 'Submit for Approval'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ── Divisions in play: only live divisions get courts ── */}
        {allDivisions.length > 0 && (
          <View style={s.section}>
            <SectionHeader title="Divisions in play" icon="radio-outline" />
            <View style={s.card}>
              {allDivisions.map((d, i) => {
                const state = playState(d.playStatus, allBrackets.some(b => b.divisionId === d.id && b.status === 'completed'));
                return (
                  <View key={d.id} style={[s.playRow, i < allDivisions.length - 1 && s.playRowBorder]}>
                    <Text style={s.playName} numberOfLines={1}>{d.name}</Text>
                    <DivisionPlayChip state={state} onCourt={onCourt.get(d.id) ?? 0} />
                    <DivisionPlayControl divisionId={d.id} state={state} onChanged={() => { void refresh(); }} compact />
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {/* ── SECTION 8 — QUICK ACTIONS ── */}
        <View style={s.section}>
          <SectionHeader title="Quick Actions" icon="flash-outline" />

          <View style={s.actionGrid}>
            <QuickAction
              icon="people-outline"
              label="Registration Workspace"
              onPress={() => router.push(`/tournament/${id}/workspace` as never)}
            />
            <QuickAction
              icon="scan-outline"
              label="Check-In"
              onPress={() => router.push(`/tournament/${id}/check-in` as never)}
            />
            <QuickAction
              icon="person-add-outline"
              label="Add Registration"
              onPress={() => router.push(`/tournament/${id}/add-registration` as never)}
            />
            <QuickAction
              icon="grid-outline"
              label={courtCountLabel(tournament.courts) ? `Courts (${tournament.courts?.length})` : 'Set Courts'}
              onPress={() => setCourtsOpen(true)}
            />
            <QuickAction
              icon="git-branch-outline"
              label="View Brackets"
              onPress={() => router.push(`/tournament/${id}/brackets` as never)}
            />
            <QuickAction icon="trophy-outline"     label="View Results"     onPress={() => router.push(`/tournament/${id}/results` as never)} />
            <QuickAction icon="podium-outline"     label="Leaderboard"      onPress={() => router.push(`/tournament/${id}/leaderboard` as never)} />
            <QuickAction icon="document-text-outline" label="Tournament Report" onPress={() => router.push(`/tournament/${id}/report` as never)} />
            <QuickAction
              icon={exporting ? 'hourglass-outline' : 'download-outline'}
              label="Export Players"
              onPress={exporting ? () => {} : handleExportRoster}
            />
            <QuickAction
              icon="settings-outline"
              label="Tournament Settings"
              onPress={() => router.push(`/tournament/${id}/edit` as never)}
            />
          </View>
        </View>

      </ScrollView>

      <CourtsSheet
        visible={courtsOpen}
        onClose={() => setCourtsOpen(false)}
        tournamentId={id}
        courts={tournament.courts ?? []}
        onSaved={courts => setTournament(prev => (prev ? { ...prev, courts } : prev))}
        autoAssign={tournament?.autoAssignCourts ?? true}
        onAutoAssignChanged={autoAssignCourts => setTournament(prev => (prev ? { ...prev, autoAssignCourts } : prev))}
      />
    </View>
  );
}

// ─── Division status board styles ─────────────────────────────────────────────

const dsbStyles = (th: ThemeRoles) => StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  nameCol: { width: 90, gap: 4 },
  name: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700', lineHeight: 16 },
  levelBadge: {
    alignSelf: 'flex-start', backgroundColor: th.primary,
    borderRadius: shape.badge, paddingHorizontal: 5, paddingVertical: 1,
  },
  levelText: { color: th.onPrimary, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },

  counts: { flex: 1, flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  countItem: { fontSize: text.caption.size, fontWeight: '500' },
  countNum: { color: th.textPrimary, fontWeight: '800' },
  countLabel: { color: th.textSecondary },

  statusCol: { width: 88, alignItems: 'flex-end', gap: 5 },
  barBg: { width: '100%', height: 4, backgroundColor: th.background, borderRadius: 2, overflow: 'hidden' },
  barFill: { height: 4, borderRadius: 2 },
  barGreen: { backgroundColor: th.success },
  barGold: { backgroundColor: th.accent    },
  barRed: { backgroundColor: th.danger  },
});

// ─── Division section header / empty state styles ────────────────────────────

const divsStyles = (th: ThemeRoles) => StyleSheet.create({
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  addBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: shape.pill, borderWidth: 1, borderColor: th.border,
    backgroundColor: th.surface,
  },
  addBtnText: { color: th.textPrimary, fontSize: text.action.size, fontWeight: '800' },

  emptyState: {
    alignItems: 'center', gap: 6, paddingVertical: 28,
    backgroundColor: th.surface, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.border,
  },
  emptyTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  emptySub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center', paddingHorizontal: 24 },
  emptyBtn: {
    marginTop: 4, backgroundColor: th.primary,
    borderRadius: shape.cta, paddingHorizontal: 20, paddingVertical: 8,
  },
  emptyBtnText: { color: th.onPrimary, fontSize: text.action.size, fontWeight: '800' },
});

// ─── Check-in progress card styles ───────────────────────────────────────────

const ci4Styles = (th: ThemeRoles) => StyleSheet.create({
  card: {
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, padding: 16, gap: 10,
  },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  fraction: { color: th.textPrimary, fontSize: text.cardTitle.size, fontWeight: '800' },
  total: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  pct: { color: th.accent, fontSize: text.cardTitle.size, fontWeight: '800' },

  barBg: { height: 8, backgroundColor: th.background, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: 8, backgroundColor: th.success, borderRadius: 4 },

  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  footerText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
});

// ─── Registration health row styles ──────────────────────────────────────────

const rhStyles = (th: ThemeRoles) => StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  rowLast: { borderBottomWidth: 0 },
  statusCol: { width: 112, flexShrink: 0, alignItems: 'flex-start' },
  count: { color: th.textPrimary, fontSize: text.rowValue.size, fontWeight: '800', width: 24, textAlign: 'right', flexShrink: 0 },
  barBg: { flex: 1, minWidth: 72, height: 6, backgroundColor: th.background, borderRadius: 3, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3 },
  pct: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', width: 34, textAlign: 'right', flexShrink: 0 },
});

// ─── Screen styles ────────────────────────────────────────────────────────────

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background },
  scroll: { padding: 16, gap: 4 },

  header: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 16, paddingVertical: 12,
    backgroundColor: th.surface,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  headerTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  headerSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 1 },

  headerActions: {
    flexDirection: 'row', gap: 8,
    paddingHorizontal: 16, paddingVertical: 8,
    backgroundColor: th.surface,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  headerAction: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    borderWidth: 1, borderColor: th.border, borderRadius: shape.cta,
    paddingVertical: 7, paddingHorizontal: 12,
  },
  // Check-In and Bracket size to their own (short) label instead of stretching
  // to an equal third of the row — that slack is what Registrations needs.
  headerActionGrow: { flex: 1 },
  headerActionText: { color: th.textPrimary, fontSize: text.action.size, fontWeight: '800' },

  section: { marginBottom: 20 },
  playRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  playRowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border },
  playName: { flex: 1, color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700' },

  card: {
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, paddingHorizontal: 14,
  },

  divBoard: {
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, paddingHorizontal: 14,
  },

  metricRow: { flexDirection: 'row', gap: 8 },

  // alignItems: 'flex-start' matters here, not just cosmetic — merging the
  // two 3-and-5-item grids into one 8-item flexWrap row hit a real RN/Yoga
  // quirk: flex:1 children default to alignItems:'stretch' on their own line,
  // and with a single 8-item wrap container that produced blown-out,
  // full-screen-tall tiles that never occurred with the smaller separate
  // grids. flex-start lets each tile size to its own content again.
  actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'flex-start' },

  emptyInline: {
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, padding: 20, alignItems: 'center',
  },
  emptyInlineText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
});

// Director-only route. The screen body above is mounted only after
// DirectorOnly confirms the signed-in user directs this tournament, so its
// effects and fetches never run for anyone else.
export default function CommandCenterScreenRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <DirectorOnly tournamentId={id}>
      <CommandCenterScreen />
    </DirectorOnly>
  );
}
