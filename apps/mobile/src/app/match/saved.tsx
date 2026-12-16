import React, { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, Image, TextInput, Alert, ActivityIndicator,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { formatPlayerRating } from '@/lib/playerRating';
import { spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { supabase } from '@/lib/supabase';
import { useSupportContext } from '@/lib/support/supportContext';
import { fetchContacts, removeContact } from '@/lib/supabase/savedPlayers';
import type { SavedPlayer } from '@/lib/connectionStore';


type Filter = 'All' | 'Recent';
const FILTERS: Filter[] = ['All', 'Recent'];
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function Avatar({ uri, size }: { uri?: string; size: number }) {
  const av = useThemedStyles(avStyles);
  const { roles: th } = useTheme();
  if (uri) {
    return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  }
  return (
    <View style={[av.circle, { width: size, height: size, borderRadius: size / 2 }]}>
      <Ionicons name="person" size={size * 0.46} color={th.textSecondary} />
    </View>
  );
}
const avStyles = (th: ThemeRoles) => StyleSheet.create({
  circle: { backgroundColor: th.background, borderWidth: 1, borderColor: th.border, alignItems: 'center', justifyContent: 'center' },
});

function PlayerCard({ sp, onRemove }: { sp: SavedPlayer; onRemove: () => void }) {
  const pc = useThemedStyles(pcStyles);
  const { roles: th } = useTheme();
  const p = sp.player;
  return (
    <View style={pc.card}>
      <View style={pc.topRow}>
        <Avatar uri={p.photoUri} size={60} />
        <View style={pc.info}>
          <View style={pc.nameRow}>
            <Text style={pc.name}>{p.name}</Text>
            <View style={pc.duprBadge}>
              <Ionicons name="speedometer-outline" size={11} color={th.accent} />
              <Text style={pc.duprText}>{formatPlayerRating({ value: p.dupr, source: p.ratingSource })}</Text>
            </View>
          </View>
          <View style={pc.metaRow}>
            <Ionicons name="location-outline" size={12} color={th.textSecondary} />
            <Text style={pc.meta}>{p.location} · {p.distance} mi</Text>
          </View>
          <Text style={pc.detail}>Looking for: <Text style={pc.detailVal}>{p.lookingFor}</Text></Text>
        </View>
      </View>

      <View style={pc.actions}>
        <TouchableOpacity
          style={pc.actionBtn}
          onPress={() => router.push(`/match/profile/${p.id}` as never)}
        >
          <Ionicons name="person-outline" size={16} color={th.textPrimary} />
          <Text style={pc.actionText}>Profile</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[pc.actionBtn, pc.actionBtnGold]}
          onPress={() => router.push(
            `/players/${p.id}/invite?name=${encodeURIComponent(p.name)}` as never,
          )}
        >
          <Ionicons name="paper-plane-outline" size={16} color={th.onGold} />
          <Text style={[pc.actionText, { color: th.onGold }]}>Invite</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={pc.removeBtn}
          onPress={() => Alert.alert(
            'Remove Player',
            `Remove ${p.name} from your saved players?`,
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Remove', style: 'destructive', onPress: onRemove },
            ],
          )}
        >
          <Ionicons name="trash-outline" size={18} color={th.danger} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const pcStyles = (th: ThemeRoles) => StyleSheet.create({
  card: {
    backgroundColor: th.surface, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.border,
    padding: 14, gap: 12,
    shadowColor: th.shadow, shadowOpacity: 0.04, shadowRadius: 6, shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  topRow: { flexDirection: 'row', gap: 12 },
  info: { flex: 1, gap: 3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  name: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500' },
  duprBadge: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  duprText: { color: th.accent, fontSize: text.chipValue.size, fontWeight: '800' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  meta: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  detail: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  detailVal: { color: th.textPrimary, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: 8 },
  actionBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderWidth: 1.5, borderColor: th.border, borderRadius: shape.cta, paddingVertical: 9,
  },
  actionBtnGold: { backgroundColor: th.accent, borderColor: th.accent },
  actionText: { color: th.textPrimary, fontSize: text.action.size, fontWeight: '800' },
  removeBtn: {
    width: 42, borderWidth: 1.5, borderColor: th.dangerBg,
    borderRadius: shape.cta, alignItems: 'center', justifyContent: 'center',
    backgroundColor: th.dangerBg,
  },
});

/**
 * Kept as a thin wrapper over the shared module. This screen and the Contacts
 * tab inside My Connections render the same list, and two copies of "what
 * counts as a contact" — a magic `kind` value in a shared table — would drift.
 */
async function fetchSaved(): Promise<SavedPlayer[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  return fetchContacts(user.id);
}

export default function SavedPlayersScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets  = useSafeAreaInsets();
  const [search, setSearch]   = useState('');
  const [filter, setFilter]   = useState<Filter>('All');
  const [saved, setSaved]     = useState<SavedPlayer[]>([]);
  const [loading, setLoading] = useState(true);

  // Measured rather than hardcoded so the floating support button clears
  // this bar even if its height changes. The safe-area inset is subtracted
  // because the button applies that itself - reporting the raw height would
  // count it twice - and rounded because the support registry re-registers
  // on any change to the serialized context.
  const [barHeight, setBarHeight] = useState(0);

  useSupportContext({ feature: 'match', bottomClearance: barHeight });

  useFocusEffect(useCallback(() => {
    let cancelled = false;
    setLoading(true);
    fetchSaved().then(data => {
      if (!cancelled) { setSaved(data); setLoading(false); }
    });
    return () => { cancelled = true; };
  }, []));

  async function handleRemove(sp: SavedPlayer) {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) await removeContact(user.id, sp.player.id);
    setSaved(prev => prev.filter(s => s.player.id !== sp.player.id));
  }

  const shown = saved.filter(sp => {
    const matchesSearch = sp.player.name.toLowerCase().includes(search.toLowerCase());
    if (filter === 'Recent') return matchesSearch && Date.now() - new Date(sp.savedAt).getTime() < WEEK_MS;
    return matchesSearch;
  });

  return (
    <View style={s.root}>
      <StatusBar style={statusBarStyle} />

      {/* Safe-area inset on the HEADER, not the root, so the white header
          colour runs to the top of the screen. Pattern from wallet.tsx. */}
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity style={s.backBtn} onPress={() => router.back()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={20} color={th.textPrimary} />
        </TouchableOpacity>
        <View style={s.headerCenter}>
          <Text style={s.title}>My Contacts</Text>
          <Text style={s.subtitle}>Players you've saved. Private to you.</Text>
        </View>
        <View style={{ width: 36 }} />
      </View>

      <View style={s.statsRow}>
        {([
          { val: saved.length,                                                                             label: 'Saved'     },
          { val: saved.filter(sp => sp.player.distance < 20).length,                                      label: 'Nearby'    },
          { val: saved.filter(sp => Date.now() - new Date(sp.savedAt).getTime() < WEEK_MS).length,        label: 'This Week' },
        ] as { val: number; label: string }[]).map((stat, i) => (
          <View key={i} style={[s.statCell, i < 2 && s.statCellBorder]}>
            <Text style={s.statVal}>{stat.val}</Text>
            <Text style={s.statLabel}>{stat.label}</Text>
          </View>
        ))}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 110 }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={s.searchBar}>
          <Ionicons name="search-outline" size={18} color={th.textSecondary} />
          <TextInput
            style={s.searchInput}
            placeholder="Search players..."
            placeholderTextColor={th.textSecondary}
            value={search}
            onChangeText={setSearch}
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filterRow}>
          {FILTERS.map((f) => (
            <TouchableOpacity
              key={f}
              style={[s.filterChip, filter === f && s.filterChipActive]}
              onPress={() => setFilter(f)}
            >
              <Text style={[s.filterText, filter === f && s.filterTextActive]}>{f}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {loading ? (
          <View style={s.empty}>
            <ActivityIndicator size="large" color={th.textPrimary} />
          </View>
        ) : shown.length > 0 ? (
          <View style={s.list}>
            {shown.map(sp => (
              <TouchableOpacity
                key={sp.player.id}
                activeOpacity={0.97}
                onPress={() => router.push(`/match/profile/${sp.player.id}` as never)}
              >
                <PlayerCard sp={sp} onRemove={() => handleRemove(sp)} />
              </TouchableOpacity>
            ))}
          </View>
        ) : (
          <View style={s.empty}>
            <Ionicons name="bookmark-outline" size={52} color={th.textSecondary} />
            <Text style={s.emptyTitle}>No saved players yet</Text>
            <Text style={s.emptySub}>Save players from Partner Finder to see them here.</Text>
            <TouchableOpacity style={s.emptyBtn} onPress={() => router.back()} activeOpacity={0.85}>
              <Text style={s.emptyBtnText}>Find Players</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      <View
        style={[s.footerBar, { paddingBottom: insets.bottom + 12 }]}
        onLayout={e => {
          const h = Math.round(Math.max(0, e.nativeEvent.layout.height - insets.bottom));
          setBarHeight(prev => (prev === h ? prev : h));
        }}
      >
        <TouchableOpacity style={s.findMoreBtn} onPress={() => router.back()} activeOpacity={0.85}>
          <Ionicons name="add" size={18} color="#FFFFFF" />
          <Text style={s.findMoreText}>Find More Players</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background },
  header: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 4,
    paddingHorizontal: spacing.screenH, paddingVertical: 12,
    backgroundColor: th.surface, borderBottomWidth: 1, borderBottomColor: th.border,
  },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  headerCenter: { flex: 1 },
  title: { color: th.textPrimary, fontSize: text.cardTitle.size, fontWeight: '800' },
  subtitle: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 2 },
  statsRow: {
    flexDirection: 'row', backgroundColor: th.surface,
    borderBottomWidth: 1, borderBottomColor: th.border,
  },
  statCell: { flex: 1, alignItems: 'center', paddingVertical: 12 },
  statCellBorder: { borderRightWidth: 1, borderRightColor: th.border },
  statVal: { color: th.textPrimary, fontSize: text.cardTitle.size, fontWeight: '800' },
  statLabel: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 2 },
  scroll: { paddingHorizontal: spacing.screenH, paddingTop: 16, gap: 4 },
  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: th.surface, borderRadius: shape.panel, borderWidth: 1.5, borderColor: th.border,
    paddingHorizontal: 14, paddingVertical: 12, marginBottom: 12,
  },
  searchInput: { flex: 1, color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', padding: 0 },
  filterRow: { gap: 8, paddingBottom: 16 },
  filterChip: { borderRadius: shape.pill, borderWidth: 1.5, borderColor: th.border, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: th.surface },
  filterChipActive: { backgroundColor: th.primary, borderColor: th.textPrimary },
  filterText: { color: th.textSecondary, fontSize: text.controlLabel.size, fontWeight: '700' },
  filterTextActive: { color: th.onPrimary },
  list: { gap: 12 },
  empty: { alignItems: 'center', paddingTop: 60, gap: 12 },
  emptyTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  emptySub: { color: th.textSecondary, fontSize: text.body.size, fontWeight: '500', textAlign: 'center', lineHeight: 20 },
  emptyBtn: { backgroundColor: th.accent, borderRadius: shape.cta, paddingHorizontal: 28, paddingVertical: 13, marginTop: 8 },
  emptyBtnText: { color: th.onGold, fontSize: text.actionLarge.size, fontWeight: '800' },
  footerBar: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: th.surface, borderTopWidth: 1, borderTopColor: th.border,
    paddingHorizontal: spacing.screenH, paddingTop: 12,
  },
  findMoreBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: th.primary, borderRadius: shape.cta, paddingVertical: 15,
  },
  findMoreText: { color: th.onPrimary, fontSize: text.actionLarge.size, fontWeight: '800' },
});
