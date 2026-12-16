import React, { useCallback, useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, Alert, ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { StatusChip } from '@/components';
import { useSession } from '@/hooks/useSession';
import { requireAuth } from '@/lib/authGuard';
import type { Tournament } from '@/lib/tournamentTypes';
import { fetchTournamentById } from '@/lib/supabase/tournaments';
import { fetchDivisionsForTournament, type DivisionData } from '@/lib/supabase/divisions';
import { fetchTournamentRegistrations } from '@/lib/supabase/registrations';
import type { TournamentRegistration } from '@/lib/registrationStore';
import { DirectorOnly } from '@/components/DirectorOnly';
import {
  createBracket,
  fetchAllBrackets,
  hasBracket,
  type DirectorBracket,
} from '@/lib/supabase/brackets';
import { confirmBracketFormat } from '@/lib/tournamentFormats';
import { createPools, fetchPoolProgress, playableTeams, poolsHaveScores, suggestPoolCount, DEFAULT_ADVANCE_PER_POOL } from '@/lib/supabase/pools';
import { PoolSetupSheet } from '@/components/PoolSetupSheet';
import { DivisionPlayChip, DivisionPlayControl, playState } from '@/components/DivisionPlayControl';
import { fetchCourtsInUse, onCourtByDivision } from '@/lib/supabase/matches';

// ─── Theme ────────────────────────────────────────────────────────────────────


// ─── Helpers ──────────────────────────────────────────────────────────────────

function bracketStatusVariant(
  b: DirectorBracket | null,
): 'gray' | 'gold' | 'green' {
  if (!b) return 'gray';
  if (b.status === 'completed')   return 'green';
  if (b.status === 'in_progress') return 'gold';
  return 'gold';
}

function bracketStatusLabel(b: DirectorBracket | null): string {
  if (!b) return 'Not Generated';
  if (b.status === 'completed')   return 'Completed';
  if (b.status === 'in_progress') return 'In Progress';
  return 'Ready';
}

// ─── Division bracket card ────────────────────────────────────────────────────

function DivisionBracketCard({
  division,
  bracket,
  registrations,
  onGenerate,
  onView,
  poolMode = false,
  poolProgress,
  onSetupPools,
  onPlayChanged,
  onCourt = 0,
}: {
  division: DivisionData;
  bracket: DirectorBracket | null;
  registrations: TournamentRegistration[];
  onGenerate: () => void;
  onView: () => void;
  /** Tournament format is Pool → Bracket: this division starts with pools. */
  poolMode?: boolean;
  poolProgress?: { total: number; completed: number };
  onSetupPools?: () => void;
  onPlayChanged?: () => void;
  /** This division's unfinished matches holding a court. */
  onCourt?: number;
}) {
  const dbc = useThemedStyles(dbcStyles);
  const { roles: th } = useTheme();
  const registeredCount = registrations.filter(
    r => r.status === 'registered' || r.status === 'checked_in',
  ).length;
  const checkedInCount  = registrations.filter(r => r.status === 'checked_in').length;
  const waitlistedCount = registrations.filter(r => r.status === 'waitlisted').length;
  const eligibleCount   = registeredCount;

  const canGenerate = eligibleCount >= 4;

  return (
    <View style={dbc.card}>
      {/* Header */}
      <View style={dbc.header}>
        <View style={{ flex: 1 }}>
          <Text style={dbc.name}>{division.name}</Text>
          <View style={dbc.levelRow}>
            <View style={[dbc.levelBadge, division.levelNavy && dbc.levelBadgeNavy]}>
              <Text style={[dbc.levelText, division.levelNavy && dbc.levelTextNavy]}>
                {division.level}
              </Text>
            </View>
          </View>
        </View>
        {poolMode && !bracket && poolProgress ? (
          <StatusChip
            label={poolProgress.completed === poolProgress.total
              ? 'Pools done'
              : `Pools ${poolProgress.completed}/${poolProgress.total}`}
            variant={poolProgress.completed === poolProgress.total ? 'green' : 'gold'}
          />
        ) : (
          <StatusChip
            label={bracketStatusLabel(bracket)}
            variant={bracket ? bracketStatusVariant(bracket) : 'gray'}
          />
        )}
      </View>

      {/* Play status: only live divisions get courts (20260928180000) */}
      <View style={dbc.playRow}>
        <DivisionPlayChip state={playState(division.playStatus, bracket?.status === 'completed')} onCourt={onCourt} />
        <DivisionPlayControl
          divisionId={division.id}
          state={playState(division.playStatus, bracket?.status === 'completed')}
          onChanged={() => onPlayChanged?.()}
          compact
        />
      </View>

      {/* Stats row */}
      <View style={dbc.stats}>
        <View style={dbc.stat}>
          <Text style={[dbc.statNum, { color: th.accent }]}>{registeredCount}</Text>
          <Text style={dbc.statLabel}>REGISTERED</Text>
        </View>
        <View style={dbc.statDiv} />
        <View style={dbc.stat}>
          <Text style={[dbc.statNum, { color: th.success }]}>{checkedInCount}</Text>
          <Text style={dbc.statLabel}>CHECKED IN</Text>
        </View>
        <View style={dbc.statDiv} />
        <View style={dbc.stat}>
          <Text style={dbc.statNum}>{waitlistedCount}</Text>
          <Text style={dbc.statLabel}>WAITLISTED</Text>
        </View>
        <View style={dbc.statDiv} />
        <View style={dbc.stat}>
          <Text style={[dbc.statNum, { color: th.textPrimary }]}>
            {bracket ? bracket.bracketSize : '—'}
          </Text>
          <Text style={dbc.statLabel}>BRACKET SIZE</Text>
        </View>
      </View>

      {!canGenerate && (
        <View style={dbc.warningRow}>
          <Ionicons name="alert-circle-outline" size={13} color={th.accent} />
          <Text style={dbc.warningText}>Need at least 4 registered or checked-in players</Text>
        </View>
      )}

      {/* Actions */}
      <View style={dbc.actions}>
        {poolMode && !bracket ? (
          poolProgress ? (
            <>
              <TouchableOpacity style={dbc.viewBtn} activeOpacity={0.8} onPress={onView}>
                <Ionicons name="grid-outline" size={15} color={th.onPrimary} />
                <Text style={dbc.viewBtnText}>View Pools</Text>
              </TouchableOpacity>
              <TouchableOpacity style={dbc.regenBtn} activeOpacity={0.8} onPress={onSetupPools}>
                <Ionicons name="refresh-outline" size={15} color={th.textPrimary} />
                <Text style={dbc.regenBtnText}>Redo Pools</Text>
              </TouchableOpacity>
            </>
          ) : (
            <TouchableOpacity
              style={[dbc.generateBtn, !canGenerate && dbc.btnDisabled]}
              activeOpacity={canGenerate ? 0.8 : 1}
              onPress={canGenerate ? onSetupPools : undefined}
            >
              <Ionicons name="grid-outline" size={15} color={canGenerate ? th.onPrimary : th.textSecondary} />
              <Text style={[dbc.generateBtnText, !canGenerate && dbc.btnTextDisabled]}>Generate Pools</Text>
            </TouchableOpacity>
          )
        ) : bracket ? (
          <>
            <TouchableOpacity style={dbc.viewBtn} activeOpacity={0.8} onPress={onView}>
              <Ionicons name="git-branch-outline" size={15} color={th.onPrimary} />
              <Text style={dbc.viewBtnText}>View Bracket</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={dbc.regenBtn}
              activeOpacity={0.8}
              // A bracket built from pools is rebuilt from pools, on the
              // division screen (Pools tab), never re-seeded by registration.
              onPress={poolMode && poolProgress ? onView : onGenerate}
            >
              <Ionicons name="refresh-outline" size={15} color={th.textPrimary} />
              <Text style={dbc.regenBtnText}>Regenerate</Text>
            </TouchableOpacity>
          </>
        ) : (
          <TouchableOpacity
            style={[dbc.generateBtn, !canGenerate && dbc.btnDisabled]}
            activeOpacity={canGenerate ? 0.8 : 1}
            onPress={canGenerate ? onGenerate : undefined}
          >
            <Ionicons
              name="git-branch-outline"
              size={15}
              color={canGenerate ? th.onPrimary : th.textSecondary}
            />
            <Text style={[dbc.generateBtnText, !canGenerate && dbc.btnTextDisabled]}>
              Generate Bracket
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const dbcStyles = (th: ThemeRoles) => StyleSheet.create({
  playRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: 12,
  },
  card: {
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, padding: 16, marginBottom: 12,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 14 },
  name: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800', marginBottom: 6 },
  levelRow: { flexDirection: 'row' },
  levelBadge: {
    borderRadius: shape.badge, paddingHorizontal: 8, paddingVertical: 2,
    borderWidth: 1, borderColor: th.border, backgroundColor: th.background,
  },
  levelBadgeNavy: { backgroundColor: th.primary, borderColor: th.textPrimary },
  levelText: { color: th.textSecondary, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },
  levelTextNavy: { color: th.onPrimary },

  stats: { flexDirection: 'row', marginBottom: 12 },
  stat: { flex: 1, alignItems: 'center', gap: 3 },
  statDiv: { width: StyleSheet.hairlineWidth, backgroundColor: th.border },
  statNum: { color: th.textPrimary, fontSize: text.statValueSm.size, fontWeight: '900' },
  statLabel: { color: th.textSecondary, fontSize: 9, fontWeight: '700', letterSpacing: 0.4 },

  warningRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: th.accentBg, borderRadius: shape.panel,
    paddingHorizontal: 10, paddingVertical: 7, marginBottom: 12,
    borderWidth: 1, borderColor: th.accentBorder,
  },
  warningText: { color: th.accent, fontSize: text.caption.size, fontWeight: '500', flex: 1 },

  actions: { flexDirection: 'row', gap: 8 },

  generateBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
    backgroundColor: th.primary, borderRadius: shape.cta, paddingVertical: 12,
  },
  generateBtnText: { color: th.onPrimary, fontSize: text.action.size, fontWeight: '800' },

  viewBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
    backgroundColor: th.primary, borderRadius: shape.cta, paddingVertical: 12,
  },
  viewBtnText: { color: th.onPrimary, fontSize: text.action.size, fontWeight: '800' },

  regenBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
    borderWidth: 1, borderColor: th.border, borderRadius: shape.cta,
    paddingVertical: 12, paddingHorizontal: 16,
  },
  regenBtnText: { color: th.textPrimary, fontSize: text.action.size, fontWeight: '800' },

  btnDisabled: { backgroundColor: th.background, borderWidth: 1, borderColor: th.border },
  btnTextDisabled: { color: th.textSecondary },
});

