import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, StyleSheet, Image, ActivityIndicator } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '@/hooks/useSession';
import { searchPlayers, type InvitablePlayer } from '@/lib/supabase/playEventInvites';
import { setRosterSlot, type RosterSlot } from '@/lib/logSessionStore';
import { spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';

const SLOT_TITLES: Record<RosterSlot, string> = {
  partner: 'Add Partner',
  opponent1: 'Add Opponent',
  opponent2: 'Add Opponent',
};

function initialsFor(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || '?';
}

export default function SearchPlayerScreen() {
  const styles = useThemedStyles(stylesStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  const params = useLocalSearchParams<{ slot?: RosterSlot }>();
  const slot: RosterSlot = params.slot ?? 'partner';

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<InvitablePlayer[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!user?.id) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const rows = await searchPlayers(user.id, trimmed);
        if (!cancelled) setResults(rows);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, user?.id]);

  function selectPlayer(player: InvitablePlayer) {
    setRosterSlot(slot, {
      temporary: false,
      profileId: player.id,
      name: player.full_name,
      avatarUrl: player.avatar_url,
    });
    router.back();
  }

  function addTemporary() {
    router.replace({
      pathname: '/log-session/add-player',
      params: { slot, prefillName: query.trim() },
    });
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar style={statusBarStyle} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.iconBtn} onPress={() => router.back()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={20} color={th.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>{SLOT_TITLES[slot]}</Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={styles.body}>
        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={18} color={th.textSecondary} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder="Search players by name"
            placeholderTextColor={th.textSecondary}
            autoFocus
            autoCapitalize="words"
            returnKeyType="search"
          />
        </View>

        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator size="small" color={th.accent} />
          </View>
        ) : query.trim().length < 2 ? (
          <View style={styles.centered}>
            <Text style={styles.hintText}>Type at least 2 characters to search.</Text>
          </View>
        ) : results.length === 0 ? (
          <View style={styles.centered}>
            <Text style={styles.hintText}>No players found for {query.trim()}.</Text>
          </View>
        ) : (
          <View style={styles.list}>
            {results.map((player) => (
              <TouchableOpacity
                key={player.id}
                style={styles.resultRow}
                activeOpacity={0.8}
                onPress={() => selectPlayer(player)}
              >
                {player.avatar_url ? (
                  <Image source={{ uri: player.avatar_url }} style={styles.avatar} />
                ) : (
                  <View style={styles.avatarFallback}>
                    <Text style={styles.avatarInitials}>{initialsFor(player.full_name)}</Text>
                  </View>
                )}
                <Text style={styles.resultName} numberOfLines={1}>{player.full_name}</Text>
                <Ionicons name="chevron-forward" size={18} color={th.textSecondary} />
              </TouchableOpacity>
            ))}
          </View>
        )}

        <TouchableOpacity style={styles.tempRow} activeOpacity={0.8} onPress={addTemporary}>
          <Ionicons name="person-add-outline" size={16} color={th.textPrimary} />
          <Text style={styles.tempRowText}>Cannot find them? Add as a temporary player</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const stylesStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.surface },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.screenH,
    paddingVertical: 12,
  },
  iconBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  title: { color: th.textPrimary, fontSize: text.sectionTitle.size, fontWeight: '900' },
  body: { flex: 1, paddingHorizontal: spacing.screenH, paddingTop: spacing.md },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: th.border,
    borderRadius: shape.panel,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.md,
  },
  searchInput: {
    flex: 1,
    color: th.textPrimary,
    fontSize: text.body.size, fontWeight: '500',
    paddingVertical: 12,
  },
  centered: { paddingVertical: spacing.xxl, alignItems: 'center' },
  hintText: {
    color: th.textSecondary,
    fontSize: text.caption.size, fontWeight: '500',
    textAlign: 'center',
  },
  list: { gap: spacing.sm },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderColor: th.border,
    borderRadius: shape.card,
    padding: spacing.md,
  },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  avatarFallback: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: th.accentBg,
  },
  avatarInitials: {
    fontWeight: '700', color: th.accent,
    fontSize: 13,
  },
  resultName: {
    color: th.textPrimary,
    fontSize: text.body.size, fontWeight: '500',
    flex: 1,
  },
  tempRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderColor: th.border,
    borderStyle: 'dashed',
    borderRadius: shape.panel,
    paddingVertical: spacing.md,
    marginTop: spacing.md,
  },
  tempRowText: {
    color: th.textPrimary,
    fontSize: text.caption.size, fontWeight: '500',
  },
});
