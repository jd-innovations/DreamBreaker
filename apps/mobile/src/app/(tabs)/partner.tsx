import React, { useCallback, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, Image, ActivityIndicator, Alert,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { useSession } from '@/hooks/useSession';
import { useSlideMenu } from '@/components/SlideMenu';
import { fetchMyGroups, fetchDiscoverGroups, fetchGroupUnreadCounts, joinGroup, type Group } from '@/lib/groupService';


// ─── My Group card ─────────────────────────────────────────────────────────

function MyGroupCard({ g, unread }: { g: Group; unread: number }) {
  const gc = useThemedStyles(gcStyles);
  const { roles: th } = useTheme();
  const FALLBACK = 'https://images.unsplash.com/photo-1554068865-24cecd4e34b8?w=400&h=200&fit=crop&q=80';
  return (
    <TouchableOpacity
      style={gc.card}
      activeOpacity={0.85}
      onPress={() => router.push(`/groups/${g.id}` as never)}
    >
      <View>
        <Image source={{ uri: g.image_url ?? FALLBACK }} style={gc.image} resizeMode="cover" />
        {/* Unread activity since this member last opened the group. Groups had
            no read state until 2026-09-23, which is why every post used to
            notify everyone — this badge is what that was standing in for. */}
        {unread > 0 && (
          <View style={gc.badge}>
            <Text style={gc.badgeText}>{unread > 9 ? '9+' : unread}</Text>
          </View>
        )}
      </View>
      <View style={gc.info}>
        <Text style={gc.name} numberOfLines={2}>{g.name}</Text>
        <View style={gc.metaRow}>
          <Ionicons name="people-outline" size={12} color={th.textSecondary} />
          <Text style={gc.meta}>{g.memberCount.toLocaleString()} Members</Text>
        </View>
        <View style={gc.statusChip}>
          <Ionicons name="shield-checkmark-outline" size={11} color={th.accent} />
          <Text style={gc.statusText}>
            {g.privacy === 'public' ? 'Public' : g.privacy === 'private' ? 'Private' : 'Secret'}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const gcStyles = (th: ThemeRoles) => StyleSheet.create({
  card: {
    width: 160, backgroundColor: th.surface, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.border, overflow: 'hidden',
    shadowColor: th.shadow, shadowOpacity: 0.06, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 }, elevation: 3,
  },
  image: { width: '100%', height: 90 },
  // Sits on the card image, top-right. Gold on navy like every other count in
  // the app, and never wider than '9+' so a busy group cannot stretch it.
  badge: {
    position: 'absolute', top: 6, right: 6, minWidth: 20, height: 20,
    borderRadius: 10, paddingHorizontal: 5, backgroundColor: th.primary,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: th.accent,
  },
  badgeText: { color: th.accentOnPrimary, fontSize: text.microLabel.size, fontWeight: '800' },
  info: { padding: 10, gap: 5 },
  name: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700', lineHeight: 17 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  meta: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  statusChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    alignSelf: 'flex-start', borderRadius: shape.badge,
    paddingHorizontal: 6, paddingVertical: 3, backgroundColor: th.accentSurface,
  },
  statusText: { color: th.accent, fontSize: text.microLabel.size, fontWeight: '700' },
});

// ─── Discover card ──────────────────────────────────────────────────────────

function DiscoverCard({ g, onJoined }: { g: Group; onJoined: () => void }) {
  const dc = useThemedStyles(dcStyles);
  const { roles: th } = useTheme();
  const [joining, setJoining] = useState(false);
  const [joined, setJoined] = useState(false);
  const { user } = useSession();

  async function handleJoin(e: { stopPropagation: () => void }) {
    e.stopPropagation();
    if (!user?.id || joined || joining) return;
    setJoining(true);
    try {
      await joinGroup(g.id, user.id);
      setJoined(true);
      onJoined();
    } catch (err: unknown) {
      Alert.alert('Could not join', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setJoining(false);
    }
  }

  return (
    <TouchableOpacity
      style={dc.card}
      activeOpacity={0.85}
      onPress={() => router.push(`/groups/${g.id}` as never)}
    >
      <Image
        source={{ uri: g.image_url ?? 'https://images.unsplash.com/photo-1526888935184-a82d2a4b7e67?w=400&h=300&fit=crop&q=80' }}
        style={dc.image}
        resizeMode="cover"
      />
      <View style={dc.body}>
        <Text style={dc.name} numberOfLines={2}>{g.name}</Text>
        <View style={dc.metaRow}>
          <Text style={dc.meta}>{g.memberCount.toLocaleString()} Members</Text>
          <View style={dc.dot} />
          <Text style={dc.meta}>{g.skill}</Text>
        </View>
        {!!g.description && <Text style={dc.desc} numberOfLines={2}>{g.description}</Text>}
        <TouchableOpacity
          style={[dc.joinBtn, joined && dc.joinBtnRequested]}
          onPress={handleJoin}
          activeOpacity={0.8}
          disabled={joining || joined}
        >
          {joining ? (
            <ActivityIndicator size="small" color={th.onGold} />
          ) : (
            <Text style={[dc.joinText, joined && dc.joinTextRequested]}>{joined ? 'Joined' : 'Join'}</Text>
          )}
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
}

const dcStyles = (th: ThemeRoles) => StyleSheet.create({
  card: {
    flexDirection: 'column', backgroundColor: th.surface, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.border, overflow: 'hidden',
    shadowColor: th.shadow, shadowOpacity: 0.05, shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
  image: { width: '100%', height: 120 },
  body: { padding: 12, gap: 5 },
  name: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meta: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  dot: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: th.textSecondary },
  desc: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 17, marginBottom: 4 },
  joinBtn: {
    backgroundColor: th.accent, borderRadius: shape.pill,
    paddingHorizontal: 14, paddingVertical: 10,
    alignSelf: 'stretch', alignItems: 'center',
  },
  joinBtnRequested: { backgroundColor: th.background, borderWidth: 1.5, borderColor: th.border },
  joinText: { color: th.onGold, fontSize: text.action.size, fontWeight: '800' },
  joinTextRequested: { color: th.textSecondary },
});

// ─── Section header ─────────────────────────────────────────────────────────

function SectionHeader({ title }: { title: string }) {
  const sh = useThemedStyles(shStyles);
  return (
    <View style={sh.row}>
      <Text style={sh.title}>{title}</Text>
    </View>
  );
}
const shStyles = (th: ThemeRoles) => StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  title: { color: th.textPrimary, fontSize: text.sectionTitle.size, fontWeight: '900' },
});

