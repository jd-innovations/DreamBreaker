import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  FlatList,
  Image,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useState, useCallback, useEffect, useRef } from 'react';
import { useRouter, useFocusEffect } from 'expo-router';
import { useThemedStyles, useTheme, type ThemeRoles, fixedColors as F, whiteA, avatarPalettes } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { useSession } from '@/hooks/useSession';
import {
  fetchConversations,
  ConversationSummary,
  muteConversation,
  unmuteConversation,
  hideConversation,
  archiveConversation,
  unarchiveConversation,
} from '@/lib/conversationService';
import { fetchStoryCategories, type StoryCategory, type StoryCategoryKey } from '@/lib/storyService';
import { AppIcon, type AppIconName, LoadingState, EmptyState, ErrorState } from '@/components';
import { useSlideMenu } from '@/components/SlideMenu';

// Theme-backed alias — brand values resolve from @/theme.


// ─── Helpers ──────────────────────────────────────────────────────────────────

function getInitials(name: string): string {
  return name
    .split(' ')
    .map(p => p[0] ?? '')
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

function formatTime(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffDays = Math.floor(diffMs / 86_400_000);
  if (diffDays === 0) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return d.toLocaleDateString([], { weekday: 'short' });
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function avatarColor(id: string, palette: readonly string[]): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return palette[hash % palette.length];
}

// ─── Dynamic Stories bubble config ─────────────────────────────────────────────
// Visual config per category — content itself comes from storyService.
// 'marketplace'/'courts' are always-placeholder (no subsystem exists yet).

// Tile colours are fixed brand tiles (white icon on colour), same in both themes.
const STORY_BUBBLE_CONFIG: Record<StoryCategoryKey, { label: string; bg: string; icon: AppIconName }> = {
  'your-area':    { label: 'Your\nArea',      bg: F.storyTiles.area, icon: 'location' },
  games:          { label: 'Games',           bg: F.storyTiles.games, icon: 'pickleball' },
  tournaments:    { label: 'Tournaments',     bg: F.storyTiles.tournaments, icon: 'trophy' },
  partners:       { label: 'Partners',        bg: F.storyTiles.partners, icon: 'people' },
  marketplace:    { label: 'Marketplace',     bg: F.storyTiles.marketplace, icon: 'pricetag' },
  courts:         { label: 'Courts',          bg: F.storyTiles.courts, icon: 'map' },
};


// ─── Story circle ─────────────────────────────────────────────────────────────

function NewChatCircle() {
  const st = useThemedStyles(stStyles);
  const { roles: th } = useTheme();
  const SIZE = 57;
  return (
    <TouchableOpacity style={st.wrap} activeOpacity={0.75}>
      <View style={[st.dashedRing, { width: SIZE + 8, height: SIZE + 8, borderRadius: (SIZE + 8) / 2 }]}>
        <View style={[st.newInner, { width: SIZE, height: SIZE, borderRadius: SIZE / 2 }]}>
          <Ionicons name="add" size={22} color={th.accent} />
        </View>
      </View>
      <Text style={st.label} numberOfLines={2}>{'New\nChat'}</Text>
    </TouchableOpacity>
  );
}

function StoryCircle({ category }: { category: StoryCategory }) {
  const st = useThemedStyles(stStyles);
  const { roles: th } = useTheme();
  const router = useRouter();
  const SIZE = 57;
  const config = STORY_BUBBLE_CONFIG[category.key];
  const isPlaceholder = category.kind === 'placeholder';
  // Gold ring only when there's real, unviewed content — placeholders and
  // fully-viewed categories get the muted ring so "premium/editorial" reads
  // as live activity, not decoration.
  const ringStyle = isPlaceholder || !category.hasUnviewed ? st.mutedRing : st.goldRing;

  function handlePress() {
    if (isPlaceholder) {
      Alert.alert('Coming Soon', `${config.label.replace('\n', ' ')} stories are on the way.`);
      return;
    }
    router.push(`/story/${category.key}` as never);
  }

  return (
    <TouchableOpacity style={st.wrap} activeOpacity={0.75} onPress={handlePress}>
      <View style={[ringStyle, { width: SIZE + 8, height: SIZE + 8, borderRadius: (SIZE + 8) / 2 }]}>
        <View style={[st.avatar, { width: SIZE, height: SIZE, borderRadius: SIZE / 2, backgroundColor: config.bg, opacity: isPlaceholder ? 0.5 : 1 }]}>
          <AppIcon name={config.icon} size={22} color={F.onStatus} />
        </View>
      </View>
      {!isPlaceholder && category.hasUnviewed && <View style={st.dot} />}
      {/* One word gets one line: at 2 lines iOS broke "Tournaments" into
          "Tournamen / ts". Only labels written with a line break ("Your\nArea")
          get two; adjustsFontSizeToFit is the safety net for a longer word. */}
      <Text
        style={[st.label, isPlaceholder && { color: th.textSecondary }]}
        numberOfLines={config.label.includes('\n') ? 2 : 1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
      >
        {config.label}
      </Text>
    </TouchableOpacity>
  );
}

const stStyles = (th: ThemeRoles) => StyleSheet.create({
  wrap:      { alignItems: 'center', width: 72 },
  goldRing:  { alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, borderColor: th.accent },
  dashedRing:{ alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: th.borderStrong, borderStyle: 'dashed' },
  mutedRing: { alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: th.border },
  avatar:    { alignItems: 'center', justifyContent: 'center' },
  dbText:    { color: th.accent, fontSize: 18, fontWeight: '900', letterSpacing: -0.5 },
  newInner:  { alignItems: 'center', justifyContent: 'center', backgroundColor: th.background },
  dot: {
    position: 'absolute', top: 52, right: 8,
    width: 13, height: 13, borderRadius: 6.5,
    backgroundColor: F.online, borderWidth: 2, borderColor: th.surface,
  },
  // microLabel: the token for the label under a quick-action icon (2026-10-02;
  // caption at 12pt overflowed the 72pt column).
  label: { color: th.textPrimary, fontSize: text.microLabel.size, fontWeight: '700', textAlign: 'center', lineHeight: 13, marginTop: 6 },
});


const ccStyles = (th: ThemeRoles) => StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'flex-start',
    paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: th.border,
    backgroundColor: th.surface, gap: 14,
  },
  avatarWrap: { position: 'relative', flexShrink: 0 },
  avatar: {
    width: 58, height: 58, borderRadius: 29,
    alignItems: 'center', justifyContent: 'center',
  },
  initials:   { color: F.onStatus, fontSize: 18, fontWeight: '800' },
  onlineDot: {
    position: 'absolute', bottom: 0, right: -2,
    width: 13, height: 13, borderRadius: 6.5,
    backgroundColor: F.online, borderWidth: 2, borderColor: th.surface,
  },
  content: { flex: 1, gap: 5 },
  row1:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  nameRow: { flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 },
  name:    { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700' },
  time:    { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  tagRow:  { alignItems: 'flex-start' },
  tag: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    borderWidth: 1, borderRadius: shape.pill,
    paddingHorizontal: 9, paddingVertical: 3,
  },
  tagText: { fontSize: text.cardLabel.size, fontWeight: '800' },
  row3:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  preview: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', flex: 1, marginRight: 8 },
  badge: {
    minWidth: 24, height: 24, borderRadius: 12,
    backgroundColor: th.accent, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 6, flexShrink: 0,
  },
  badgeText: { color: th.onGold, fontSize: text.chipValue.size, fontWeight: '800' },
  swipeAction: {
    width: 76, alignItems: 'center', justifyContent: 'center', height: '100%',
    backgroundColor: th.background, gap: 6,
  },
  swipeActionCircle: {
    width: 46, height: 46, borderRadius: 23,
    alignItems: 'center', justifyContent: 'center',
  },
  swipeActionCircleMute: { backgroundColor: F.swipeMute },
  swipeActionCircleDelete: { backgroundColor: F.swipeDelete },
  swipeActionCircleArchive: { backgroundColor: F.swipeArchive },
  swipeActionText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
});

