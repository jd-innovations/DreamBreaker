import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, Image, TextInput, ActivityIndicator, Alert,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { goBack } from '@/lib/navigation';
import { useSession } from '@/hooks/useSession';
import { getOrCreateConversation } from '@/lib/conversationService';
import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { formatPlayerRating } from '@/lib/playerRating';
import {
  searchDirectory, nearbyDirectory, distanceLabel, mutualLabel, MIN_DIRECTORY_QUERY, NEARBY_PAGE, type DirectoryPlayer,
} from '@/lib/supabase/playerDirectory';
import { useCurrentLocation } from '@/lib/location';


/** Long enough that a fast typist makes one request, short enough to feel live. */
const DEBOUNCE_MS = 300;

function Avatar({ uri, size }: { uri: string | null; size: number }) {
  const av = useThemedStyles(avStyles);
  const { roles: th } = useTheme();
  if (uri) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  return (
    <View style={[av.circle, { width: size, height: size, borderRadius: size / 2 }]}>
      <Ionicons name="person" size={size * 0.46} color={th.textSecondary} />
    </View>
  );
}
const avStyles = (th: ThemeRoles) => StyleSheet.create({
  circle: {
    backgroundColor: th.background, borderWidth: 1, borderColor: th.border,
    alignItems: 'center', justifyContent: 'center',
  },
});

function PlayerRow({ player, onMessage, messaging }: {
  player: DirectoryPlayer;
  onMessage: () => void;
  messaging: boolean;
}) {
  const r = useThemedStyles(rStyles);
  const { roles: th } = useTheme();
  const mutuals = mutualLabel(player.mutualCount);
  return (
    <TouchableOpacity
      style={r.card}
      activeOpacity={0.85}
      onPress={() => router.push(`/match/profile/${player.id}` as never)}
      accessibilityRole="button"
      accessibilityLabel={`${player.name}${mutuals ? `, ${mutuals}` : ''}`}
    >
      <Avatar uri={player.avatarUrl} size={48} />

      <View style={{ flex: 1 }}>
        <View style={r.nameRow}>
          <Text style={r.name} numberOfLines={1}>{player.name}</Text>
          {player.isConnected && (
            <View style={r.connectedPill}>
              <Ionicons name="checkmark" size={10} color={th.accent} />
              <Text style={r.connectedText}>CONNECTED</Text>
            </View>
          )}
        </View>

        {!!player.handle && <Text style={r.handle} numberOfLines={1}>@{player.handle}</Text>}

        <View style={r.metaRow}>
          <Ionicons name="speedometer-outline" size={12} color={th.accent} />
          <Text style={r.meta}>{formatPlayerRating(player.rating)}</Text>
          {!player.place && !!player.location && (
            <>
              <View style={r.dot} />
              <Text style={r.meta} numberOfLines={1}>{player.location}</Text>
            </>
          )}
        </View>

        {/* Nearby list: where they play, in public terms only (home court or
            city), and roughly how far that is. Never the player's own location. */}
        {!!player.place && (
          <View style={r.metaRow}>
            <Ionicons name={player.placeKind === 'court' ? 'tennisball-outline' : 'location-outline'} size={12} color={th.textSecondary} />
            <Text style={r.meta} numberOfLines={1}>
              {player.placeKind === 'court' ? `Plays at ${player.place}` : player.place}
              {distanceLabel(player.distanceMiles) ? ` · ${distanceLabel(player.distanceMiles)}` : ''}
            </Text>
          </View>
        )}

        {/* The trust signal. A rating tells you whether a stranger is worth
            playing; a shared connection tells you whether they are worth
            tapping — which is the decision actually being made on this row. */}
        {!!mutuals && (
          <View style={r.mutualRow}>
            <Ionicons name="people-outline" size={12} color={th.textSecondary} />
            <Text style={r.mutual}>{mutuals}</Text>
          </View>
        )}
      </View>

      {/* Straight to a thread. No relationship needed since 20260921170000 —
          the recipient's control is block and report, not a locked door. */}
      <TouchableOpacity
        style={r.msgBtn}
        onPress={onMessage}
        disabled={messaging}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={`Message ${player.name}`}
      >
        {messaging
          ? <ActivityIndicator size="small" color={th.textPrimary} />
          : <Ionicons name="chatbubble-outline" size={17} color={th.textPrimary} />}
      </TouchableOpacity>
    </TouchableOpacity>
  );
}

