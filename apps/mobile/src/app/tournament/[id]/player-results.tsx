import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, Share, Alert, ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { StatusChip, PickleballIcon } from '@/components';
import type { Tournament } from '@/lib/tournamentTypes';
import { fetchTournamentById } from '@/lib/supabase/tournaments';
import { fetchDivisionsForTournament } from '@/lib/supabase/divisions';
import {
  fetchAllBrackets,
  getBracketMatchCounts,
  type DirectorBracket,
} from '@/lib/supabase/brackets';
import {
  getTournamentStatus,
  getTournamentStatusInfo,
  type TournamentStatusKey,
} from '@/lib/tournamentStatus';
import { useSession } from '@/hooks/useSession';
import {
  buildPpaArizonaPreview,
  PPA_ARIZONA_PREVIEW_ID,
} from '@/lib/replays/ppaArizonaWomensDoubles';
import { useTournamentLive } from '@/hooks/useTournamentLive';

// ─── Player identity ──────────────────────────────────────────────────────────

// Updated per render from useSession
let _currentPlayerName = '';

function isMe(name: string | undefined): boolean {
  return !!name && !!_currentPlayerName &&
    name.trim().toLowerCase() === _currentPlayerName.trim().toLowerCase();
}

// ─── Theme ────────────────────────────────────────────────────────────────────


// ─── YOU badge ────────────────────────────────────────────────────────────────

function YouBadge() {
  const yb = useThemedStyles(ybStyles);
  return (
    <View style={yb.badge}>
      <Text style={yb.text}>YOU</Text>
    </View>
  );
}

const ybStyles = (th: ThemeRoles) => StyleSheet.create({
  badge: {
    backgroundColor: th.accent, borderRadius: shape.badge,
    paddingHorizontal: 5, paddingVertical: 1,
  },
  text: { color: th.onGold, fontSize: 9, fontWeight: '900', letterSpacing: 0.4 },
});

// ─── Summary card grid ────────────────────────────────────────────────────────

function SummaryCard({
  label, value, accent, success: successProp,
}: {
  label: string;
  value: string;
  accent?: boolean;
  success?: boolean;
}) {
  const sc = useThemedStyles(scStyles);
  const { roles: th } = useTheme();
  const bg    = accent ? th.accentBg  : successProp ? th.successBg : th.surface;
  const bdr   = accent ? th.accentBorder : successProp ? th.successBorder : th.border;
  const color = accent ? th.accent   : successProp ? th.success   : th.textPrimary;
  return (
    <View style={[sc.card, { backgroundColor: bg, borderColor: bdr }]}>
      <Text style={[sc.value, { color }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={sc.label}>{label}</Text>
    </View>
  );
}

const scStyles = (th: ThemeRoles) => StyleSheet.create({
  card: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderRadius: shape.card,
    paddingVertical: 14, paddingHorizontal: 4, gap: 4, minHeight: 76,
  },
  value: { fontSize: text.cardTitle.size, fontWeight: '800' },
  label: { color: th.textSecondary, fontSize: 9, fontWeight: '700', letterSpacing: 0.5, textAlign: 'center' },
});

// ─── Podium row ───────────────────────────────────────────────────────────────

function PodiumRow({
  rank, name, isHighlighted,
}: { rank: 1 | 2; name: string | undefined; isHighlighted: boolean }) {
  const pod = useThemedStyles(podStyles);
  const { roles: th } = useTheme();
  const isChamp = rank === 1;
  const icon    = isChamp ? 'trophy'        : 'medal-outline';
  const badgeBg = isChamp ? th.accentBg        : th.background;
  const badgeBd = isChamp ? th.accentBorder    : th.border;
  const iconCol = isChamp ? th.accent          : th.textSecondary;
  const rankLbl = isChamp ? 'Champion'      : 'Runner-Up';

  if (!name) return null;

  return (
    <View style={[
      pod.row,
      isHighlighted && pod.rowHighlight,
      isChamp && pod.rowChamp,
    ]}>
      <View style={[pod.badge, { backgroundColor: badgeBg, borderColor: badgeBd }]}>
        <Ionicons name={icon as never} size={16} color={iconCol} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={pod.rankLabel}>{rankLbl}</Text>
        <Text style={pod.name} numberOfLines={1}>{name}</Text>
      </View>
      {isHighlighted && <YouBadge />}
    </View>
  );
}

const podStyles = (th: ThemeRoles) => StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 14, paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  rowChamp: { backgroundColor: th.accentBg },
  rowHighlight: {
    borderWidth: 1.5, borderColor: th.accent, borderRadius: shape.cta,
    marginHorizontal: 10, marginVertical: 4,
    shadowColor: th.accent, shadowOpacity: 0.30, shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 }, elevation: 4,
  },
  badge: {
    width: 36, height: 36, borderRadius: 18,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
    borderWidth: 1,
  },
  rankLabel: { color: th.textSecondary, fontSize: text.microLabel.size, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase', marginBottom: 2 },
  name: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700' },
});