// ─── Real conversation card ───────────────────────────────────────────────────

function isMuted(c: ConversationSummary): boolean {
  return !!c.muted_until && new Date(c.muted_until).getTime() > Date.now();
}

function RealConvoCard({
  c,
  userId,
  onMuteChange,
  onHide,
  onArchiveChange,
}: {
  c: ConversationSummary;
  userId: string;
  onMuteChange: (id: string, mutedUntil: string | null) => void;
  onHide: (id: string) => void;
  onArchiveChange: (id: string, archivedAt: string | null) => void;
}) {
  const cc = useThemedStyles(ccStyles);
  const { roles: th, scheme } = useTheme();
  const router = useRouter();
  const isGroup = c.kind === 'group';
  const displayName = isGroup ? (c.groupTitle ?? 'Group Chat') : (c.partner?.full_name ?? 'Unknown');
  const initials = getInitials(displayName);
  const bg = avatarColor(c.partner?.id ?? c.id, avatarPalettes[scheme]);
  const muted = isMuted(c);
  const archived = !!c.archived_at;

  const tagIcon = isGroup ? (c.relatedTournamentId ? 'trophy' : 'pickleball') : 'people';
  const tagLabel = isGroup ? (c.relatedTournamentId ? 'Tournament Chat' : 'Community Play') : 'Direct Message';

  function handlePress() {
    if (c.relatedTournamentId) {
      router.push(`/conversation/tournament-${c.relatedTournamentId}` as never);
    } else if (c.relatedPlayEventId) {
      router.push({ pathname: '/community/[id]', params: { id: c.relatedPlayEventId, tab: 'chat' } } as never);
    } else {
      router.push(`/conversation/${c.id}` as never);
    }
  }

  async function handleToggleMute() {
    try {
      if (muted) {
        await unmuteConversation(c.id, userId);
        onMuteChange(c.id, null);
      } else {
        await muteConversation(c.id, userId);
        onMuteChange(c.id, new Date(Date.now() + 100 * 365 * 86_400_000).toISOString());
      }
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Failed to update mute state');
    }
  }

  function handleDelete() {
    Alert.alert(
      'Delete Conversation',
      `Remove this conversation with ${displayName} from your inbox? It will still exist for the other participant.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await hideConversation(c.id, userId);
              onHide(c.id);
            } catch (e: unknown) {
              Alert.alert('Error', e instanceof Error ? e.message : 'Failed to delete conversation');
            }
          },
        },
      ],
    );
  }

  async function handleToggleArchive() {
    try {
      if (archived) {
        await unarchiveConversation(c.id, userId);
        onArchiveChange(c.id, null);
      } else {
        await archiveConversation(c.id, userId);
        onArchiveChange(c.id, new Date().toISOString());
      }
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Failed to update archive state');
    }
  }

  function renderRightActions() {
    return (
      <View style={{ flexDirection: 'row' }}>
        <TouchableOpacity style={cc.swipeAction} onPress={handleToggleMute} activeOpacity={0.7}>
          <View style={[cc.swipeActionCircle, cc.swipeActionCircleMute]}>
            <Ionicons name={muted ? 'notifications' : 'notifications-off'} size={20} color={F.onStatus} />
          </View>
          <Text style={cc.swipeActionText}>{muted ? 'Unmute' : 'Mute'}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={cc.swipeAction} onPress={handleDelete} activeOpacity={0.7}>
          <View style={[cc.swipeActionCircle, cc.swipeActionCircleDelete]}>
            <Ionicons name="trash" size={20} color={F.onStatus} />
          </View>
          <Text style={cc.swipeActionText}>Delete</Text>
        </TouchableOpacity>
        <TouchableOpacity style={cc.swipeAction} onPress={handleToggleArchive} activeOpacity={0.7}>
          <View style={[cc.swipeActionCircle, cc.swipeActionCircleArchive]}>
            <Ionicons name={archived ? 'arrow-undo' : 'archive'} size={20} color={F.onStatus} />
          </View>
          <Text style={cc.swipeActionText}>{archived ? 'Unarchive' : 'Archive'}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <Swipeable renderRightActions={renderRightActions} overshootRight={false}>
      <TouchableOpacity
        style={cc.row}
        activeOpacity={0.7}
        onPress={handlePress}
      >
        {/* Avatar */}
        <View style={cc.avatarWrap}>
          {!isGroup && c.partner?.avatar_url ? (
            <Image
              source={{ uri: c.partner.avatar_url }}
              style={[cc.avatar, { borderRadius: 29 }]}
            />
          ) : (
            <View style={[cc.avatar, { backgroundColor: bg }]}>
              {isGroup ? (
                <Ionicons name={c.relatedTournamentId ? 'trophy' : 'people'} size={22} color={F.onStatus} />
              ) : (
                <Text style={cc.initials}>{initials}</Text>
              )}
            </View>
          )}
          {!isGroup && <View style={cc.onlineDot} />}
        </View>

        {/* Content */}
        <View style={cc.content}>
          {/* Name + time */}
          <View style={cc.row1}>
            <View style={cc.nameRow}>
              <Text style={cc.name} numberOfLines={1}>
                {displayName}
              </Text>
              {muted && (
                <Ionicons name="notifications-off" size={13} color={th.textSecondary} style={{ marginLeft: 6 }} />
              )}
            </View>
            <Text style={cc.time}>{formatTime(c.last_message_at)}</Text>
          </View>

          {/* Status tag */}
          <View style={cc.tagRow}>
            <View style={[cc.tag, { borderColor: th.accent, backgroundColor: th.accentSurface }]}>
              <Ionicons name={tagIcon as never} size={11} color={th.accent} />
              <Text style={[cc.tagText, { color: th.textPrimary }]}>{tagLabel}</Text>
            </View>
          </View>

          {/* Preview + unread badge */}
          <View style={cc.row3}>
            <Text style={cc.preview} numberOfLines={1}>
              {c.last_message_preview ?? (c.last_message_at ? '' : 'No messages yet')}
            </Text>
            {!muted && c.unread_count > 0 && (
              <View style={cc.badge}>
                <Text style={cc.badgeText}>{c.unread_count}</Text>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
    </Swipeable>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────

const FILTER_TABS = ['Primary', 'Requests', 'Archived'] as const;
type FilterTab = typeof FILTER_TABS[number];

export default function ChatScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, loading: authLoading } = useSession();
  const [search, setSearch]         = useState('');
  const searchInputRef = useRef<TextInput>(null);
  const [tab, setTab]               = useState<FilterTab>('Primary');
  const [convos, setConvos]         = useState<ConversationSummary[]>([]);
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState<string | null>(null);
  const [storyCategories, setStoryCategories] = useState<StoryCategory[]>([]);
  const { setTriggerVisible } = useSlideMenu();

  useEffect(() => {
    if (!authLoading && !user) router.replace('/sign-in' as never);
  }, [user, authLoading, router]);

  // Hide the floating hamburger trigger while this screen is focused. Restored on blur.
  useFocusEffect(
    useCallback(() => {
      setTriggerVisible(false);
      return () => setTriggerVisible(true);
    }, [setTriggerVisible]),
  );

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchConversations(user.id, { mode: tab === 'Archived' ? 'archived' : 'primary' });
      setConvos(data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load conversations');
    } finally {
      setLoading(false);
    }
  }, [user?.id, tab]);

  const loadStories = useCallback(async () => {
    if (!user?.id) return;
    try {
      const categories = await fetchStoryCategories(user.id);
      setStoryCategories(categories);
    } catch {
      // Story row is non-critical — fail silently and just show nothing rather
      // than blocking the inbox the user actually came here for.
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); loadStories(); }, [load, loadStories]));

  const handleMuteChange = useCallback((id: string, mutedUntil: string | null) => {
    setConvos((prev) => prev.map((c) => (c.id === id ? { ...c, muted_until: mutedUntil } : c)));
  }, []);

  const handleHide = useCallback((id: string) => {
    setConvos((prev) => prev.filter((c) => c.id !== id));
  }, []);

  // Toggling archive always removes the row from whichever list is currently
  // showing — archiving drops it from Primary, unarchiving drops it from
  // Archived — since either action moves it out of the tab you're looking at.
  const handleArchiveChange = useCallback((id: string, _archivedAt: string | null) => {
    setConvos((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const visible = convos.filter(c =>
    !search ||
    (c.partner?.full_name ?? c.groupTitle ?? '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <StatusBar style={statusBarStyle} />

      {/* ── HEADER ── */}
      <View style={s.header}>
        <Text style={s.title}>Messages</Text>
        <View style={s.headerRight}>
          <TouchableOpacity style={s.iconBtn} onPress={() => searchInputRef.current?.focus()} accessibilityRole="button" accessibilityLabel="Search">
            <Ionicons name="search" size={24} color={th.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity style={s.iconBtn} onPress={() => router.push('/new-message' as never)}>
            <Ionicons name="create-outline" size={24} color={th.textPrimary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* ── SEARCH ── */}
      <View style={s.searchWrap}>
        <View style={s.searchBar}>
          <Ionicons name="search-outline" size={16} color={th.textSecondary} />
          <TextInput
            ref={searchInputRef}
            style={s.searchInput}
            placeholder="Search messages or players..."
            placeholderTextColor={th.textSecondary}
            value={search}
            onChangeText={setSearch}
          />
          <TouchableOpacity>
            <Ionicons name="options-outline" size={20} color={th.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* ── STORIES ── */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.storiesRow}
        style={s.storiesStrip}
      >
        {storyCategories.map(category => <StoryCircle key={category.key} category={category} />)}
        <NewChatCircle />
      </ScrollView>

      {/* Separator */}
      <View style={s.separator} />

      {/* ── FILTER TABS ── */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.filterRow}
        style={s.filterStrip}
      >
        {FILTER_TABS.map(f => {
          const active = tab === f;
          return (
            <TouchableOpacity
              key={f}
              style={[s.filterTab, active && s.filterTabActive]}
              onPress={() => setTab(f)}
            >
              <Text style={[s.filterLabel, active && s.filterLabelActive]}>{f}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Separator */}
      <View style={s.separator} />

      {/* ── LIST ── */}
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <FlatList
          data={visible}
          keyExtractor={c => c.id}
          renderItem={({ item }) => (
            <RealConvoCard
              c={item}
              userId={user?.id ?? ''}
              onMuteChange={handleMuteChange}
              onHide={handleHide}
              onArchiveChange={handleArchiveChange}
            />
          )}
          showsVerticalScrollIndicator={false}
          style={s.list}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
          ListEmptyComponent={
            search ? (
              <EmptyState
                icon="search-outline"
                title="No results"
                message={`Nothing matches "${search}".`}
              />
            ) : (
              <EmptyState
                icon="chatbubbles-outline"
                title="No conversations yet"
                message="Message a player from their profile to start one."
              />
            )
          }
        />
      )}
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.surface },

  // Header
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingLeft: 16, paddingRight: 16, paddingVertical: 12, backgroundColor: th.surface,
  },
  title:       { flex: 1, color: th.textPrimary, fontSize: text.pageTitle.size, fontWeight: '900' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn:     { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  composeBtn: {
    width: 40, height: 40, borderRadius: shape.panel,
    backgroundColor: th.accent, alignItems: 'center', justifyContent: 'center',
  },

  // Search
  searchWrap: { paddingHorizontal: 16, paddingBottom: 14, backgroundColor: th.surface },
  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: th.surfaceElevated, borderRadius: shape.cta,
    paddingHorizontal: 14, paddingVertical: 11,
  },
  searchInput: { flex: 1, color: th.textPrimary, fontSize: text.body.size, padding: 0 },

  // Stories — flexShrink:0 stops the column from compressing this strip (which clipped the
  // labels); flexGrow:0 makes it hug its content height. No magic pixel height needed.
  storiesStrip: { backgroundColor: th.surface, flexGrow: 0, flexShrink: 0 },
  storiesRow:   { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 12 },

  // Separator
  separator: { height: 1, backgroundColor: th.border },

  // List — owns the remaining space below the fixed strips and scrolls internally.
  list: { flex: 1 },

  // Filter tabs — same flex guard so the strip can't be compressed by the column.
  filterStrip: { backgroundColor: th.surface, flexGrow: 0, flexShrink: 0 },
  filterRow: {
    flexDirection: 'row', gap: 8,
    paddingHorizontal: 16, paddingVertical: 12,
  },
  filterTab: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 18, paddingVertical: 9,
    borderRadius: shape.pill, borderWidth: 1.5, borderColor: th.border,
    backgroundColor: th.surface,
  },
  filterTabActive:      { backgroundColor: th.primary, borderColor: th.textPrimary },
  filterLabel:          { color: th.textSecondary, fontSize: text.controlLabel.size, fontWeight: '700' },
  filterLabelActive:    { color: th.onPrimary },
  reqBadge: {
    minWidth: 20, height: 20, borderRadius: 10,
    backgroundColor: th.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5,
  },
  reqBadgeActive:     { backgroundColor: whiteA(0.2) },
  reqBadgeText:       { color: th.textPrimary, fontSize: text.cardLabel.size, fontWeight: '800' },
  reqBadgeTextActive: { color: th.onPrimary },

  // Empty
  empty:     { alignItems: 'center', paddingTop: 60, gap: 12 },
  emptyText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
});