export default function PlayerDirectoryScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<DirectoryPlayer[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState(false);

  // Tracks the most recent request so a slow early response cannot overwrite a
  // fast later one — the classic search race, and very reachable here because
  // shorter queries match more rows and take longer.
  const requestId = useRef(0);
  const { user } = useSession();

  // "Players near you": the empty state before typing. The phone's position is
  // used only to sort (never stored); the Lakewood Ranch fallback is not the
  // viewer, so without permission the server uses their home court or city.
  const location = useCurrentLocation();
  const [nearby, setNearby] = useState<DirectoryPlayer[]>([]);
  const [nearbyLoading, setNearbyLoading] = useState(true);
  const [nearbyError, setNearbyError] = useState(false);
  const [nearbyMore, setNearbyMore] = useState(false);
  const coords = location.isFallback ? null : { lat: location.lat, lng: location.lng };
  const coordsKey = coords ? `${coords.lat.toFixed(3)},${coords.lng.toFixed(3)}` : 'none';

  const loadNearby = useCallback(async (offset: number) => {
    setNearbyLoading(true);
    setNearbyError(false);
    try {
      const rows = await nearbyDirectory(coords, offset);
      setNearby((prev) => (offset === 0 ? rows : [...prev, ...rows.filter((x) => !prev.some((p) => p.id === x.id))]));
      setNearbyMore(rows.length === NEARBY_PAGE);
    } catch {
      setNearbyError(true);
    } finally {
      setNearbyLoading(false);
    }
    // coordsKey stands in for coords (a new object every render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coordsKey]);

  useEffect(() => {
    if (location.loading) return;
    void loadNearby(0);
  }, [location.loading, loadNearby]);
  const [messagingId, setMessagingId] = useState<string | null>(null);

  async function handleMessage(playerId: string) {
    if (!user?.id || messagingId) return;
    setMessagingId(playerId);
    try {
      const convId = await getOrCreateConversation(user.id, playerId);
      router.push(`/conversation/${convId}` as never);
    } catch {
      Alert.alert('Could not open the conversation', 'Please try again.');
    } finally {
      setMessagingId(null);
    }
  }

  const runSearch = useCallback(async (term: string) => {
    const mine = ++requestId.current;
    const trimmed = term.trim();

    if (trimmed.length < MIN_DIRECTORY_QUERY) {
      setResults([]);
      setSearched(false);
      setSearching(false);
      setError(false);
      return;
    }

    setSearching(true);
    setError(false);
    try {
      const rows = await searchDirectory(trimmed);
      if (mine !== requestId.current) return;
      setResults(rows);
      setSearched(true);
    } catch {
      if (mine !== requestId.current) return;
      setError(true);
      setResults([]);
    } finally {
      if (mine === requestId.current) setSearching(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => { void runSearch(query); }, DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query, runSearch]);

  const tooShort = query.trim().length > 0 && query.trim().length < MIN_DIRECTORY_QUERY;

  return (
    <View style={s.root}>
      <StatusBar style={statusBarStyle} />

      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity style={s.backBtn} onPress={() => goBack()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={24} color={th.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={s.headerTitle}>Find Players</Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      <View style={s.searchWrap}>
        <View style={s.searchBar}>
          <Ionicons name="search-outline" size={18} color={th.textSecondary} />
          <TextInput
            style={s.searchInput}
            placeholder="Search by name or @handle"
            placeholderTextColor={th.textSecondary}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search players"
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close-circle" size={18} color={th.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
        {/* Says why nothing is happening yet, rather than looking broken. */}
        {tooShort && <Text style={s.hint}>Keep typing — {MIN_DIRECTORY_QUERY} characters minimum.</Text>}
      </View>

      <ScrollView
        contentContainerStyle={[s.list, { paddingBottom: insets.bottom + 32 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {searching && results.length === 0 ? (
          <View style={s.state}><ActivityIndicator color={th.accent} /></View>
        ) : error ? (
          <View style={s.state}>
            <Ionicons name="warning-outline" size={40} color={th.textSecondary} />
            <Text style={s.stateTitle}>Couldn&apos;t search</Text>
            <Text style={s.stateSub}>Check your connection and try again.</Text>
            <TouchableOpacity style={s.retryBtn} onPress={() => { void runSearch(query); }} activeOpacity={0.8}>
              <Text style={s.retryLabel}>RETRY</Text>
            </TouchableOpacity>
          </View>
        ) : results.length > 0 ? (
          results.map((p) => (
            <PlayerRow
              key={p.id}
              player={p}
              onMessage={() => { void handleMessage(p.id); }}
              messaging={messagingId === p.id}
            />
          ))
        ) : searched ? (
          <View style={s.state}>
            <Ionicons name="search-outline" size={40} color={th.textSecondary} />
            <Text style={s.stateTitle}>No players found</Text>
            {/* Naming the discoverability rule matters: without it "no results"
                reads as "this person is not on the app", which may be false. */}
            <Text style={s.stateSub}>
              Try a different spelling. Players who have turned off discovery in
              their privacy settings will not appear here.
            </Text>
          </View>
        ) : (
          <View>
            <Text style={s.sectionTitle}>PLAYERS NEAR YOU</Text>
            {nearby.map((p) => (
              <PlayerRow
                key={p.id}
                player={p}
                onMessage={() => { void handleMessage(p.id); }}
                messaging={messagingId === p.id}
              />
            ))}
            {nearbyLoading ? (
              <View style={[s.state, nearby.length ? { paddingTop: 16 } : null]}><ActivityIndicator color={th.accent} /></View>
            ) : nearbyError ? (
              <View style={s.state}>
                <Text style={s.stateSub}>Couldn&apos;t load nearby players.</Text>
                <TouchableOpacity style={s.retryBtn} onPress={() => { void loadNearby(nearby.length); }} activeOpacity={0.8}>
                  <Text style={s.retryLabel}>RETRY</Text>
                </TouchableOpacity>
              </View>
            ) : nearby.length === 0 ? (
              <View style={s.state}>
                <Ionicons name="people-outline" size={40} color={th.textSecondary} />
                <Text style={s.stateTitle}>No players nearby yet</Text>
                {/* Without location permission the list is anchored on the
                    viewer's home court or city; with neither there is no "near". */}
                <Text style={s.stateSub}>
                  {coords
                    ? 'Nobody within 25 miles has a home court or city set yet. Search by name or @handle above.'
                    : 'Set your home court so we can show players near you, or search by name or @handle above.'}
                </Text>
                {!coords && (
                  <TouchableOpacity style={s.retryBtn} onPress={() => router.push('/edit-profile' as never)} activeOpacity={0.8}>
                    <Text style={s.retryLabel}>SET HOME COURT</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : nearbyMore ? (
              <TouchableOpacity style={[s.retryBtn, s.moreBtn]} onPress={() => { void loadNearby(nearby.length); }} activeOpacity={0.8}>
                <Text style={s.retryLabel}>SHOW MORE</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background },

  header: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingBottom: 12, backgroundColor: th.surface,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800', textAlign: 'center' },

  searchWrap: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4, backgroundColor: th.surface },
  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: th.background, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.cta, paddingHorizontal: 12, height: 44,
  },
  searchInput: { flex: 1, color: th.textPrimary, fontSize: text.body.size, fontWeight: '500' },
  hint: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 8, marginLeft: 4 },

  list: { paddingHorizontal: 16, paddingTop: 12 },

  state: { alignItems: 'center', justifyContent: 'center', paddingTop: 72, paddingHorizontal: 32, gap: 10 },
  stateTitle: { color: th.textPrimary, fontSize: text.modalTitle.size, fontWeight: '800' },
  stateSub: { color: th.textSecondary, fontSize: text.body.size, fontWeight: '500', textAlign: 'center', lineHeight: 21 },
  retryBtn: {
    marginTop: 8, paddingHorizontal: 22, height: 40, borderRadius: 999,
    borderWidth: 1.5, borderColor: th.accent, alignItems: 'center', justifyContent: 'center',
  },
  retryLabel: { color: th.accent, fontSize: text.caption.size, fontWeight: '800', letterSpacing: 1 },
  sectionTitle: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '800', letterSpacing: 1, marginBottom: 10, marginLeft: 2 },
  moreBtn: { alignSelf: 'center', marginTop: 4, marginBottom: 8 },
});

const rStyles = (th: ThemeRoles) => StyleSheet.create({
  card: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: th.surface, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.border,
    padding: 12, marginBottom: 10,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700', flexShrink: 1 },
  connectedPill: {
    flexDirection: 'row', alignItems: 'center', gap: 2,
    backgroundColor: th.accentBg, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 2,
  },
  connectedText: { color: th.accent, fontSize: 9, fontWeight: '800', letterSpacing: 0.5 },
  handle: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '600', marginTop: 1 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  meta: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '600', flexShrink: 1 },
  dot: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: th.border },
  mutualRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  mutual: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  msgBtn: {
    width: 38, height: 38, borderRadius: 19,
    borderWidth: 1.5, borderColor: th.border, backgroundColor: th.background,
    alignItems: 'center', justifyContent: 'center',
  },
});
