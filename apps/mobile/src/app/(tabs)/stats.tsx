import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Modal, Platform, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppHeader, APP_HEADER_HEIGHT } from '@/components/AppHeader';
import { PrimaryButton } from '@/components/PrimaryButton';
import { EventHistoryRow, PlayerCredentialCard } from '@/components/stats';
import { ClaimInviteSheet } from '@/components';
import { useSession } from '@/hooks/useSession';
import { OnboardingEntrance } from '@/lib/onboarding/components';
import { fetchMyStatsPlayerCard, type MyStatsPlayerCard } from '@/lib/stats/myStats';
import { fetchEventHistory, type EventHistoryItem } from '@/lib/stats/eventHistory';
import {
  fetchMyMatchHistory, fetchPersonalSessionWithGames, fetchPersonalGuestClaimStates,
  markPersonalGuestShareInitiated,
  type PersonalMatchHistoryItem, type PersonalSessionDetails, type PersonalGuestClaimState,
} from '@/lib/supabase/personalSessions';
import {
  explainParEvent, explainParProcessing, formatParChange, fetchParImpactForSessions,
  fetchParImpactByGame, type MatchParImpact, type ParRatingEvent,
} from '@/lib/supabase/par';
import { onProfileUpdated } from '@/lib/profileEvents';
import { appLinks, APP_LINK_ORIGIN } from '@/lib/appLinks';
import { buildClaimInviteMessage, type ClaimInviteGame } from '@/lib/personalMatchShare';
import { createPersonalMatchClaimLink } from '@/lib/supabase/personalMatchClaims';
import { colors, spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';

type TabKey = 'stats' | 'matches';

export default function StatsScreen() {
  const styles = useThemedStyles(stylesStyles);
  const insets = useSafeAreaInsets();
  const { user, loading: sessionLoading } = useSession();
  const [activeTab, setActiveTab] = useState<TabKey>('stats');
  const [playerCard, setPlayerCard] = useState<MyStatsPlayerCard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPlayerCard = useCallback(async () => {
    if (sessionLoading) return;

    if (!user?.id) {
      setPlayerCard(null);
      setError('Sign in to view your player card.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await fetchMyStatsPlayerCard(user.id);
      setPlayerCard(data);
    } catch (err) {
      setPlayerCard(null);
      setError(err instanceof Error ? err.message : 'Unable to load your player card.');
    } finally {
      setLoading(false);
    }
  }, [sessionLoading, user?.id]);

  // Refetch on focus (covers mount, user change, and returning from the
  // log-session flow, which changes games logged and PAR).
  useFocusEffect(
    useCallback(() => {
      void loadPlayerCard();
    }, [loadPlayerCard]),
  );

  // Reload when edit-profile saves (modal dismissal doesn't trigger a focus/mount event here)
  useEffect(() => onProfileUpdated(loadPlayerCard), [loadPlayerCard]);

  const isStats = activeTab === 'stats';

  return (
    <View style={[styles.root, isStats ? styles.statsRoot : styles.matchesRoot]}>
      <StatusBar style={isStats ? 'light' : 'dark'} />
      <AppHeader hideProfile />
      <View
        style={[
          styles.topTabsWrap,
          { paddingHorizontal: spacing.screenH, marginTop: insets.top + APP_HEADER_HEIGHT },
        ]}
      >
        <TabSwitcher activeTab={activeTab} onChange={setActiveTab} />
      </View>
      <ScrollView
        contentContainerStyle={{
          paddingBottom: insets.bottom + 140,
          paddingHorizontal: spacing.screenH,
          paddingTop: 0,
        }}
        showsVerticalScrollIndicator={false}
      >
        {isStats ? (
          <MyStatsContent
            data={playerCard}
            error={error}
            loading={loading || sessionLoading}
            onRetry={loadPlayerCard}
          />
        ) : (
          <MyMatchesContent userId={user?.id ?? null} />
        )}
      </ScrollView>
    </View>
  );
}

function TabSwitcher({ activeTab, onChange }: { activeTab: TabKey; onChange: (tab: TabKey) => void }) {
  const styles = useThemedStyles(stylesStyles);
  return (
    <View style={styles.tabs}>
      <TouchableOpacity
        onPress={() => onChange('stats')}
        activeOpacity={0.9}
        style={[styles.tab, activeTab === 'stats' && styles.tabActive]}
      >
        <Text style={[styles.tabText, activeTab === 'stats' && styles.tabTextActive]}>My Stats</Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => onChange('matches')}
        activeOpacity={0.9}
        style={[styles.tab, activeTab === 'matches' && styles.tabActive]}
      >
        <Text style={[styles.tabText, activeTab === 'matches' && styles.tabTextActive]}>My Matches</Text>
      </TouchableOpacity>
    </View>
  );
}

function MyStatsContent({
  data,
  error,
  loading,
  onRetry,
}: {
  data: MyStatsPlayerCard | null;
  error: string | null;
  loading: boolean;
  onRetry: () => void;
}) {
  const styles = useThemedStyles(stylesStyles);
  const states = useThemedStyles(statesStyles);
  const { roles: th } = useTheme();
  if (loading) {
    return (
      <View style={states.card}>
        <ActivityIndicator color={th.accent} />
        <Text style={states.title}>Loading your player card</Text>
        <Text style={states.sub}>We are pulling your profile and completed game history.</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={states.card}>
        <View style={states.iconCircle}>
          <Ionicons name="alert-circle-outline" size={28} color={th.accent} />
        </View>
        <Text style={states.title}>Player card unavailable</Text>
        <Text style={states.sub}>{error}</Text>
        <TouchableOpacity onPress={onRetry} activeOpacity={0.9} style={states.retryButton}>
          <Text style={states.retryText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!data) {
    return (
      <View style={states.card}>
        <Text style={states.title}>Player card unavailable</Text>
        <Text style={states.sub}>Your profile could not be loaded yet.</Text>
      </View>
    );
  }

  return (
    <OnboardingEntrance distance={12}>
      <PlayerCredentialCard data={data} />
      <PrimaryButton
        label="Log a session"
        style={styles.logSessionButton}
        textStyle={styles.logSessionButtonText}
        onPress={() => router.push('/log-session/choose-format')}
      />
    </OnboardingEntrance>
  );
}

const STATUS_LABEL: Record<PersonalMatchHistoryItem['session']['status'], string> = {
  draft: 'Draft',
  active: 'In Progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

// A pricetag sat next to every one of these, which reads as a category rather
// than a state. The icon now says what the label says.
const STATUS_ICON: Record<PersonalMatchHistoryItem['session']['status'], keyof typeof Ionicons.glyphMap> = {
  draft: 'create-outline',
  active: 'play-circle-outline',
  completed: 'checkmark-circle-outline',
  cancelled: 'close-circle-outline',
};

function formatSessionDate(playedAt: string) {
  return new Date(playedAt).toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
  });
}

// Date plus time. "Thu, Sep 10, 2026" alone cannot tell two sessions on the
// same day apart, and three sessions were logged on 2026-09-10 hours apart at
// different courts.
function formatSessionDateTime(playedAt: string) {
  const when = new Date(playedAt);
  const time = when.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${formatSessionDate(playedAt)} at ${time}`;
}

function formatFormat(format: PersonalMatchHistoryItem['session']['format']) {
  return format === 'singles' ? 'Singles' : 'Doubles';
}

type FormatFilter = 'all' | 'singles' | 'doubles';
type StatusFilter = 'all' | 'completed' | 'active' | 'draft' | 'cancelled';

const FORMAT_FILTERS: { key: FormatFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'singles', label: 'Singles' },
  { key: 'doubles', label: 'Doubles' },
];

const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'completed', label: 'Completed' },
  { key: 'active', label: 'In Progress' },
  { key: 'draft', label: 'Draft' },
  { key: 'cancelled', label: 'Cancelled' },
];

type SourceFilter = 'all' | 'logged' | 'quick_game' | 'tournament';

const SOURCE_FILTERS: { key: SourceFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'logged', label: 'Logged' },
  { key: 'quick_game', label: 'Quick Games' },
  { key: 'tournament', label: 'Tournaments' },
];

// One list, newest first: logged sessions plus Quick Games and tournaments.
type HistoryEntry =
  | { kind: 'logged'; key: string; sortKey: string; item: PersonalMatchHistoryItem }
  | { kind: 'event'; key: string; sortKey: string; item: EventHistoryItem };

function MyMatchesContent({ userId }: { userId: string | null }) {
  const mm = useThemedStyles(mmStyles);
  const { roles: th } = useTheme();
  const [items, setItems] = useState<PersonalMatchHistoryItem[]>([]);
  const [events, setEvents] = useState<EventHistoryItem[]>([]);
  const [eventsError, setEventsError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);

  // Refetch on focus so a session logged from this screen shows up on return.
  useFocusEffect(
    useCallback(() => {
      if (!userId) {
        setItems([]);
        setEvents([]);
        return;
      }
      let cancelled = false;
      setLoading(true);
      setError(null);
      setEventsError(false);
      // Quick Game / tournament history is loaded separately so a failure there
      // leaves logged sessions visible, with a note rather than a silent gap.
      const eventsLoad = fetchEventHistory(userId)
        .then((rows) => { if (!cancelled) setEvents(rows); })
        .catch((err) => {
          console.warn('[stats] event history unavailable:', err instanceof Error ? err.message : err);
          if (!cancelled) { setEvents([]); setEventsError(true); }
        });
      const loggedLoad = fetchMyMatchHistory(userId)
        .then((rows) => {
          if (!cancelled) setItems(rows);
        })
        .catch((err) => {
          if (!cancelled) {
            setItems([]);
            setError(err instanceof Error ? err.message : 'Unable to load your match history.');
          }
        });
      Promise.all([eventsLoad, loggedLoad]).finally(() => {
        if (!cancelled) setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );

  const entries: HistoryEntry[] = [
    ...items
      .filter(() => sourceFilter === 'all' || sourceFilter === 'logged')
      .filter((item) =>
        (formatFilter === 'all' || item.session.format === formatFilter) &&
        (statusFilter === 'all' || item.session.status === statusFilter))
      .map((item) => ({ kind: 'logged' as const, key: `s-${item.session.id}`, sortKey: item.session.played_at.slice(0, 10), item })),
    ...events
      .filter((item) => sourceFilter === 'all' || sourceFilter === item.kind)
      .map((item) => ({ kind: 'event' as const, key: `${item.kind}-${item.id}`, sortKey: item.date, item })),
  ].sort((a, b) => (a.sortKey < b.sortKey ? 1 : a.sortKey > b.sortKey ? -1 : 0));

  if (loading) {
    return (
      <View style={mm.wrap}>
        <ActivityIndicator color={th.accent} />
        <Text style={mm.sub}>Loading match history.</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={mm.wrap}>
        <Ionicons name="alert-circle-outline" size={48} color={th.accent} />
        <Text style={mm.title}>Match history unavailable</Text>
        <Text style={mm.sub}>{error}</Text>
      </View>
    );
  }

  if (items.length === 0 && events.length === 0) {
    return (
      <View style={mm.wrap}>
        <Ionicons name="grid-outline" size={48} color={th.textSecondary} />
        <Text style={mm.title}>No Matches Yet</Text>
        <Text style={mm.sub}>
          {eventsError
            ? 'Quick Game and tournament results couldn’t load. Open this tab again to retry.'
            : 'Your match history will appear here once you log a session, or play a scored Quick Game or tournament.'}
        </Text>
      </View>
    );
  }

  return (
    <>
      <View style={mm.filters}>
        <FilterRow options={SOURCE_FILTERS} value={sourceFilter} onChange={setSourceFilter} />
        {sourceFilter === 'logged' && (
          <>
            <FilterRow options={FORMAT_FILTERS} value={formatFilter} onChange={setFormatFilter} />
            <FilterRow options={STATUS_FILTERS} value={statusFilter} onChange={setStatusFilter} />
          </>
        )}
      </View>

      {eventsError && (
        <Text style={mm.inlineNote}>Quick Game and tournament results couldn’t load. Showing logged sessions only.</Text>
      )}

      {entries.length === 0 ? (
        <View style={mm.wrap}>
          <Ionicons name="filter-outline" size={40} color={th.textSecondary} />
          <Text style={mm.title}>No matches for these filters</Text>
          <Text style={mm.sub}>Try a different filter.</Text>
        </View>
      ) : (
        <View style={mm.list}>
          {entries.map((entry) => entry.kind === 'logged' ? (
            <MatchHistoryRow key={entry.key} item={entry.item} onPress={() => setSelectedSessionId(entry.item.session.id)} />
          ) : (
            <EventHistoryRow key={entry.key} item={entry.item} />
          ))}
        </View>
      )}

      <MatchDetailModal
        item={items.find((item) => item.session.id === selectedSessionId) ?? null}
        onClose={() => setSelectedSessionId(null)}
      />
    </>
  );
}

function FilterRow<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
}) {
  const mm = useThemedStyles(mmStyles);
  return (
    <View style={mm.filterRow}>
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <TouchableOpacity
            key={opt.key}
            style={[mm.filterChip, active && mm.filterChipActive]}
            onPress={() => onChange(opt.key)}
            activeOpacity={0.8}
          >
            <Text style={[mm.filterChipText, active && mm.filterChipTextActive]}>{opt.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/**
 * The generic share -- the one behind the share icon, sent to anyone.
 *
 * It used to end at "Logged on Pickleball App" with no URL at all, so a
 * recipient had nothing to tap: they could not see the app, install it, or act
 * on the message. This is how a recorder shows off a result, and it was the one
 * part of the sharing loop that led nowhere.
 *
 * It deliberately carries NO claim token. A token identifies one guest's slot
 * in one match, and this message goes to whoever the sender picks -- putting a
 * claim link here would hand someone else's match to a stranger. Per-guest
 * invites are a separate, addressed action.
 *
 * The link points at the FACILITY when the session has one: a real page, in the
 * universal-link path list so it opens the app for anyone who has it, and
 * /api/og renders it a branded preview card. Sessions with no facility fall
 * back to the site root. Revisit if a public match page ever exists.
 */
function buildMatchShareMessage(item: PersonalMatchHistoryItem): string {
  const { session, facilityName, gameCount, record } = item;
  const lines = [
    `${formatFormat(session.format)} session on ${formatSessionDateTime(session.played_at)}`,
  ];
  if (facilityName) lines.push(`📍 ${facilityName}`);
  lines.push(`${gameCount} game${gameCount === 1 ? '' : 's'} logged${record ? ` · ${record.wins}-${record.losses} record` : ''}`);
  lines.push('');
  lines.push('Logged on Pickleball App 🏓');
  lines.push(session.facility_id ? appLinks.facility(session.facility_id) : APP_LINK_ORIGIN);
  return lines.join('\n');
}

function MatchHistoryRow({ item, onPress }: { item: PersonalMatchHistoryItem; onPress: () => void }) {
  const mm = useThemedStyles(mmStyles);
  const { roles: th } = useTheme();
  const { session, facilityName, gameCount, record } = item;

  function handleShare() {
    Share.share({ message: buildMatchShareMessage(item) }).catch(() => {});
  }

  return (
    <TouchableOpacity style={mm.row} onPress={onPress} activeOpacity={0.75}>
      <View style={mm.rowTop}>
        <Text style={mm.rowDate}>{formatSessionDate(session.played_at)}</Text>
        <View style={mm.rowTopRight}>
          <View style={[mm.statusChip, session.status === 'completed' && mm.statusChipCompleted]}>
            <Text style={[mm.statusChipText, session.status === 'completed' && mm.statusChipTextCompleted]}>
              {STATUS_LABEL[session.status]}
            </Text>
          </View>
          <TouchableOpacity onPress={handleShare} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} activeOpacity={0.7}>
            <Ionicons name="share-outline" size={18} color={th.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={mm.rowLocation}>
        <Ionicons name="location-outline" size={14} color={th.textSecondary} />
        <Text style={mm.rowLocationText} numberOfLines={1}>{facilityName ?? 'No facility recorded'}</Text>
      </View>

      <View style={mm.rowMetaRow}>
        <Text style={mm.rowMeta}>{formatFormat(session.format)}</Text>
        <View style={mm.rowMetaDot} />
        <Text style={mm.rowMeta}>{gameCount} game{gameCount === 1 ? '' : 's'}</Text>
        {record ? (
          <>
            <View style={mm.rowMetaDot} />
            <Text style={mm.rowMeta}>{record.wins}-{record.losses} record</Text>
          </>
        ) : null}
      </View>

      <ParImpactLine item={item} />
    </TouchableOpacity>
  );
}

function ParImpactLine({ item, impactOverride }: { item: PersonalMatchHistoryItem; impactOverride?: MatchParImpact | null }) {
  const mm = useThemedStyles(mmStyles);
  const { roles: th } = useTheme();
  const impact = impactOverride ?? item.parImpact;
  const change = formatParChange(impact?.totalChange);
  const processed = impact?.status === 'processed' && change;
  // Rated, but with no rating event for THIS viewer -- someone who recorded a
  // session they did not play in. The prefix used to say "PAR pending" here
  // while the suffix said the impact had been calculated: two contradictory
  // halves of the same sentence, which is what shipped.
  const ratedWithoutMe = impact?.status === 'processed' && !change;
  const explanation = processed
    ? explainParEvent(impact.latestEvent, item.session.format)
    : explainParProcessing(impact && impact.status !== 'not_started'
      ? { status: impact.status, eligibility_reason: impact.reason, error_message: null }
      : null);

  let prefix: string;
  if (processed) prefix = `PAR impact ${change}`;
  else if (ratedWithoutMe) prefix = 'Rated';
  else prefix = 'PAR pending';

  return (
    <View style={mm.parLine}>
      <Ionicons
        name={processed ? 'trending-up-outline' : ratedWithoutMe ? 'checkmark-circle-outline' : 'time-outline'}
        size={14}
        color={processed ? th.accent : th.textSecondary}
      />
      <Text style={[mm.parText, processed && mm.parTextProcessed]} numberOfLines={2}>
        {prefix}
        {explanation ? ` - ${explanation}` : ''}
      </Text>
    </View>
  );
}

/**
 * What happened to a guest's invitation to claim their half of this match.
 *
 * Renders nothing at all when there is no state — which covers both "this
 * participant is a real app user, there was never a guest share" and "you are
 * not the recorder, so RLS gave you none of this". Silence is the correct
 * output for both; a label saying "unknown" would be noise.
 */
function ClaimBadge({
  state, onInvite, busy,
}: {
  state?: PersonalGuestClaimState;
  onInvite?: (state: PersonalGuestClaimState) => void;
  busy?: boolean;
}) {
  const dm = useThemedStyles(dmStyles);
  if (!state) return null;

  let label: string;
  let tone: 'done' | 'sent' | 'todo';
  if (state.claimStatus === 'claimed') {
    label = 'Claimed';
    tone = 'done';
  } else if (state.claimStatus === 'expired' || state.claimStatus === 'revoked') {
    label = 'Invite expired';
    tone = 'todo';
  } else if (state.shareStatus === 'share_initiated' || state.shareStatus === 'claimed') {
    label = 'Invite sent';
    tone = 'sent';
  } else if (state.claimStatus === 'pending') {
    label = 'Not invited';
    tone = 'todo';
  } else {
    return null;
  }

  // A claimed slot is finished; everything else is still worth an invite,
  // including one already sent -- the commonest reason a guest never claims is
  // that the first message got lost, and the claim stays valid for 30 days.
  const canInvite = !!onInvite && !!state.guestShareId && state.claimStatus !== 'claimed';
  if (!canInvite) {
    return (
      <Text style={[dm.claimBadge, tone === 'done' && dm.claimBadgeDone, tone === 'todo' && dm.claimBadgeTodo]}>
        {label}
      </Text>
    );
  }

  return (
    <TouchableOpacity
      onPress={() => onInvite(state)}
      disabled={busy}
      activeOpacity={0.7}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      accessibilityRole="button"
      accessibilityLabel={tone === 'sent' ? 'Send the invite again' : 'Send an invite to claim this match'}
    >
      <Text style={[dm.claimBadge, dm.claimBadgeAction]}>
        {busy ? 'Opening…' : tone === 'sent' ? 'Send again' : 'Send invite'}
      </Text>
    </TouchableOpacity>
  );
}

/**
 * What this one game did to the viewer's rating.
 *
 * The session line above sums every game, which flattens the detail: "+0.04"
 * over two games was an expected win and an upset win over a stronger team, and
 * only the second is worth mentioning.
 *
 * Renders nothing when the game produced no event for this viewer -- an
 * ineligible game, or a session recorded by someone who did not play in it.
 * A "+0.00" there would claim the game was rated and simply gained nothing,
 * which is a different and untrue statement.
 */
function GameParLine({
  event, format,
}: {
  event?: ParRatingEvent;
  format: PersonalMatchHistoryItem['session']['format'];
}) {
  const dm = useThemedStyles(dmStyles);
  if (!event) return null;
  const change = formatParChange(event.par_change);
  if (!change) return null;
  const reason = explainParEvent(event, format);
  const up = event.par_change > 0;

  return (
    <View style={dm.gameParRow}>
      <Text style={[dm.gameParChange, up ? dm.gameParUp : dm.gameParDown]}>{change}</Text>
      {!!reason && <Text style={dm.gameParReason} numberOfLines={1}>{reason}</Text>}
    </View>
  );
}

function MatchDetailModal({ item, onClose }: { item: PersonalMatchHistoryItem | null; onClose: () => void }) {
  const dm = useThemedStyles(dmStyles);
  const { roles: th } = useTheme();
  const [detail, setDetail] = useState<PersonalSessionDetails | null>(null);
  const [loading, setLoading] = useState(false);
  // Kept in its own state + effect rather than folded into the detail fetch:
  // that fetch is what makes this screen work, and claim state is additive.
  // If this call fails or returns nothing (anyone who did not RECORD the
  // session sees nothing, by RLS), the screen renders exactly as before.
  const [claimStates, setClaimStates] = useState<Map<string, PersonalGuestClaimState>>(new Map());
  // PAR is refetched here rather than reused from the list row. Processing
  // finishes roughly a minute after a session is saved, so a row rendered
  // before that caches "pending" and the modal inherited it -- showing a fresh
  // games list beside stale rating text. Falls back to the list's copy while
  // this is in flight, so the line is never empty.
  const [freshImpact, setFreshImpact] = useState<MatchParImpact | null>(null);
  const [invitingId, setInvitingId] = useState<string | null>(null);
  // The sheet is opened first and the link minted behind it, so the QR appears
  // as soon as the round trip finishes rather than after a blank pause with no
  // feedback.
  const [inviteFor, setInviteFor] = useState<PersonalGuestClaimState | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [gameImpact, setGameImpact] = useState<Map<string, ParRatingEvent>>(new Map());
  const sessionId = item?.session.id ?? null;
  const viewerId = item?.session.created_by ?? null;

  useEffect(() => {
    if (!sessionId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setDetail(null);
    fetchPersonalSessionWithGames(sessionId)
      .then((data) => { if (!cancelled) setDetail(data); })
      .catch(() => { if (!cancelled) setDetail(null); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId) {
      setClaimStates(new Map());
      return;
    }
    let cancelled = false;
    fetchPersonalGuestClaimStates(sessionId)
      .then((states) => { if (!cancelled) setClaimStates(states); })
      .catch(() => { if (!cancelled) setClaimStates(new Map()); });
    return () => { cancelled = true; };
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId || !viewerId) {
      setFreshImpact(null);
      return;
    }
    let cancelled = false;
    fetchParImpactForSessions([sessionId], viewerId)
      .then((map) => { if (!cancelled) setFreshImpact(map.get(sessionId) ?? null); })
      .catch(() => { if (!cancelled) setFreshImpact(null); });
    fetchParImpactByGame(sessionId, viewerId)
      .then((map) => { if (!cancelled) setGameImpact(map); })
      .catch(() => { if (!cancelled) setGameImpact(new Map()); });
    return () => { cancelled = true; };
  }, [sessionId, viewerId]);

  function handleShare() {
    if (!item) return;
    Share.share({ message: buildMatchShareMessage(item) }).catch(() => {});
  }

  function participantName(participantId: string) {
    return detail?.participants.find((p) => p.id === participantId)?.display_name_snapshot ?? 'Player';
  }

  /**
   * Rebuilds the score summary the invite message needs, from the detail this
   * screen already has. "My team" is the RECORDER's side, matching what the
   * session-saved screen sends, so the same match reads identically whichever
   * entry point the invite came from. If the recorder did not play, team 1 is
   * used -- the message still makes sense, it just is not written from anyone's
   * point of view in particular.
   */
  function inviteGames(): ClaimInviteGame[] {
    if (!detail) return [];
    const mine = detail.participants.find((p) => p.profile_id === detail.session.created_by);
    return detail.games
      .filter((game) => game.status === 'completed')
      .map((game) => {
        const gps = detail.gameParticipants.filter((gp) => gp.game_id === game.id);
        const myGp = mine ? gps.find((gp) => gp.session_participant_id === mine.id) : undefined;
        const myTeam = myGp?.team_number ?? 1;
        const label = (team: number) => gps
          .filter((gp) => gp.team_number === team)
          .map((gp) => participantName(gp.session_participant_id))
          .join(' & ') || 'TBD';
        return {
          gameNumber: game.game_number,
          myScore: myTeam === 1 ? game.team_one_score ?? 0 : game.team_two_score ?? 0,
          opponentScore: myTeam === 1 ? game.team_two_score ?? 0 : game.team_one_score ?? 0,
          myTeamLabel: label(myTeam),
          opponentsLabel: label(myTeam === 1 ? 2 : 1),
        };
      });
  }

  /**
   * Mints a fresh claim link for one guest and hands it to the OS share sheet.
   *
   * Share.share rather than the `sms:` URL the session-saved screen uses: that
   * screen has the guest's phone number from the log-session flow, and this one
   * does not. The share sheet also lets the invite go by WhatsApp or anything
   * else, which is worth more than forcing SMS.
   *
   * markPersonalGuestShareInitiated only runs when the sheet reports a send, so
   * a dismissed sheet does not leave the row claiming an invite went out.
   */
  async function handleInvite(state: PersonalGuestClaimState) {
    if (!detail || !state.guestShareId || invitingId) return;
    setInviteFor(state);
    setInviteUrl(null);
    setInviteToken(null);
    setInvitingId(state.sessionParticipantId);
    try {
      const link = await createPersonalMatchClaimLink(state.guestShareId);
      setInviteUrl(`${APP_LINK_ORIGIN}/claim/${link.token}`);
      setInviteToken(link.token);
    } catch (error) {
      console.warn('[match-details] claim link failed:', error);
      setInviteFor(null);
      Alert.alert('Could not create invite', 'Please try again.');
    } finally {
      setInvitingId(null);
    }
  }

  async function handleSendInviteSms(phone: string) {
    if (!detail || !inviteFor?.guestShareId || !inviteToken) return;
    setInvitingId(inviteFor.sessionParticipantId);
    try {
      const guest = detail.participants.find((p) => p.id === inviteFor.sessionParticipantId);
      const recorder = detail.participants.find((p) => p.profile_id === detail.session.created_by);
      const message = buildClaimInviteMessage({
        guestName: guest?.display_name_snapshot ?? 'there',
        recorderName: recorder?.display_name_snapshot ?? 'A player',
        facilityName: item?.facilityName ?? null,
        games: inviteGames(),
        appClaimUrl: `pickleballapp://claim/${inviteToken}`,
        webClaimUrl: `${APP_LINK_ORIGIN}/claim/${inviteToken}`,
      });
      const separator = Platform.OS === 'ios' ? '&' : '?';
      await Linking.openURL(`sms:${phone}${separator}body=${encodeURIComponent(message)}`);
      await markPersonalGuestShareInitiated(inviteFor.guestShareId, 'sms');
      await refreshClaimStates();
      setInviteFor(null);
    } catch (error) {
      console.warn('[match-details] invite sms failed:', error);
      Alert.alert('Could not open Messages', 'Please try again.');
    } finally {
      setInvitingId(null);
    }
  }

  async function refreshClaimStates() {
    if (!sessionId) return;
    try {
      setClaimStates(await fetchPersonalGuestClaimStates(sessionId));
    } catch {
      // Leave the badges as they are; they are additive detail.
    }
  }

  return (
    <Modal visible={!!item} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={dm.root}>
        <View style={dm.header}>
          <Text style={dm.headerTitle}>Match Details</Text>
          <View style={dm.headerActions}>
            <TouchableOpacity onPress={handleShare} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={dm.headerActionBtn}>
              <Ionicons name="share-outline" size={22} color={th.textPrimary} />
            </TouchableOpacity>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={24} color={th.textPrimary} />
            </TouchableOpacity>
          </View>
        </View>

        {item && (
          <ScrollView contentContainerStyle={dm.scroll}>
            <Text style={dm.title}>{formatFormat(item.session.format)} session</Text>
            <Text style={dm.subtitle}>{formatSessionDateTime(item.session.played_at)}</Text>

            {item.session.facility_id && item.facilityName ? (
              // onClose() before the push: this is a pageSheet modal, so
              // navigating underneath it would leave the facility screen
              // hidden behind the sheet.
              <TouchableOpacity
                style={dm.metaRow}
                activeOpacity={0.7}
                accessibilityRole="link"
                accessibilityLabel={`Open ${item.facilityName}`}
                onPress={() => {
                  const facilityId = item.session.facility_id;
                  onClose();
                  router.push(`/facility/${facilityId}` as never);
                }}
              >
                <Ionicons name="location-outline" size={15} color={th.accent} />
                <Text style={[dm.metaText, dm.metaLink]}>{item.facilityName}</Text>
                <Ionicons name="chevron-forward" size={14} color={th.accent} />
              </TouchableOpacity>
            ) : (
              <View style={dm.metaRow}>
                <Ionicons name="location-outline" size={15} color={th.textSecondary} />
                <Text style={dm.metaText}>{item.facilityName ?? 'No facility recorded'}</Text>
              </View>
            )}
            <View style={dm.metaRow}>
              <Ionicons name={STATUS_ICON[item.session.status]} size={15} color={th.textSecondary} />
              <Text style={dm.metaText}>{STATUS_LABEL[item.session.status]}</Text>
            </View>

            <View style={dm.parWrap}>
              <ParImpactLine item={item} impactOverride={freshImpact} />
            </View>

            {loading ? (
              <ActivityIndicator color={th.accent} style={{ marginTop: 24 }} />
            ) : (
              <>
                <Text style={dm.sectionLabel}>PLAYERS</Text>
                <View style={dm.participantsWrap}>
                  {(detail?.participants ?? []).map((p) => (
                    <View key={p.id} style={dm.participantChip}>
                      <Text style={dm.participantText}>{p.display_name_snapshot}</Text>
                      {p.estimated_skill ? <Text style={dm.participantSkill}>{p.estimated_skill}</Text> : null}
                      <ClaimBadge
                        state={claimStates.get(p.id)}
                        onInvite={handleInvite}
                        busy={invitingId === p.id}
                      />
                    </View>
                  ))}
                </View>

                <Text style={dm.sectionLabel}>GAMES</Text>
                {(detail?.games ?? []).length === 0 ? (
                  <Text style={dm.emptyGamesText}>No games logged for this session.</Text>
                ) : (
                  (detail?.games ?? []).map((game) => {
                    const teamOne = (detail?.gameParticipants ?? []).filter((gp) => gp.game_id === game.id && gp.team_number === 1);
                    const teamTwo = (detail?.gameParticipants ?? []).filter((gp) => gp.game_id === game.id && gp.team_number === 2);
                    return (
                      <View key={game.id} style={dm.gameCard}>
                        <View style={dm.gameHeader}>
                          <Text style={dm.gameNumber}>Game {game.game_number}</Text>
                          {game.status === 'completed' ? (
                            <Text style={dm.gameScore}>{game.team_one_score} - {game.team_two_score}</Text>
                          ) : (
                            <Text style={dm.gamePending}>Not completed</Text>
                          )}
                        </View>
                        {/* Stacked, not side by side. Sharing one row gave each
                            team half the width with numberOfLines={1}, so your
                            own team -- always the longest, since it carries your
                            full name -- truncated every time. In doubles that
                            hid who you played WITH, which is the most useful
                            fact on the card. */}
                        <View style={dm.gameTeamsCol}>
                          <Text style={[dm.gameTeamText, game.winning_team === 1 && dm.gameTeamWinner]} numberOfLines={2}>
                            {teamOne.map((gp) => participantName(gp.session_participant_id)).join(' & ') || 'TBD'}
                          </Text>
                          <Text style={[dm.gameTeamText, game.winning_team === 2 && dm.gameTeamWinner]} numberOfLines={2}>
                            <Text style={dm.gameVs}>vs </Text>
                            {teamTwo.map((gp) => participantName(gp.session_participant_id)).join(' & ') || 'TBD'}
                          </Text>
                        </View>
                        {/* Only worth showing when there is more than one
                            rated game. With a single game the session summary
                            above IS this game, so the line repeated itself word
                            for word six lines later. Across two games it earns
                            its place -- an expected win and an upset read very
                            differently, and the summed total hides that. */}
                        {gameImpact.size > 1 && (
                          <GameParLine event={gameImpact.get(game.id)} format={item.session.format} />
                        )}
                      </View>
                    );
                  })
                )}
              </>
            )}
          </ScrollView>
        )}
      </View>

      <ClaimInviteSheet
        visible={!!inviteFor}
        guestName={
          detail?.participants.find((p) => p.id === inviteFor?.sessionParticipantId)?.display_name_snapshot
          ?? 'this player'
        }
        claimUrl={inviteUrl}
        sending={!!invitingId}
        onSendSms={handleSendInviteSms}
        onClose={() => {
          setInviteFor(null);
          // Showing the QR is itself an invitation, and we cannot observe a
          // scan -- so closing the sheet records that one went out. The channel
          // stays 'sms' because personal_guest_shares.share_channel is CHECK
          // constrained to that single value; recording 'qr' needs a migration.
          if (inviteFor?.guestShareId && inviteUrl) {
            markPersonalGuestShareInitiated(inviteFor.guestShareId, 'qr')
              .then(refreshClaimStates)
              .catch(() => {});
          }
        }}
      />
    </Modal>
  );
}

const stylesStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1 },
  statsRoot: { backgroundColor: colors.playerDarkBg },
  matchesRoot: { backgroundColor: th.background },
  tabs: {
    flexDirection: 'row',
    backgroundColor: th.surface,
    borderRadius: 18,
    padding: 4,
    shadowColor: th.shadow,
    shadowOpacity: 0.08,
    shadowOffset: { width: 0, height: 8 },
    shadowRadius: 16,
    elevation: 3,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: shape.cta,
    paddingVertical: 10,
  },
  tabActive: { backgroundColor: th.primary },
  tabText: {
    color: th.textSecondary,
    fontSize: text.controlLabel.size, fontWeight: '700',
  },
  tabTextActive: { color: th.onPrimary },
  topTabsWrap: {
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  logSessionButton: {
    marginTop: spacing.md,
    backgroundColor: th.accent,
  },
  logSessionButtonText: {
    color: th.onAccent,
  },
});

const statesStyles = (th: ThemeRoles) => StyleSheet.create({
  card: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: shape.card,
    borderWidth: 1,
    borderColor: colors.playerCardBorder,
    backgroundColor: colors.playerCardBg,
    padding: spacing.xxl,
    minHeight: 280,
    gap: spacing.md,
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: th.accentBg,
  },
  title: { fontSize: text.cardTitle.size, fontWeight: '800',
    color: colors.playerText,
    textAlign: 'center',
  },
  sub: { fontSize: text.body.size, fontWeight: '500',
    color: colors.playerTextSub,
    textAlign: 'center',
    lineHeight: 21,
  },
  retryButton: {
    borderRadius: shape.cta,
    backgroundColor: th.accent,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    marginTop: spacing.sm,
  },
  retryText: {
    color: th.textPrimary,
    fontSize: text.action.size, fontWeight: '800',
  },
});

