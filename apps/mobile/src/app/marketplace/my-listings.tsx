// Seller listing management — Edit / Mark Pending / Mark Sold / Delete, plus
// where the free-tier active-listing count is visible to the seller.
import React, { useCallback, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, FlatList, Image, ActivityIndicator, Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useSession } from '@/hooks/useSession';
import {
  fetchListings, setListingStatus, deleteListing, fetchListingLimit, renewListing,
  type MarketplaceListingCard,
} from '@/lib/marketplace/listingService';
import { conditionLabel, formatPriceCents } from '@/lib/marketplace/constants';
import { ContextMenu, useContextMenu, type MenuItem } from '@/components/ContextMenu';

// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { useThemeRoles, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';


const STATUS_LABEL: Record<string, string> = { active: 'Active', pending: 'Pending', sold: 'Sold', expired: 'Expired', deleted: 'Deleted' };

export default function MyListingsScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  const insets = useSafeAreaInsets();
  const t = useThemeRoles();
  const { user } = useSession();
  const [listings, setListings] = useState<MarketplaceListingCard[]>([]);
  const [limit, setLimit] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const [rows, listingLimit] = await Promise.all([
        fetchListings({ sellerId: user.id }),
        fetchListingLimit(user.id),
      ]);
      setListings(rows.filter((l) => l.status !== 'deleted'));
      setLimit(listingLimit);
    } catch (err) {
      console.error('[MyListings] load failed:', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const activeCount = listings.filter((l) => l.status === 'active' || l.status === 'pending').length;

  async function handleRenew(id: string) {
    try {
      await renewListing(id);
      void load();
    } catch (err) {
      Alert.alert('Could not renew', err instanceof Error ? err.message : 'Please try again.');
    }
  }

  async function handleStatusChange(id: string, status: 'active' | 'pending' | 'sold') {
    try {
      await setListingStatus(id, status);
      void load();
    } catch (err) {
      Alert.alert('Could not update listing', err instanceof Error ? err.message : 'Please try again.');
    }
  }

  function handleDelete(id: string) {
    Alert.alert('Delete this listing?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          try { await deleteListing(id); void load(); }
          catch (err) { Alert.alert('Could not delete listing', err instanceof Error ? err.message : 'Please try again.'); }
        },
      },
    ]);
  }

  // Was a horizontal row of text buttons (Edit / Mark Pending / Mark Sold /
  // Delete) that overflowed and clipped off-screen on a normal-width phone
  // once a listing had all four available. One "•••" trigger per row into the
  // real iOS system action sheet instead — see ContextMenu.tsx for why this,
  // not a hand-drawn popover, and why not the long-press UIMenu style (needs a
  // native module, and therefore a new build, to add).
  const listingMenu = useContextMenu();
  const [listingMenuTop, setListingMenuTop] = useState(0);
  const [activeListing, setActiveListing] = useState<MarketplaceListingCard | null>(null);

  function menuItemsFor(item: MarketplaceListingCard): MenuItem[] {
    if (item.status === 'sold') return [{ icon: 'trash-outline', label: 'Delete', danger: true }];
    // An expired listing is not a dead one — renewing is the whole point of
    // expiring rather than deleting, so it leads.
    if (item.status === 'expired') {
      return [
        { icon: 'refresh-outline', label: 'Renew' },
        { icon: 'pencil-outline', label: 'Edit' },
        { icon: 'trash-outline', label: 'Delete', danger: true },
      ];
    }
    return [
      { icon: 'pencil-outline', label: 'Edit' },
      { icon: 'time-outline', label: item.status === 'pending' ? 'Mark Active' : 'Mark Pending' },
      { icon: 'checkmark-circle-outline', label: 'Mark Sold' },
      { icon: 'trash-outline', label: 'Delete', danger: true },
    ];
  }

  function openListingMenu(item: MarketplaceListingCard, top: number) {
    setActiveListing(item);
    setListingMenuTop(top);
    listingMenu.present(menuItemsFor(item), (label) => handleListingMenuItem(item, label));
  }

  function handleListingMenuItem(item: MarketplaceListingCard, label: string) {
    listingMenu.close(() => {
      switch (label) {
        case 'Edit':
          router.push(`/marketplace/edit/${item.id}` as never);
          break;
        case 'Mark Pending':
          handleStatusChange(item.id, 'pending');
          break;
        case 'Mark Active':
          handleStatusChange(item.id, 'active');
          break;
        case 'Mark Sold':
          handleStatusChange(item.id, 'sold');
          break;
        case 'Renew':
          handleRenew(item.id);
          break;
        case 'Delete':
          handleDelete(item.id);
          break;
      }
    });
  }

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()}><Ionicons name="arrow-back" size={22} color={th.textPrimary} /></TouchableOpacity>
        <Text style={s.headerTitle}>My Listings</Text>
        {/* Same "+ Sell" as the Marketplace header: before this, the only way to
            list another item from here was the empty state, gone after the
            first listing (owner, 2026-10-09). The create screen handles the
            listing limit itself. */}
        <TouchableOpacity
          style={[s.headerSellBtn, { backgroundColor: t.primary }]}
          activeOpacity={0.85}
          onPress={() => router.push('/marketplace/create' as never)}
          accessibilityLabel="Sell a paddle"
        >
          <Ionicons name="add" size={16} color={t.onPrimary} />
          <Text style={[s.headerSellText, { color: t.onPrimary }]}>Sell</Text>
        </TouchableOpacity>
      </View>

      {limit != null && (
        <Text style={s.limitLine}>{activeCount} of {limit} active listings used</Text>
      )}

      {loading ? (
        <View style={s.centerFill}><ActivityIndicator color={th.textPrimary} /></View>
      ) : listings.length === 0 ? (
        <View style={s.centerFill}>
          <Ionicons name="pricetag-outline" size={32} color={th.textMuted} />
          <Text style={s.emptyText}>You haven't listed anything yet.</Text>
          <TouchableOpacity style={s.sellBtn} onPress={() => router.push('/marketplace/create' as never)}>
            <Text style={s.sellBtnText}>Sell a Paddle</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={listings}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}
          renderItem={({ item }) => <ListingRow item={item} onOpenMenu={openListingMenu} />}
        />
      )}

      {/* ── Shared backdrop dismiss (Android popover only — iOS's system sheet
          handles its own dismissal) ── */}
      {listingMenu.visible && (
        <TouchableOpacity
          style={[StyleSheet.absoluteFill, { zIndex: 40 }]}
          activeOpacity={1}
          onPress={() => listingMenu.close()}
        />
      )}

      {listingMenu.visible && activeListing && (
        <ContextMenu
          items={menuItemsFor(activeListing)}
          top={listingMenuTop}
          right={16}
          opacity={listingMenu.opacity}
          scale={listingMenu.scale}
          onItemPress={(label) => handleListingMenuItem(activeListing, label)}
        />
      )}
    </View>
  );
}