// ─── Main ───────────────────────────────────────────────────────────────────

export default function GroupsScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  const { setTriggerVisible } = useSlideMenu();
  const [myGroups, setMyGroups] = useState<Group[]>([]);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [discoverGroups, setDiscoverGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      setTriggerVisible(false);
      return () => setTriggerVisible(true);
    }, [setTriggerVisible]),
  );

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true);
    try {
      const [mine, discover, counts] = await Promise.all([
        fetchMyGroups(user.id),
        fetchDiscoverGroups(user.id),
        fetchGroupUnreadCounts(),
      ]);
      setMyGroups(mine);
      setDiscoverGroups(discover);
      setUnread(counts);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <View style={s.root}>
      <StatusBar style={statusBarStyle} />

      {/* Safe-area inset on the HEADER, not the root, so the white header
          colour runs to the top of the screen. Pattern from wallet.tsx. */}
      <View style={[s.header, { paddingTop: insets.top + 16 }]}>
        <View style={s.headerText}>
          <Text style={s.pageTitle}>Groups</Text>
        </View>
        <TouchableOpacity
          style={s.createBtn}
          onPress={() => router.push('/groups/create' as never)}
          activeOpacity={0.85}
        >
          <Ionicons name="add" size={16} color={th.accent} />
          <Text style={s.createBtnText}>Create Group</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={s.loading}><ActivityIndicator color={th.accent} /></View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 110 }]}
        >
          <View style={s.section}>
            <SectionHeader title="My Groups" />
            {myGroups.length === 0 ? (
              <View style={s.emptyGroups}>
                <Ionicons name="people-outline" size={28} color={th.border} />
                <Text style={s.emptyGroupsTitle}>No groups yet</Text>
                <Text style={s.emptyGroupsSub}>Create a group or join one to get started.</Text>
                <TouchableOpacity
                  style={s.emptyCreateBtn}
                  onPress={() => router.push('/groups/create' as never)}
                  activeOpacity={0.85}
                >
                  <Ionicons name="add" size={15} color={th.accent} />
                  <Text style={s.emptyCreateText}>Create Group</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.hScroll}>
                {myGroups.map((g) => <MyGroupCard key={g.id} g={g} unread={unread[g.id] ?? 0} />)}
              </ScrollView>
            )}
          </View>

          <View style={s.section}>
            <SectionHeader title="Discover Groups" />
            {discoverGroups.length === 0 ? (
              <Text style={s.emptyDiscover}>No public groups to discover yet.</Text>
            ) : (
              <View style={s.discoverList}>
                {discoverGroups.map((g) => <DiscoverCard key={g.id} g={g} onJoined={load} />)}
              </View>
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

// ─── Styles ─────────────────────────────────────────────────────────────────

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background },

  header: {
    flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between',
    paddingHorizontal: spacing.screenH, paddingVertical: 16,
    backgroundColor: th.surface, borderBottomWidth: 1, borderBottomColor: th.border,
  },
  headerText: { flex: 1, marginRight: 12 },
  pageTitle: { color: th.textPrimary, fontSize: text.pageTitle.size, fontWeight: '900', marginBottom: 2 },
  pageSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  createBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    borderWidth: 1.5, borderColor: th.accent, borderRadius: shape.pill,
    paddingHorizontal: 12, paddingVertical: 8, marginTop: 4, flexShrink: 0,
  },
  createBtnText: { color: th.accent, fontSize: text.action.size, fontWeight: '800' },

  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  scroll: { paddingTop: 20, paddingHorizontal: spacing.screenH, gap: 8 },
  section: { marginBottom: 24 },

  hScroll: { gap: 12, paddingBottom: 4 },

  emptyGroups: {
    backgroundColor: th.surface, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.border,
    padding: 24, alignItems: 'center', gap: 8,
  },
  emptyGroupsTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  emptyGroupsSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center', lineHeight: 18 },
  emptyCreateBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    borderWidth: 1.5, borderColor: th.accentBorder, borderRadius: shape.pill,
    paddingHorizontal: 14, paddingVertical: 8, marginTop: 4,
  },
  emptyCreateText: { color: th.accent, fontSize: text.action.size, fontWeight: '800' },

  emptyDiscover: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center', paddingVertical: 16 },

  discoverList: { gap: 12 },
});
