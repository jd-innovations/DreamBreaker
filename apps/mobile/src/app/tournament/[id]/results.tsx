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
import { StatusChip, PickleballIcon } from '@/components';
import { useSession } from '@/hooks/useSession';
import { requireAuth } from '@/lib/authGuard';
import type { Tournament } from '@/lib/tournamentTypes';
import { fetchTournamentById } from '@/lib/supabase/tournaments';
import { fetchDivisionsForTournament } from '@/lib/supabase/divisions';
import { DirectorOnly } from '@/components/DirectorOnly';
import {
  fetchAllBrackets,
  getBracketMatchCounts,
  publishAllBrackets,
  type DirectorBracket,
} from '@/lib/supabase/brackets';
import { useTournamentLive } from '@/hooks/useTournamentLive';

// ─── Theme ────────────────────────────────────────────────────────────────────


// ─── Section header ───────────────────────────────────────────────────────────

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

// ─── Division result card ─────────────────────────────────────────────────────

function DivisionResultCard({ bracket }: { bracket: DirectorBracket }) {
  const dc = useThemedStyles(dcStyles);
  const { roles: th } = useTheme();
  const isComplete = bracket.status === 'completed';
  const isPublished = bracket.publishedAt != null;

  const allMatches = bracket.rounds.flatMap(r => r.matches).filter(
    m => m.participant1 !== null || m.participant2 !== null,
  );
  const completedMatches = allMatches.filter(m => m.status === 'completed').length;

  return (
    <View style={dc.card}>
      {/* Division header */}
      <View style={dc.header}>
        <Text style={dc.divName}>{bracket.divisionName}</Text>
        <StatusChip
          label={isComplete ? 'Complete' : 'In Progress'}
          variant={isComplete ? 'green' : 'gold'}
        />
      </View>

      {/* Matches stat */}
      <View style={dc.statRow}>
        <PickleballIcon size={13} color={th.textSecondary} />
        <Text style={dc.statText}>
          {completedMatches} of {allMatches.length} matches played
        </Text>
      </View>

      {isComplete ? (
        <>
          {/* Champion */}
          <View style={dc.podiumRow}>
            <View style={[dc.podiumBadge, dc.podiumGold]}>
              <Ionicons name="trophy" size={14} color={th.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={dc.podiumTitle}>Champion</Text>
              <Text style={dc.podiumName}>{bracket.championName ?? '—'}</Text>
            </View>
            {isPublished && (
              <View style={dc.publishedBadge}>
                <Ionicons name="checkmark-circle" size={12} color={th.success} />
                <Text style={dc.publishedText}>Published</Text>
              </View>
            )}
          </View>

          {/* Runner-up */}
          <View style={dc.podiumRow}>
            <View style={[dc.podiumBadge, dc.podiumSilver]}>
              <Ionicons name="medal-outline" size={14} color={th.textSecondary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={dc.podiumTitle}>Runner-Up</Text>
              <Text style={dc.podiumName}>{bracket.runnerUpName ?? '—'}</Text>
            </View>
          </View>
        </>
      ) : (
        <View style={dc.pendingRow}>
          <Ionicons name="time-outline" size={13} color={th.accent} />
          <Text style={dc.pendingText}>Division still in progress</Text>
        </View>
      )}
    </View>
  );
}

const dcStyles = (th: ThemeRoles) => StyleSheet.create({
  card: {
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, overflow: 'hidden', marginBottom: 10,
  },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 14, paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  divName: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700' },

  statRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 14, paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  statText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  podiumRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 14, paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  podiumBadge: {
    width: 32, height: 32, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  podiumGold: { backgroundColor: th.accentBg, borderWidth: 1, borderColor: th.accentBorder },
  podiumSilver: { backgroundColor: th.background,   borderWidth: 1, borderColor: th.border },

  podiumTitle: { color: th.textSecondary, fontSize: text.microLabel.size, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase', marginBottom: 2 },
  podiumName: { color: th.textPrimary,    fontSize: text.rowTitle.size, fontWeight: '700' },

  publishedBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  publishedText: { color: th.success, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },

  pendingRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 14, paddingVertical: 12,
    backgroundColor: th.accentBg,
  },
  pendingText: { color: th.accent, fontSize: text.caption.size, fontWeight: '500' },
});

// ─── Main screen ──────────────────────────────────────────────────────────────

function ResultsScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { user, loading: authLoading } = useSession();

  useEffect(() => {
    if (!authLoading && !user) router.replace('/sign-in' as never);
  }, [user, authLoading]);
  const { id } = useLocalSearchParams<{ id: string }>();

  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [brackets, setBrackets]     = useState<DirectorBracket[]>([]);
  const [divCount, setDivCount]     = useState(0);
  const [matchCounts, setMatchCounts] = useState({ total: 0, completed: 0, remaining: 0, completionPct: 0 });
  const [loading, setLoading]       = useState(true);

  const refresh = useCallback(async () => {
    const [t, divs] = await Promise.all([fetchTournamentById(id), fetchDivisionsForTournament(id)]);
    const divNameMap: Record<string, string> = {};
    for (const d of divs ?? []) divNameMap[d.id] = d.name;
    const [bkts, counts] = await Promise.all([
      fetchAllBrackets(id, divNameMap),
      getBracketMatchCounts(id),
    ]);
    setTournament(t);
    setBrackets(bkts);
    setDivCount((divs ?? []).length);
    setMatchCounts(counts);
    setLoading(false);
  }, [id]);

  // Live: any score entered anywhere updates this screen.
  useTournamentLive(id, () => { void refresh(); });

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

  const completedDivs = brackets.filter(b => b.status === 'completed').length;
  const totalDivs     = divCount;
  const allComplete   = completedDivs > 0 && completedDivs === totalDivs;
  const allPublished  = brackets.length > 0 && brackets.every(b => b.publishedAt != null);

  const completedDate = (() => {
    const dates = brackets
      .map(b => b.completedAt)
      .filter(Boolean) as string[];
    if (dates.length === 0) return null;
    const latest = dates.sort().at(-1)!;
    return new Date(latest).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
    });
  })();

  function handlePublish() {
    if (!allComplete) {
      Alert.alert('Not Ready', 'All division brackets must be completed before publishing results.');
      return;
    }
    requireAuth(user?.id, () => Alert.alert(
      'Publish Results',
      'This will publish all division champions and results. Continue?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Publish',
          onPress: () => {
            publishAllBrackets(tournament!.id)
              .then(() => refresh())
              .then(() => Alert.alert('Results Published!', 'Tournament results are now published.'));
          },
        },
      ],
    ));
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
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.title} numberOfLines={1}>Tournament Results</Text>
          <Text style={s.sub} numberOfLines={1}>{tournament.name}</Text>
        </View>
        {completedDate && (
          <View style={s.dateBadge}>
            <Ionicons name="calendar-outline" size={12} color={th.textSecondary} />
            <Text style={s.dateText}>{completedDate}</Text>
          </View>
        )}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 32 }]}
      >

        {/* ── Section A: Tournament summary ── */}
        <View style={s.section}>
          <SectionHeader title="Tournament Summary" icon="grid-outline" />

          <View style={s.summaryGrid}>
            <View style={s.summaryCard}>
              <Text style={s.summaryVal}>{totalDivs}</Text>
              <Text style={s.summaryLabel}>DIVISIONS</Text>
            </View>
            <View style={s.summaryCard}>
              <Text style={[s.summaryVal, completedDivs === totalDivs && { color: th.success }]}>
                {completedDivs}
              </Text>
              <Text style={s.summaryLabel}>COMPLETED</Text>
            </View>
            <View style={s.summaryCard}>
              <Text style={[s.summaryVal, { color: th.success }]}>{matchCounts.completed}</Text>
              <Text style={s.summaryLabel}>MATCHES PLAYED</Text>
            </View>
            <View style={s.summaryCard}>
              <Text style={[s.summaryVal, { color: matchCounts.completionPct === 100 ? th.success : th.accent }]}>
                {matchCounts.completionPct}%
              </Text>
              <Text style={s.summaryLabel}>COMPLETION</Text>
            </View>
          </View>
        </View>

        {/* ── Section B: Division results ── */}
        <View style={s.section}>
          <SectionHeader title="Division Results" icon="trophy-outline" />

          {brackets.length === 0 ? (
            <View style={s.empty}>
              <Ionicons name="git-branch-outline" size={40} color={th.textSecondary} />
              <Text style={s.emptyTitle}>No brackets generated</Text>
              <Text style={s.emptySub}>Go to Brackets and generate brackets for each division.</Text>
              <TouchableOpacity
                style={s.emptyBtn}
                activeOpacity={0.8}
                onPress={() => router.push(`/tournament/${tournament.id}/brackets` as never)}
              >
                <Text style={s.emptyBtnText}>View Brackets</Text>
              </TouchableOpacity>
            </View>
          ) : (
            brackets.map(b => <DivisionResultCard key={b.id} bracket={b} />)
          )}
        </View>

        {/* ── Section C: Publish ── */}
        {brackets.length > 0 && (
          <View style={s.section}>
            <SectionHeader title="Publish Results" icon="share-outline" />

            <View style={s.publishCard}>
              {allPublished ? (
                <View style={s.publishedRow}>
                  <Ionicons name="checkmark-circle" size={24} color={th.success} />
                  <Text style={s.publishedMsg}>Results have been published.</Text>
                </View>
              ) : (
                <>
                  <Text style={s.publishDesc}>
                    {allComplete
                      ? 'All brackets are complete. Publish results to make champions visible to players.'
                      : `${completedDivs} of ${totalDivs} divisions complete. Complete all brackets before publishing.`}
                  </Text>
                  <TouchableOpacity
                    style={[s.publishBtn, !allComplete && s.publishBtnDisabled]}
                    activeOpacity={allComplete ? 0.85 : 1}
                    onPress={handlePublish}
                  >
                    <Ionicons name="share-outline" size={18} color={allComplete ? th.onPrimary : th.textSecondary} />
                    <Text style={[s.publishBtnText, !allComplete && s.publishBtnTextDisabled]}>
                      Publish Results
                    </Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>
        )}

        {/* ── Return to command center ── */}
        <TouchableOpacity
          style={s.ccBtn}
          activeOpacity={0.8}
          onPress={() => router.push(`/tournament/${tournament.id}/command-center` as never)}
        >
          <Ionicons name="grid-outline" size={16} color={th.textPrimary} />
          <Text style={s.ccBtnText}>Return to Command Center</Text>
        </TouchableOpacity>

      </ScrollView>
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
  dateBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dateText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  section: { marginBottom: 20 },

  summaryGrid: { flexDirection: 'row', gap: 8 },
  summaryCard: {
    flex: 1, backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, alignItems: 'center', paddingVertical: 14, gap: 4,
  },
  summaryVal: { color: th.textPrimary, fontSize: text.cardTitle.size, fontWeight: '800' },
  summaryLabel: { color: th.textSecondary, fontSize: 9, fontWeight: '700', letterSpacing: 0.4 },

  empty: {
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, padding: 32,
    alignItems: 'center', gap: 8,
  },
  emptyTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  emptySub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center' },
  emptyBtn: {
    backgroundColor: th.primary, borderRadius: shape.cta,
    paddingHorizontal: 20, paddingVertical: 11, marginTop: 4,
  },
  emptyBtnText: { color: th.onPrimary, fontSize: text.action.size, fontWeight: '800' },

  publishCard: {
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, padding: 16, gap: 14,
  },
  publishDesc: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 18 },
  publishBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: th.primary, borderRadius: shape.cta, paddingVertical: 15,
  },
  publishBtnDisabled: { backgroundColor: th.background, borderWidth: 1, borderColor: th.border },
  publishBtnText: { color: th.onPrimary, fontSize: text.actionLarge.size, fontWeight: '800' },
  publishBtnTextDisabled: { color: th.textSecondary },

  publishedRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  publishedMsg: { color: th.success, fontSize: text.rowTitle.size, fontWeight: '700' },

  ccBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    borderWidth: 1, borderColor: th.border, borderRadius: shape.cta,
    paddingVertical: 14, backgroundColor: th.surface,
  },
  ccBtnText: { color: th.textPrimary, fontSize: text.action.size, fontWeight: '800' },
});

// Director-only route. The screen body above is mounted only after
// DirectorOnly confirms the signed-in user directs this tournament, so its
// effects and fetches never run for anyone else.
export default function ResultsScreenRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <DirectorOnly tournamentId={id}>
      <ResultsScreen />
    </DirectorOnly>
  );
}