// ─── Main screen ──────────────────────────────────────────────────────────────

function BracketsScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, loading: authLoading } = useSession();

  useEffect(() => {
    if (!authLoading && !user) router.replace('/sign-in' as never);
  }, [user, authLoading]);

  const [tournament, setTournament]     = useState<Tournament | null>(null);
  const [divisions, setDivisions]       = useState<DivisionData[]>([]);
  const [brackets, setBrackets]         = useState<DirectorBracket[]>([]);
  const [registrations, setRegistrations] = useState<TournamentRegistration[]>([]);
  const [loading, setLoading]           = useState(true);
  const [poolProgress, setPoolProgress] = useState<Record<string, { total: number; completed: number }>>({});
  const [poolSetup, setPoolSetup]       = useState<{ divisionId: string; hasScores: boolean } | null>(null);
  const [onCourt, setOnCourt]           = useState<Map<string, number>>(new Map());

  const refresh = useCallback(async () => {
    const [t, divs, regs] = await Promise.all([
      fetchTournamentById(id),
      fetchDivisionsForTournament(id),
      fetchTournamentRegistrations(id),
    ]);
    const divNameMap: Record<string, string> = {};
    for (const d of divs ?? []) divNameMap[d.id] = d.name;
    const [bkts, pools, inUse] = await Promise.all([fetchAllBrackets(id, divNameMap), fetchPoolProgress(id), fetchCourtsInUse(id)]);
    setOnCourt(onCourtByDivision(inUse));
    setPoolProgress(pools);
    setTournament(t);
    setDivisions(divs ?? []);
    setBrackets(bkts);
    setRegistrations(regs);
    setLoading(false);
  }, [id]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    refresh().then(() => { if (!active) return; }).catch(() => setLoading(false));
    return () => { active = false; };
  }, [refresh]));

  if (loading || !tournament) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: th.background }}>
        <ActivityIndicator color={th.accent} size="large" />
      </View>
    );
  }

  function handleGenerate(divisionId: string) {
    requireAuth(user?.id, () => confirmBracketFormat(tournament?.tournamentFormat, () => {
      const existing = brackets.find(b => b.divisionId === divisionId);
      const division = divisions.find(d => d.id === divisionId);
      const divRegs  = registrations.filter(r => r.divisionId === divisionId);

      if (existing) {
        Alert.alert(
          'Regenerate Bracket',
          'This will delete the current bracket and create a new one. All court assignments and match results will be lost.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Regenerate',
              style: 'destructive',
              onPress: () => {
                createBracket(tournament!.id, divisionId, division?.name ?? '', divRegs)
                  .then(() => refresh());
              },
            },
          ],
        );
      } else {
        createBracket(tournament!.id, divisionId, division?.name ?? '', divRegs)
          .then(() => refresh());
      }
    }));
  }

  // Pool Play → Bracket: pools first (20260928170000). Teams go in by rating.
  async function openPoolSetup(divisionId: string) {
    const hasScores = poolProgress[divisionId]
      ? await poolsHaveScores(id, divisionId)
      : false;
    setPoolSetup({ divisionId, hasScores });
  }

  async function handleCreatePools(poolCount: number, advancePerPool: number) {
    if (!poolSetup || !tournament) return;
    const divisionId = poolSetup.divisionId;
    await new Promise<void>(resolve => requireAuth(user?.id, async () => {
      const result = await createPools({
        tournamentId: tournament.id,
        divisionId,
        registrations,
        poolCount,
        advancePerPool,
      });
      if (!result.ok) {
        Alert.alert('Pools not created', result.error);
      } else {
        setPoolSetup(null);
        await refresh();
        handleView(divisionId);
      }
      resolve();
    }));
  }

  function handleView(divisionId: string) {
    router.push(
      `/tournament/${tournament!.id}/division-bracket?divisionId=${divisionId}` as never,
    );
  }

  // Derived summary values
  const generatedCount = divisions.filter(d => hasBracket !== undefined && brackets.some(b => b.divisionId === d.id)).length;
  const readyCount = divisions.filter(d => {
    const eligible = registrations.filter(
      r => r.divisionId === d.id && (r.status === 'registered' || r.status === 'checked_in'),
    ).length;
    return eligible >= 4;
  }).length;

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
          <Text style={s.title}>Brackets</Text>
          <Text style={s.sub}>Tournament Operations</Text>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 32 }]}
      >
        {/* ── Summary card ── */}
        <View style={s.summaryCard}>
          <Text style={s.summaryTournament} numberOfLines={1}>{tournament.name}</Text>
          <View style={s.summaryRow}>
            <View style={s.summaryItem}>
              <Text style={s.summaryNum}>{divisions.length}</Text>
              <Text style={s.summaryLabel}>DIVISIONS</Text>
            </View>
            <View style={s.summaryDiv} />
            <View style={s.summaryItem}>
              <Text style={[s.summaryNum, { color: generatedCount === divisions.length && divisions.length > 0 ? th.success : th.textPrimary }]}>
                {generatedCount}
              </Text>
              <Text style={s.summaryLabel}>GENERATED</Text>
            </View>
            <View style={s.summaryDiv} />
            <View style={s.summaryItem}>
              <Text style={s.summaryNum}>{readyCount}</Text>
              <Text style={s.summaryLabel}>READY DIVS</Text>
            </View>
            <View style={s.summaryDiv} />
            <View style={s.summaryItem}>
              <Text style={[s.summaryNum, { color: th.accent }]}>
                {generatedCount === divisions.length && divisions.length > 0 ? '✓' : `${divisions.length - generatedCount}`}
              </Text>
              <Text style={s.summaryLabel}>
                {generatedCount === divisions.length && divisions.length > 0 ? 'ALL READY' : 'REMAINING'}
              </Text>
            </View>
          </View>
        </View>

        {/* ── Division bracket cards ── */}
        {divisions.length === 0 ? (
          <View style={s.empty}>
            <Ionicons name="layers-outline" size={48} color={th.textSecondary} />
            <Text style={s.emptyTitle}>No divisions configured</Text>
            <Text style={s.emptySub}>Divisions will appear once configured for this tournament.</Text>
          </View>
        ) : (
          divisions.map(div => {
            const bracket = brackets.find(b => b.divisionId === div.id) ?? null;
            const divRegs = registrations.filter(r => r.divisionId === div.id);
            return (
              <DivisionBracketCard
                key={div.id}
                division={div}
                bracket={bracket}
                registrations={divRegs}
                onGenerate={() => handleGenerate(div.id)}
                onView={() => handleView(div.id)}
                poolMode={tournament?.tournamentFormat === 'pool_bracket'}
                poolProgress={poolProgress[div.id]}
                onSetupPools={() => { void openPoolSetup(div.id); }}
                onPlayChanged={() => { void refresh(); }}
                onCourt={onCourt.get(div.id) ?? 0}
              />
            );
          })
        )}
      </ScrollView>

      {poolSetup && (() => {
        const div = divisions.find(d => d.id === poolSetup.divisionId);
        const teamCount = playableTeams(registrations.filter(r => r.divisionId === poolSetup.divisionId)).length;
        return (
          <PoolSetupSheet
            visible
            onClose={() => setPoolSetup(null)}
            divisionName={div?.name ?? ''}
            teamCount={teamCount}
            defaultPoolCount={suggestPoolCount(teamCount, tournament?.poolCount)}
            defaultAdvance={DEFAULT_ADVANCE_PER_POOL}
            hasScores={poolSetup.hasScores}
            onConfirm={handleCreatePools}
          />
        );
      })()}
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background },
  scroll: { padding: 16, gap: 4 },

  header: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 16, paddingVertical: 12,
    backgroundColor: th.surface,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  title: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  sub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 1 },

  summaryCard: {
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, padding: 16, marginBottom: 16,
  },
  summaryTournament: {
    color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800', marginBottom: 14,
  },
  summaryRow: { flexDirection: 'row' },
  summaryItem: { flex: 1, alignItems: 'center', gap: 4 },
  summaryDiv: { width: StyleSheet.hairlineWidth, backgroundColor: th.border },
  summaryNum: { color: th.textPrimary, fontSize: text.statValueSm.size, fontWeight: '900' },
  summaryLabel: { color: th.textSecondary, fontSize: 9, fontWeight: '700', letterSpacing: 0.4 },

  empty: {
    alignItems: 'center', justifyContent: 'center',
    paddingVertical: 64, gap: 10,
  },
  emptyTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  emptySub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center', paddingHorizontal: 24 },
});

// Director-only route. The screen body above is mounted only after
// DirectorOnly confirms the signed-in user directs this tournament, so its
// effects and fetches never run for anyone else.
export default function BracketsScreenRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <DirectorOnly tournamentId={id}>
      <BracketsScreen />
    </DirectorOnly>
  );
}