// ─── Division result card ─────────────────────────────────────────────────────

function DivisionResultCard({
  bracket,
}: { bracket: DirectorBracket }) {
  const dc = useThemedStyles(dcStyles);
  const { roles: th } = useTheme();
  const [expanded, setExpanded] = useState(false);

  const allMatches = bracket.rounds.flatMap(r => r.matches).filter(
    m => m.participant1 !== null || m.participant2 !== null,
  );
  const completedMatches = allMatches.filter(m => m.status === 'completed');
  const finalMatch = completedMatches.length > 0
    ? completedMatches[completedMatches.length - 1]
    : null;

  const meIsChamp    = isMe(bracket.championName);
  const meIsRunnerUp = isMe(bracket.runnerUpName);
  const meInvolved   = meIsChamp || meIsRunnerUp;

  return (
    <View style={[dc.card, meInvolved && dc.cardMe]}>
      {/* ── Card header ── */}
      <TouchableOpacity
        style={dc.header}
        activeOpacity={0.8}
        onPress={() => setExpanded(v => !v)}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={dc.divName} numberOfLines={1}>{bracket.divisionName}</Text>
          <Text style={dc.matchStat}>
            {completedMatches.length} match{completedMatches.length !== 1 ? 'es' : ''} played
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {bracket.publishedAt && (
            <View style={dc.publishedBadge}>
              <Ionicons name="checkmark-circle" size={12} color={th.success} />
              <Text style={dc.publishedText}>Published</Text>
            </View>
          )}
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={th.textSecondary}
          />
        </View>
      </TouchableOpacity>

      {/* ── Podium ── */}
      <PodiumRow rank={1} name={bracket.championName} isHighlighted={meIsChamp} />
      <PodiumRow rank={2} name={bracket.runnerUpName} isHighlighted={meIsRunnerUp} />

      {/* ── Expanded detail (Phase 6) ── */}
      {expanded && (
        <View style={dc.expandSection}>
          {/* Final match score */}
          {finalMatch && finalMatch.score1 !== undefined && finalMatch.score2 !== undefined && (
            <View style={dc.expandRow}>
              <PickleballIcon size={13} color={th.textSecondary} />
              <Text style={dc.expandLabel}>Final Score</Text>
              <Text style={dc.expandValue}>
                {finalMatch.score1} – {finalMatch.score2}
              </Text>
            </View>
          )}

          {/* Bracket size */}
          <View style={dc.expandRow}>
            <Ionicons name="git-branch-outline" size={13} color={th.textSecondary} />
            <Text style={dc.expandLabel}>Bracket Size</Text>
            <Text style={dc.expandValue}>{bracket.bracketSize} players</Text>
          </View>

          {/* Participants count */}
          <View style={dc.expandRow}>
            <Ionicons name="people-outline" size={13} color={th.textSecondary} />
            <Text style={dc.expandLabel}>Participants</Text>
            <Text style={dc.expandValue}>{bracket.participants.length} registered</Text>
          </View>

          {/* Rounds played */}
          <View style={dc.expandRow}>
            <Ionicons name="list-outline" size={13} color={th.textSecondary} />
            <Text style={dc.expandLabel}>Rounds</Text>
            <Text style={dc.expandValue}>{bracket.rounds.length} rounds</Text>
          </View>

          {/* Round-by-round summary */}
          {bracket.rounds.map(round => {
            const roundMatches = round.matches.filter(
              m => m.participant1 !== null || m.participant2 !== null,
            );
            const done = roundMatches.filter(m => m.status === 'completed').length;
            return (
              <View key={round.id} style={dc.roundRow}>
                <Text style={dc.roundName}>{round.roundName}</Text>
                <Text style={dc.roundStat}>{done}/{roundMatches.length} completed</Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const dcStyles = (th: ThemeRoles) => StyleSheet.create({
  card: {
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, overflow: 'hidden', marginBottom: 12,
  },
  cardMe: {
    borderColor: th.accent, borderWidth: 1.5,
    shadowColor: th.accent, shadowOpacity: 0.20, shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 }, elevation: 4,
  },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 14, paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  divName: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800', marginBottom: 2 },
  matchStat: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  publishedBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  publishedText: { color: th.success, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },

  expandSection: {
    backgroundColor: th.background, paddingHorizontal: 14, paddingVertical: 12, gap: 0,
  },
  expandRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  expandLabel: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', flex: 1 },
  expandValue: { color: th.textPrimary,    fontSize: text.rowValue.size, fontWeight: '800' },

  roundRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  roundName: { color: th.textPrimary,    fontSize: text.caption.size, fontWeight: '500' },
  roundStat: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
});

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function PlayerResultsScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const isReplayPreview = __DEV__ && id === PPA_ARIZONA_PREVIEW_ID;

  const [tournament, setTournament]             = useState<Tournament | null>(null);
  const [brackets, setBrackets]                 = useState<DirectorBracket[]>([]);
  const [divCount, setDivCount]                 = useState(0);
  const [matchCounts, setMatchCounts]           = useState({ total: 0, completed: 0, remaining: 0, completionPct: 0 });
  const [tournamentStatusKey, setTournamentStatusKey] = useState<TournamentStatusKey>('open');
  const [loading, setLoading]                   = useState(true);

  const refresh = useCallback(async () => {
    if (isReplayPreview) {
      const preview = buildPpaArizonaPreview();
      if (preview) {
        setTournament(preview.tournament);
        setBrackets(preview.brackets);
        setDivCount(preview.brackets.length);
        setMatchCounts(preview.matchCounts);
        setTournamentStatusKey('completed');
      }
      setLoading(false);
      return;
    }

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
    if (t) setTournamentStatusKey(getTournamentStatus(t));
    setLoading(false);
  }, [id, isReplayPreview]);

  // Live: any score entered anywhere updates this screen.
  useTournamentLive(id, () => { void refresh(); });

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    refresh().then(() => { if (!active) return; }).catch(() => setLoading(false));
    return () => { active = false; };
  }, [refresh]));

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: th.background }}>
        <ActivityIndicator color={th.accent} size="large" />
      </View>
    );
  }

  _currentPlayerName = (user as { user_metadata?: { full_name?: string } } | null)?.user_metadata?.full_name ?? '';

  const completed = tournamentStatusKey === 'completed';

  // ── Not completed — empty state ──────────────────────────────────────────

  if (!completed) {
    return (
      <View style={s.root}>
        <StatusBar style={statusBarStyle} />
        {/* Safe-area inset on the HEADER, not the root, so the white header
          colour runs to the top of the screen. Pattern from wallet.tsx. */}
      <View style={[s.header, { paddingTop: insets.top + 13 }]}>
          <TouchableOpacity style={s.backBtn} onPress={() => router.back()} activeOpacity={0.7}>
            <Ionicons name="chevron-back" size={24} color={th.textPrimary} />
          </TouchableOpacity>
          <Text style={s.title}>Results</Text>
        </View>
        <View style={s.emptyRoot}>
          <View style={s.emptyIconWrap}>
            <Ionicons name="hourglass-outline" size={44} color={th.textSecondary} />
          </View>
          <Text style={s.emptyTitle}>Results not available yet</Text>
          <Text style={s.emptySub}>
            Tournament results will appear here once the director completes all brackets and publishes the final standings.
          </Text>
          <TouchableOpacity
            style={s.emptyBtn}
            activeOpacity={0.85}
            onPress={() => router.back()}
          >
            <Ionicons name="arrow-back" size={16} color={th.onPrimary} />
            <Text style={s.emptyBtnText}>Back to Tournament</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ── Derived values ───────────────────────────────────────────────────────

  const sorted = [...brackets].sort((a, b) =>
    a.divisionName.localeCompare(b.divisionName),
  );
  const completedBrackets  = brackets.filter(b => b.status === 'completed');
  const championsCount     = completedBrackets.filter(b => b.championName).length;

  // Completed date — latest bracket.completedAt
  const completedDate = (() => {
    const dates = brackets.map(b => b.completedAt).filter(Boolean) as string[];
    if (!dates.length) return tournament?.date ?? '';
    return new Date(dates.sort().at(-1)!).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
    });
  })();

  // Share content
  async function handleShare() {
    const lines = [
      `🏆 ${tournament?.name ?? ''} — Final Results`,
      `📅 ${completedDate}  📍 ${tournament?.venue ?? ''}, ${tournament?.city ?? ''} ${tournament?.state ?? ''}`,
      '',
      ...sorted
        .filter(b => b.championName)
        .map(b => `${b.divisionName}: 🥇 ${b.championName}${b.runnerUpName ? `  🥈 ${b.runnerUpName}` : ''}`),
      '',
      'Powered by Pickleball App',
    ];
    try {
      await Share.share({ message: lines.join('\n') });
    } catch {
      Alert.alert('Unable to share', 'Please try again.');
    }
  }

  return (
    <View style={s.root}>
      <StatusBar style={statusBarStyle} />

      {/* ── Header (Phase 1) ── */}
      {/* Safe-area inset on the HEADER, not the root, so the white header
          colour runs to the top of the screen. Pattern from wallet.tsx. */}
      <View style={[s.header, { paddingTop: insets.top + 13 }]}>
        <TouchableOpacity style={s.backBtn} onPress={() => router.back()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={24} color={th.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.title} numberOfLines={1}>{tournament?.name ?? ''}</Text>
          <Text style={s.sub} numberOfLines={1}>
            {completedDate}  ·  {tournament?.city ?? ''}, {tournament?.state ?? ''}
          </Text>
        </View>
        <StatusChip
          label={isReplayPreview ? 'Replay Preview' : getTournamentStatusInfo(tournamentStatusKey).label}
          variant={isReplayPreview ? 'gold' : getTournamentStatusInfo(tournamentStatusKey).variant}
        />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 32 }]}
      >

        {isReplayPreview && (
          <View style={s.previewNotice}>
            <Ionicons name="flask-outline" size={16} color={th.accent} />
            <View style={{ flex: 1 }}>
              <Text style={s.previewTitle}>PPA replay preview</Text>
              <Text style={s.previewText}>Development-only data. Nothing on this screen was written to Supabase.</Text>
            </View>
          </View>
        )}

        {/* ── Phase 2 — Tournament summary ── */}
        <View style={s.section}>
          <View style={s.sectionHeader}>
            <Ionicons name="grid-outline" size={13} color={th.accent} />
            <Text style={s.sectionTitle}>TOURNAMENT SUMMARY</Text>
          </View>
          <View style={s.summaryRow}>
            <SummaryCard
              label="DIVISIONS"
              value={`${completedBrackets.length}/${divCount}`}
              success={completedBrackets.length === divCount && divCount > 0}
            />
            <SummaryCard
              label="TOTAL MATCHES"
              value={String(matchCounts.completed)}
            />
            <SummaryCard
              label="CHAMPIONS"
              value={String(championsCount)}
              accent={championsCount > 0}
            />
            <SummaryCard
              label="COMPLETE"
              value={`${matchCounts.completionPct}%`}
              success={matchCounts.completionPct === 100}
            />
          </View>
        </View>

        {/* ── Phase 3–6 — Division results cards ── */}
        {sorted.length > 0 ? (
          <View style={s.section}>
            <View style={s.sectionHeader}>
              <Ionicons name="trophy-outline" size={13} color={th.accent} />
              <Text style={s.sectionTitle}>DIVISION RESULTS</Text>
            </View>
            {sorted.map(b => (
              <DivisionResultCard key={b.id} bracket={b} />
            ))}
          </View>
        ) : (
          <View style={s.section}>
            <View style={[s.emptyCard]}>
              <Ionicons name="git-branch-outline" size={32} color={th.textSecondary} />
              <Text style={s.emptyCardText}>No division results available</Text>
            </View>
          </View>
        )}

        {/* ── Phase 7 — Share button ── */}
        {!isReplayPreview && (
          <View style={s.section}>
            <TouchableOpacity
              style={s.shareBtn}
              activeOpacity={0.85}
              onPress={handleShare}
            >
              <Ionicons name="share-social-outline" size={18} color={th.onPrimary} />
              <Text style={s.shareBtnText}>Share Results</Text>
            </TouchableOpacity>
          </View>
        )}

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

  section: { marginBottom: 20 },
  sectionHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12,
  },
  sectionTitle: {
    color: th.textPrimary, fontSize: text.sectionLabel.size, fontWeight: '800', letterSpacing: text.sectionLabel.letterSpacing,
  },

  summaryRow: { flexDirection: 'row', gap: 8 },

  previewNotice: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    backgroundColor: th.accentBg, borderWidth: 1, borderColor: th.accentBorder,
    borderRadius: shape.card, padding: 12, marginBottom: 16,
  },
  previewTitle: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '800', marginBottom: 2 },
  previewText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 18 },

  emptyCard: {
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, padding: 32,
    alignItems: 'center', gap: 10,
  },
  emptyCardText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  shareBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    backgroundColor: th.primary, borderRadius: shape.cta,
    paddingVertical: 16,
  },
  shareBtnText: { color: th.onPrimary, fontSize: text.actionLarge.size, fontWeight: '800' },

  // Empty state
  emptyRoot: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    gap: 12, paddingHorizontal: 36,
  },
  emptyIconWrap: {
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: th.background, borderWidth: 1, borderColor: th.border,
    alignItems: 'center', justifyContent: 'center', marginBottom: 4,
  },
  emptyTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800', textAlign: 'center' },
  emptySub: {
    color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center', lineHeight: 22,
  },
  emptyBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: th.primary, borderRadius: shape.cta,
    paddingHorizontal: 22, paddingVertical: 13, marginTop: 8,
  },
  emptyBtnText: { color: th.onPrimary, fontSize: text.action.size, fontWeight: '800' },
});