const mmStyles = (th: ThemeRoles) => StyleSheet.create({
  wrap: {
    marginTop: 40,
    alignItems: 'center',
    gap: 12,
    padding: 24,
  },
  title: { fontSize: text.cardTitle.size, fontWeight: '800', color: th.textPrimary },
  sub: { fontSize: text.body.size, fontWeight: '500', color: th.textSecondary, textAlign: 'center', lineHeight: 20 },
  filters: {
    marginTop: spacing.lg,
    gap: spacing.sm,
  },
  inlineNote: {
    marginTop: spacing.md,
    color: th.textSecondary,
    fontSize: text.caption.size,
    fontWeight: '500',
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterChip: {
    borderRadius: shape.pill,
    borderWidth: 1,
    borderColor: th.border,
    backgroundColor: th.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  filterChipActive: {
    backgroundColor: th.primary,
    borderColor: th.textPrimary,
  },
  filterChipText: {
    color: th.textSecondary,
    fontWeight: '700',
    fontSize: text.controlLabel.size,
  },
  filterChipTextActive: {
    color: th.onPrimary,
  },
  list: {
    marginTop: spacing.lg,
    gap: spacing.sm,
  },
  row: {
    borderWidth: 1,
    borderColor: th.border,
    borderRadius: shape.card,
    backgroundColor: th.surface,
    padding: spacing.md,
    gap: 6,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rowDate: {
    color: th.textPrimary,
    fontSize: text.rowTitle.size, fontWeight: '700',
  },
  statusChip: {
    borderRadius: shape.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    backgroundColor: th.background,
  },
  statusChipCompleted: {
    backgroundColor: th.accentBg,
  },
  statusChipText: {
    color: th.textSecondary,
    fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing,
    fontSize: text.cardLabel.size,
  },
  statusChipTextCompleted: {
    color: th.accent,
  },
  rowLocation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  rowLocationText: {
    color: th.textSecondary,
    fontSize: text.caption.size, fontWeight: '500',
    flex: 1,
  },
  rowMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rowMeta: {
    color: th.textSecondary,
    fontSize: text.caption.size, fontWeight: '500',
  },
  rowMetaDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: th.textSecondary,
  },
  parLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 3,
  },
  parText: {
    color: th.textSecondary,
    fontSize: text.caption.size, fontWeight: '500',
    flex: 1,
    lineHeight: 16,
  },
  parTextProcessed: {
    color: th.accent,
    fontWeight: '800',
  },
});

const dmStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.surface },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: th.border,
  },
  headerTitle: {
    color: th.textPrimary,
    fontSize: text.sectionTitle.size, fontWeight: '900',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerActionBtn: {
    marginRight: spacing.lg,
  },
  scroll: {
    padding: spacing.lg,
    // More air above the title than beside it: spacing.lg is a body gutter, and
    // this sheet opens on its heaviest type sitting directly under a bordered
    // header, which needs the room that body text does not.
    paddingTop: spacing.xxl,
    paddingBottom: spacing.xxxl,
  },
  title: {
    color: th.textPrimary,
    fontSize: text.modalTitle.size, fontWeight: '900',
  },
  subtitle: {
    color: th.textSecondary,
    fontSize: text.caption.size, fontWeight: '500',
    marginTop: 2,
    marginBottom: spacing.md,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  metaText: {
    color: th.textSecondary,
    fontSize: text.caption.size, fontWeight: '500',
    // The facility name can be long ("Esplanade Golf and Country Club at
    // Lakewood Ranch (Members Only)"), so it wraps rather than being clipped;
    // flexShrink keeps the chevron beside it instead of pushed off the row.
    flexShrink: 1,
  },
  metaLink: {
    color: th.textPrimary,
    fontWeight: '700',
  },
  parWrap: {
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  sectionLabel: { fontSize: text.sectionLabel.size,
    color: th.textSecondary,
    fontWeight: '800',
    letterSpacing: text.sectionLabel.letterSpacing,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  participantsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  participantChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: th.border,
    borderRadius: shape.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    backgroundColor: th.background,
  },
  participantText: {
    color: th.textPrimary,
    fontSize: text.controlLabel.size, fontWeight: '700',
  },
  participantSkill: {
    color: th.textSecondary,
    fontSize: text.caption.size, fontWeight: '500',
  },
  // Sits inside the participant chip, after the name and estimated skill.
  claimBadge: {
    color: th.textSecondary,
    fontSize: text.caption.size, fontWeight: '700',
  },
  claimBadgeDone: { color: th.success },
  // Not an error -- an invitation still worth sending. Gold reads as "your
  // move" here, where danger red would read as "something broke".
  claimBadgeTodo: { color: th.accent },
  // Tappable, so it reads as an action rather than a status.
  claimBadgeAction: { color: th.textPrimary, textDecorationLine: 'underline' },
  emptyGamesText: {
    color: th.textSecondary,
    fontSize: text.caption.size, fontWeight: '500',
  },
  gameCard: {
    borderWidth: 1,
    borderColor: th.border,
    borderRadius: shape.card,
    padding: spacing.md,
    marginBottom: spacing.sm,
    gap: 6,
  },
  gameHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  gameNumber: {
    color: th.textPrimary,
    fontSize: text.rowTitle.size, fontWeight: '700',
  },
  gameScore: {
    color: th.accent,
    fontSize: text.rowValue.size, fontWeight: '800',
  },
  gamePending: {
    color: th.textSecondary,
    fontSize: text.caption.size, fontWeight: '500',
  },
  gameTeamsCol: {
    gap: 2,
  },
  gameParRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    marginTop: spacing.sm, paddingTop: spacing.sm,
    borderTopWidth: 1, borderTopColor: th.border,
  },
  gameParChange: { fontSize: text.caption.size, fontWeight: '800' },
  gameParUp: { color: th.success },
  gameParDown: { color: th.danger },
  gameParReason: {
    color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500',
    flexShrink: 1,
  },
  gameTeamText: {
    color: th.textSecondary,
    fontSize: text.caption.size, fontWeight: '500',
  },
  gameTeamWinner: {
    color: th.textPrimary,
    fontWeight: '800',
  },
  gameVs: {
    color: th.textSecondary,
    fontSize: text.caption.size, fontWeight: '500',
  },
});