// A listing only expires from active/pending, so nothing is said about sold or
// deleted ones. Days are floored, so "expires today" reads as 0 rather than
// rounding up to tomorrow.
function expiryHint(item: MarketplaceListingCard): string | null {
  if (item.status === 'expired') return 'Renew to relist';
  if (item.status !== 'active' && item.status !== 'pending') return null;
  if (!item.expires_at) return null;
  const days = Math.floor((new Date(item.expires_at).getTime() - Date.now()) / 86_400_000);
  // 7, matching the warning email. At a 30-day lifetime a 14-day threshold
  // would label a listing for half its life, which stops meaning anything.
  if (days > 7) return null;
  if (days < 0) return 'Expired';
  if (days === 0) return 'Expires today';
  return `Expires in ${days} day${days === 1 ? '' : 's'}`;
}

function ListingRow({
  item, onOpenMenu,
}: {
  item: MarketplaceListingCard; onOpenMenu: (item: MarketplaceListingCard, top: number) => void;
}) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  const STATUS_COLOR: Record<string, string> = { active: th.successText, pending: th.accent, sold: th.textMuted, expired: th.danger, deleted: th.danger };
  const triggerRef = useRef<View>(null);

  function handlePress() {
    // Only meaningful on Android, where the popover needs a Y coordinate — see
    // ContextMenu.tsx: iOS present() shows the system sheet and this is unused.
    triggerRef.current?.measure((_x, _y, _w, h, _pageX, pageY) => { onOpenMenu(item, pageY + h + 6); });
  }

  return (
    <View style={s.row}>
      {item.primaryPhotoUrl ? (
        <Image source={{ uri: item.primaryPhotoUrl }} style={s.thumb} />
      ) : (
        <View style={[s.thumb, s.thumbPlaceholder]}><Ionicons name="image-outline" size={20} color={th.textMuted} /></View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={s.title} numberOfLines={1}>{item.title}</Text>
        <Text style={s.meta}>{formatPriceCents(item.asking_price_cents)} · {conditionLabel(item.condition)}</Text>
        <Text style={[s.status, { color: STATUS_COLOR[item.status] }]}>{STATUS_LABEL[item.status]}</Text>
        {expiryHint(item) && <Text style={s.expiry}>{expiryHint(item)}</Text>}
      </View>
      <View ref={triggerRef} collapsable={false}>
        <TouchableOpacity style={s.moreBtn} onPress={handlePress} hitSlop={8}>
          <Ionicons name="ellipsis-horizontal" size={20} color={th.textPrimary} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.surface },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 12 },
  headerTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  limitLine: { color: th.textMuted, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center', marginBottom: 8 },
  centerFill: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  emptyText: { color: th.textMuted, fontSize: text.caption.size, fontWeight: '500' },
  headerSellBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8 },
  headerSellText: { fontSize: text.action.size, fontWeight: '800' },
  sellBtn: { marginTop: 8, backgroundColor: th.primary, borderRadius: shape.pill, paddingHorizontal: 20, paddingVertical: 10 },
  sellBtnText: { color: th.onPrimary, fontSize: text.action.size, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 14, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: th.border },
  thumb: { width: 68, height: 68, borderRadius: shape.panel },
  thumbPlaceholder: { alignItems: 'center', justifyContent: 'center', backgroundColor: th.surfaceElevated },
  title: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700', marginBottom: 2 },
  meta: { color: th.textMuted, fontSize: text.caption.size, fontWeight: '500', marginBottom: 2 },
  expiry: { fontSize: text.caption.size, color: th.textMuted, marginTop: 2 },
  status: { fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },
  moreBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
});
