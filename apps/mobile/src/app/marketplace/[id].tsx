// Listing Detail — the immersive, image-first screen the spec centers the
// whole product on. Full-bleed ProgressiveImageViewer behind a 3-snap
// DraggableSheet (collapsed → half → full) carrying progressively more detail.
import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, Alert, Modal, TextInput, Image, Dimensions,
  KeyboardAvoidingView, Platform, Pressable,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { ProgressiveImageViewer } from '@/components/media/ProgressiveImageViewer';
import { DraggableSheet, type SheetSnap, type SheetScrollProps } from '@/components/sheets/DraggableSheet';
import { useSession } from '@/hooks/useSession';
import {
  fetchListingDetail, reportListing, type MarketplaceListingWithPhotos, type ListingReportReason,
} from '@/lib/marketplace/listingService';
import { makeOffer, messageSellerAboutListing } from '@/lib/marketplace/offers';
import { blockUser, hasBlocked } from '@/lib/services/blocking';
import { fetchProfile, type UserProfile } from '@/lib/services/profile';
import { conditionLabel, formatPriceCents, listingAgeLabel, type MarketplaceBrand } from '@/lib/marketplace/constants';
import { renewListing, setListingStatus, deleteListing, fetchSellerInsight } from '@/lib/marketplace/listingService';
import { listingTip, type ListingTip } from '@shared/listingTip';
import { fixedColors, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
import { isListingSaved, saveListing, unsaveListing } from '@/lib/marketplace/savedListings';
import { BRAND_LOGOS } from '@/lib/marketplace/brandLogos';
import LocationCard from '@/components/LocationCard';
import { ContextMenu, useContextMenu, type MenuItem } from '@/components/ContextMenu';
import { haptics } from '@/lib/haptics';
import { shareEntity } from '@/lib/share';

// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { reportSilentFailure } from '@/lib/observability/reportError';


const { height: SCREEN_H } = Dimensions.get('window');

const REPORT_REASONS: { id: ListingReportReason; label: string; icon: string }[] = [
  { id: 'mislabeled', label: 'Mislabeled or inaccurate', icon: 'alert-circle-outline' },
  { id: 'counterfeit', label: 'Counterfeit / fake product', icon: 'shield-outline' },
  { id: 'price_gouging', label: 'Price gouging', icon: 'trending-up-outline' },
  { id: 'spam_or_inappropriate', label: 'Spam or inappropriate', icon: 'hand-left-outline' },
  { id: 'other', label: 'Other', icon: 'ellipsis-horizontal-outline' },
];

function memberSinceLabel(createdAt: string | null): string {
  if (!createdAt) return '';
  return new Date(createdAt).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export default function ListingDetailScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, scheme } = useTheme();
  const { id, action } = useLocalSearchParams<{ id: string; action?: string }>();
  const insets = useSafeAreaInsets();
  const { user } = useSession();

  const [listing, setListing] = useState<MarketplaceListingWithPhotos | null>(null);
  const [seller, setSeller] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [photoIndex, setPhotoIndex] = useState(0);
  // Persisted per viewer in marketplace_saved_listings. This was useState only
  // until 2026-09-09 -- the heart filled in and forgot on the next navigation.
  const [favorited, setFavorited] = useState(false);
  const [favoritePending, setFavoritePending] = useState(false);
  const [snap, setSnap] = useState<SheetSnap>('collapsed');
  // Collapsed content's height varies (owner vs buyer CTAs, location present or
  // not), so it's measured from the actual rendered content on layout rather
  // than guessed — the guess here is only a first-paint fallback before that
  // measurement lands.
  const [collapsedContentHeight, setCollapsedContentHeight] = useState(150);
  // + the sheet's 32pt handle row.
  const collapsedHeight = collapsedContentHeight + 32 + insets.bottom;
  // Two menus, both through the shared ContextMenu: on iOS each presents the
  // real system action sheet, on Android an anchored popover. Replaces the two
  // hand-drawn modals this screen used to carry, and matches my-listings, which
  // already offers the same actions on the same listings.
  const listingMenu = useContextMenu();
  const reportMenu = useContextMenu();
  const [offerOpen, setOfferOpen] = useState(false);
  // Whether the VIEWER has blocked this seller. Without this, Make Offer stays
  // enabled through the whole flow and fails only on the final tap, with a
  // message ("This conversation is unavailable.") kept deliberately vague so it
  // can't out a block. That vagueness is right for someone who has been
  // blocked; it's just confusing for the person who did the blocking, and only
  // that direction is knowable here — see hasBlocked().
  const [blockedSeller, setBlockedSeller] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const detail = await fetchListingDetail(id);
      setListing(detail);
      if (detail) {
        const sellerProfile = await fetchProfile(detail.seller_id);
        setSeller(sellerProfile);
      }
    } catch (err) {
      console.error('[ListingDetail] load failed:', err);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  // Seed the heart from the server. Separate from load() because it depends on
  // the viewer, not the listing -- and a failure here must not blank the screen,
  // so an unreadable save state just reads as "not saved".
  useEffect(() => {
    const viewer = user?.id;
    if (!viewer || !id) return;
    let active = true;
    isListingSaved(viewer, id)
      .then((saved) => { if (active) setFavorited(saved); })
      .catch(reportSilentFailure('listing:saved-state'));
    return () => { active = false; };
  }, [user?.id, id]);

  // Keyed on the seller rather than the listing, so it re-runs once the listing
  // loads and the seller id is actually known.
  useEffect(() => {
    const viewer = user?.id;
    const sellerId = listing?.seller_id;
    if (!viewer || !sellerId || viewer === sellerId) { setBlockedSeller(false); return; }
    let active = true;
    hasBlocked(viewer, sellerId)
      .then((blocked) => { if (active) setBlockedSeller(blocked); })
      .catch(reportSilentFailure('listing:blocked-state'));
    return () => { active = false; };
  }, [user?.id, listing?.seller_id]);

  // Seller tip (2026-10-04): in a listing's last week, one tailored line for
  // its seller — from listing_seller_insight — with a button that acts on it.
  const [tip, setTip] = useState<(ListingTip & { suggestedCents: number }) | null>(null);
  useEffect(() => {
    if (!listing || !user || user.id !== listing.seller_id) { setTip(null); return; }
    const live = listing.status === 'active' || listing.status === 'pending';
    const lastWeek = !!listing.expires_at && new Date(listing.expires_at).getTime() - Date.now() < 7 * 86400000;
    if (!live || !lastWeek) { setTip(null); return; }
    let active = true;
    fetchSellerInsight(listing.id)
      .then((i) => { if (active && i) setTip({ ...listingTip(i, listing.brand, listing.model), suggestedCents: i.suggested_cents }); })
      .catch(() => { if (active) setTip(null); });
    return () => { active = false; };
  }, [listing, user]);

  // "Lower the price": the edit screen with the suggested price filled in.
  // Saving a lower price fires the existing price-drop push to every saver.
  const openPriceEdit = useCallback(async (listingIdToEdit: string) => {
    let suggested: number | null = null;
    try { suggested = (await fetchSellerInsight(listingIdToEdit))?.suggested_cents ?? null; } catch { /* edit without a suggestion */ }
    router.push({ pathname: `/marketplace/edit/${listingIdToEdit}`, params: suggested ? { suggestedPrice: String(suggested) } : {} } as never);
  }, []);

  const runTipAction = useCallback((action: ListingTip['action'], listingIdToUse: string) => {
    if (action === 'messages') router.push('/(tabs)/chat' as never);
    else if (action === 'edit') router.push(`/marketplace/edit/${listingIdToUse}` as never);
    else void openPriceEdit(listingIdToUse);
  }, [openPriceEdit]);

  // Arriving from the listing-expiring email (2026-10-04): ?action=renew|sold.
  // Asks the OWNER to confirm, then uses the same renew / mark-sold calls as
  // the menu. Never acts on the link alone — mail apps and link scanners open
  // links unprompted — and never for anyone but the seller.
  const actionHandled = useRef(false);
  useEffect(() => {
    if (actionHandled.current || !listing || !user) return;
    if (!action || !['renew', 'sold', 'price', 'edit', 'messages'].includes(action)) return;
    actionHandled.current = true;
    router.setParams({ action: undefined });
    if (user.id !== listing.seller_id) return;
    // The tip's actions only open a screen; nothing changes until the seller saves.
    if (action === 'price' || action === 'edit' || action === 'messages') {
      runTipAction(action, listing.id);
      return;
    }

    const title = listing.title;
    if (listing.status === 'sold' || listing.status === 'deleted') {
      Alert.alert('Already closed', `"${title}" is no longer listed.`);
      return;
    }
    if (action === 'sold') {
      Alert.alert('Mark as sold?', `"${title}" will stop showing in the Marketplace.`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Mark Sold', onPress: async () => {
            try { await setListingStatus(listing.id, 'sold'); await load(); }
            catch (err) { Alert.alert('Could not update listing', err instanceof Error ? err.message : 'Please try again.'); }
          },
        },
      ]);
    } else {
      Alert.alert('Renew for 30 days?', `"${title}" stays live in the Marketplace for another 30 days.`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Renew', onPress: async () => {
            try { await renewListing(listing.id); await load(); }
            catch (err) { Alert.alert('Could not renew', err instanceof Error ? err.message : 'Please try again.'); }
          },
        },
      ]);
    }
  }, [action, listing, user, load, runTipAction]);

  if (loading) {
    return <View style={s.centerFill}><ActivityIndicator color="#FFFFFF" /></View>;
  }
  if (!listing) {
    return (
      <View style={[s.centerFill, { backgroundColor: th.surface }]}>
        <Text style={{ color: th.textMuted }}>This listing is no longer available.</Text>
        <TouchableOpacity onPress={() => router.back()} style={{ marginTop: 12 }}>
          <Text style={{ color: th.textPrimary, fontWeight: '700' }}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const photos = listing.photos.map((p) => p.url);
  const isOwner = user?.id === listing.seller_id;

  // listing is non-null past the guard above, but TS narrowing does not survive
  // into a closure, so capture the id rather than re-asserting.
  const listingId = listing.id;
  const viewerId = user?.id ?? null;

  async function toggleFavorite() {
    if (!viewerId) return;
    // Optimistic: the heart is a one-bit toggle and a round trip makes it feel
    // broken. Reverted on failure rather than left lying.
    const next = !favorited;
    setFavorited(next);
    setFavoritePending(true);
    try {
      if (next) await saveListing(viewerId, listingId);
      else await unsaveListing(viewerId, listingId);
    } catch {
      setFavorited(!next);
    } finally {
      setFavoritePending(false);
    }
  }
  async function handleRenew() {
    try {
      await renewListing(listingId);
      await load();
    } catch (err) {
      Alert.alert('Could not renew', err instanceof Error ? err.message : 'Please try again.');
    }
  }

  const handleMessageSeller = async () => {
    if (!user) return;
    try {
      const conversationId = await messageSellerAboutListing({
        buyerId: user.id, sellerId: listing.seller_id,
        listingTitle: listing.title, askingPriceCents: listing.asking_price_cents,
      });
      router.push(`/conversation/${conversationId}` as never);
    } catch (err) {
      Alert.alert('Something went wrong', err instanceof Error ? err.message : 'Please try again.');
    }
  };

  const handleReport = async (reason: ListingReportReason) => {
    if (!user) return;
    try {
      await reportListing({ reporterId: user.id, sellerId: listing.seller_id, listingId: listing.id, reason });
      haptics.success();
      Alert.alert('Report submitted', 'Our team will review this listing within 24 hours.');
    } catch (err) {
      haptics.error();
      Alert.alert('Could not submit report', err instanceof Error ? err.message : 'Please try again.');
    }
  };

  // Mirrors menuItemsFor() in my-listings, deliberately: the same listing must
  // not offer a different set of actions depending on which screen you opened
  // it from. Report is absent for the owner — reporting your own listing is
  // not an action, and it was the only thing the old owner menu offered
  // besides Share.
  const presentReportMenu = () => {
    reportMenu.present(
      REPORT_REASONS.map((r) => ({ icon: r.icon, label: r.label })),
      (reasonLabel) => {
        const reason = REPORT_REASONS.find((r) => r.label === reasonLabel);
        if (reason) reportMenu.close(() => { void handleReport(reason.id); });
      },
    );
  };

  const menuItems = (): MenuItem[] => {
    const share: MenuItem = { icon: 'share-outline', label: 'Share Listing' };
    if (!isOwner) {
      return [
        share,
        { icon: 'flag-outline', label: 'Report Listing' },
        { icon: 'hand-left-outline', label: 'Block User', danger: true },
      ];
    }
    if (listing.status === 'sold') {
      return [share, { icon: 'trash-outline', label: 'Delete', danger: true }];
    }
    // An expired listing is not a dead one — renewing is the whole point of
    // expiring rather than deleting, so it leads.
    if (listing.status === 'expired') {
      return [
        { icon: 'refresh-outline', label: 'Renew' },
        { icon: 'pencil-outline', label: 'Edit' },
        share,
        { icon: 'trash-outline', label: 'Delete', danger: true },
      ];
    }
    return [
      { icon: 'pencil-outline', label: 'Edit' },
      { icon: 'time-outline', label: listing.status === 'pending' ? 'Mark Active' : 'Mark Pending' },
      { icon: 'checkmark-circle-outline', label: 'Mark Sold' },
      share,
      { icon: 'trash-outline', label: 'Delete', danger: true },
    ];
  };

  async function handleStatusChange(status: 'active' | 'pending' | 'sold') {
    try {
      await setListingStatus(listingId, status);
      // Reload rather than patch local state: this screen renders status in
      // three places across the sheet tiers.
      await load();
    } catch (err) {
      Alert.alert('Could not update listing', err instanceof Error ? err.message : 'Please try again.');
    }
  }

  function handleDelete() {
    Alert.alert('Delete this listing?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          try {
            await deleteListing(listingId);
            // Unlike my-listings, which just reloads its list, this screen is
            // displaying the row that no longer exists.
            router.back();
          } catch (err) {
            Alert.alert('Could not delete listing', err instanceof Error ? err.message : 'Please try again.');
          }
        },
      },
    ]);
  }

  function handleMenuItem(label: string) {
    // close() runs the popover's exit animation and then the callback. On iOS
    // the popover is unused but the same delay lets the system sheet finish
    // dismissing before a second one is presented.
    listingMenu.close(() => {
      switch (label) {
        case 'Share Listing': void handleShare(); break;
        case 'Report Listing': presentReportMenu(); break;
        case 'Block User': handleBlock(); break;
        case 'Edit': router.push(`/marketplace/edit/${listingId}` as never); break;
        case 'Renew': void handleRenew(); break;
        case 'Mark Active': void handleStatusChange('active'); break;
        case 'Mark Pending': void handleStatusChange('pending'); break;
        case 'Mark Sold': void handleStatusChange('sold'); break;
        case 'Delete': handleDelete(); break;
      }
    });
  }

  const handleShare = async () => {
    try {
      await shareEntity({ type: 'marketplace', id: listing.id, title: listing.title, priceCents: listing.asking_price_cents });
    } catch {
      // user cancelled or share unavailable — nothing to do
    }
  };

  const handleBlock = () => {
    if (!user) return;
    Alert.alert('Block this seller?', 'You will no longer be able to message each other.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Block', style: 'destructive', onPress: async () => {
          try {
            await blockUser(user.id, listing.seller_id);
            // Reflect it immediately — the CTAs below would otherwise stay live
            // until the screen remounts.
            setBlockedSeller(true);
          } catch (err) {
            Alert.alert('Could not block user', err instanceof Error ? err.message : 'Please try again.');
          }
        },
      },
    ]);
  };

  return (
    <View style={s.root}>
      <ProgressiveImageViewer photos={photos.length ? photos : ['']} index={photoIndex} onIndexChange={setPhotoIndex} topInset={insets.top}>
        <View style={[s.topControls, { top: insets.top + 12 }]}>
          <TouchableOpacity style={s.topBtn} onPress={() => router.back()}>
            <Ionicons name="close" size={20} color={fixedColors.onMedia} />
          </TouchableOpacity>
          <View style={s.topRight}>
            <TouchableOpacity
              style={s.topBtn}
              onPress={toggleFavorite}
              disabled={favoritePending}
              accessibilityRole="button"
              accessibilityLabel={favorited ? 'Remove from saved' : 'Save listing'}
            >
              <Ionicons name={favorited ? 'heart' : 'heart-outline'} size={18} color={favorited ? th.accent : fixedColors.onMedia} />
            </TouchableOpacity>
            <TouchableOpacity
              style={s.topBtn}
              onPress={() => listingMenu.present(menuItems(), handleMenuItem)}
              accessibilityRole="button"
              accessibilityLabel="More options"
            >
              <Ionicons name="ellipsis-horizontal" size={18} color={fixedColors.onMedia} />
            </TouchableOpacity>
          </View>
        </View>
      </ProgressiveImageViewer>

      <DraggableSheet
        snap={snap}
        onSnapChange={setSnap}
        collapsedHeight={collapsedHeight}
        // Collapsed plus the description's three lines and the seller row, so
        // the step up is visibly bigger. Was a fixed 420, which on a listing
        // with a tall collapsed card was barely taller than collapsed.
        halfHeight={Math.min(SCREEN_H * 0.6, collapsedHeight + 140)}
        bottomInset={insets.bottom}
        // Frosted over the photo: white in light, charcoal in dark so the text reads.
        collapsedBackgroundColor={scheme === 'dark' ? 'rgba(30,27,22,0.82)' : 'rgba(255,255,255,0.5)'}
        renderCollapsed={() => (
          <CollapsedContent listing={listing} isOwner={isOwner} onRenew={handleRenew}
            tip={tip ? { text: tip.text, cta: tip.cta, onPress: () => runTipAction(tip.action, listing.id) } : null}
            blockedSeller={blockedSeller}
            onExpand={() => setSnap('half')}
            onMakeOffer={() => setOfferOpen(true)}
            onMessageSeller={handleMessageSeller}
            onMeasure={setCollapsedContentHeight}
          />
        )}
        renderHalf={() => (
          <HalfContent listing={listing} seller={seller} isOwner={isOwner} onRenew={handleRenew}
            blockedSeller={blockedSeller}
            onExpand={() => setSnap('full')}
            onMakeOffer={() => setOfferOpen(true)}
            onMessageSeller={handleMessageSeller}
          />
        )}
        renderFull={(scrollProps) => (
          <FullContent listing={listing} seller={seller} scrollProps={scrollProps}
            onReport={presentReportMenu}
          />
        )}
      />

      {/* Android only. On iOS present() shows the system sheet and these
          render nothing — see ContextMenu.tsx. */}
      {listingMenu.visible && (
        <ContextMenu
          items={menuItems()}
          top={insets.top + 54}
          right={16}
          opacity={listingMenu.opacity}
          scale={listingMenu.scale}
          onItemPress={handleMenuItem}
        />
      )}
      {reportMenu.visible && (
        <ContextMenu
          items={REPORT_REASONS.map((r) => ({ icon: r.icon, label: r.label }))}
          top={insets.top + 54}
          right={16}
          opacity={reportMenu.opacity}
          scale={reportMenu.scale}
          onItemPress={(label) => {
            const reason = REPORT_REASONS.find((r) => r.label === label);
            if (reason) reportMenu.close(() => { void handleReport(reason.id); });
          }}
        />
      )}

      {/* Make Offer */}
      <MakeOfferModal
        visible={offerOpen}
        onClose={() => setOfferOpen(false)}
        listing={listing}
        onSubmit={async (offerCents) => {
          if (!user) return;
          try {
            const conversationId = await makeOffer({
              buyerId: user.id, sellerId: listing.seller_id,
              listingTitle: listing.title, offerCents,
            });
            setOfferOpen(false);
            router.push(`/conversation/${conversationId}` as never);
          } catch (err) {
            Alert.alert('Could not send offer', err instanceof Error ? err.message : 'Please try again.');
          }
        }}
      />
    </View>
  );
}

// ── Sheet tiers ──────────────────────────────────────────────────────────────

function CollapsedContent({ listing, isOwner, blockedSeller, onExpand, onMakeOffer, onMessageSeller, onRenew, onMeasure, tip }: {
  listing: MarketplaceListingWithPhotos; isOwner: boolean; blockedSeller: boolean; onRenew: () => void;
  /** The seller tip, owner only, in the listing's last week. */
  tip?: { text: string; cta: string; onPress: () => void } | null;
  onExpand: () => void; onMakeOffer: () => void; onMessageSeller: () => void;
  onMeasure?: (height: number) => void;
}) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={onExpand}
      onLayout={onMeasure ? (e) => onMeasure(e.nativeEvent.layout.height) : undefined}
    >
      <View style={s.brandRow}>
        <View style={{ flex: 1 }}>
          <Text style={s.brandLine} numberOfLines={1}>{listing.brand}</Text>
          <Text style={s.modelLine} numberOfLines={1}>{listing.model}</Text>
        </View>
        {BRAND_LOGOS[listing.brand as MarketplaceBrand] && (
          <Image
            source={BRAND_LOGOS[listing.brand as MarketplaceBrand]}
            style={s.brandLogo}
            resizeMode="contain"
          />
        )}
      </View>
      <View style={s.priceRow}>
        <Text style={s.price}>{formatPriceCents(listing.asking_price_cents)}</Text>
        <View style={s.conditionBadge}><Text style={s.conditionText}>{conditionLabel(listing.condition)}</Text></View>
      </View>
      {listing.pickupFacility ? (
        <Text style={s.locationText}>
          Pickup at {listing.pickupFacility.name}
          {listing.location_city ? ` · ${listing.location_city}, ${listing.location_state ?? ''}`.trimEnd() : ''}
        </Text>
      ) : (listing.location_city || listing.location_state) ? (
        <Text style={s.locationText}>{[listing.location_city, listing.location_state].filter(Boolean).join(', ')}</Text>
      ) : null}
      {!isOwner && blockedSeller && (
        // Both CTAs open a conversation with the seller, and the server will
        // refuse every message while the block stands. Saying so up front beats
        // a dead button that only fails after the offer is typed -- and naming
        // it plainly leaks nothing, since this state is only ever reachable by
        // the person who did the blocking.
        <View style={s.blockedNotice}>
          <Ionicons name="hand-left-outline" size={16} color={th.textMuted} />
          <Text style={s.blockedNoticeText}>
            You blocked this seller, so you can&rsquo;t contact them about this listing.{' '}
            <Text style={s.blockedNoticeLink} onPress={() => router.push('/blocked-accounts' as never)}>
              Manage blocked accounts
            </Text>
          </Text>
        </View>
      )}
      {!isOwner && !blockedSeller && (
        <View style={s.ctaRow}>
          <TouchableOpacity style={s.offerBtn} onPress={onMakeOffer}>
            <Text style={s.offerBtnText}>Make Offer</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.msgBtn} onPress={onMessageSeller}>
            <Ionicons name="chatbubble-outline" size={16} color={th.textPrimary} />
            <Text style={s.msgBtnText}>Message Seller</Text>
          </TouchableOpacity>
        </View>
      )}
      {isOwner && (
        <>
          {/* Owner-only. Without this an expired or sold listing looks entirely
              normal to the person who owns it -- no sign that buyers cannot
              see it, and no way back. Buyers never reach this screen for a
              non-active listing: RLS returns nothing and the screen shows
              "no longer available". */}
          {listing.status !== 'active' && (
            <View style={s.ownerBanner}>
              <Ionicons
                name={listing.status === 'expired' ? 'time-outline'
                  : listing.status === 'sold' ? 'checkmark-circle-outline' : 'pause-circle-outline'}
                size={16}
                color={th.textPrimary}
              />
              <Text style={s.ownerBannerText}>
                {listing.status === 'expired'
                  ? 'Expired — buyers can no longer see this. Renew to relist it.'
                  : listing.status === 'sold'
                    ? 'Marked sold. Only you can see this.'
                    : 'Paused — hidden from the Marketplace.'}
              </Text>
            </View>
          )}
          {!!tip && (
            <View style={s.tipCard}>
              <Text style={s.tipText}>{tip.text}</Text>
              <TouchableOpacity onPress={tip.onPress} accessibilityRole="button" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Text style={s.tipCta}>{tip.cta} →</Text>
              </TouchableOpacity>
            </View>
          )}
          <View style={s.ctaRow}>
            {listing.status === 'expired' && (
              <TouchableOpacity style={s.offerBtn} onPress={onRenew}>
                <Text style={s.offerBtnText}>Renew</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={listing.status === 'expired' ? s.msgBtn : s.offerBtn}
              onPress={() => router.push(`/marketplace/edit/${listing.id}` as never)}
            >
              <Text style={listing.status === 'expired' ? s.msgBtnText : s.offerBtnText}>Edit Listing</Text>
            </TouchableOpacity>
          </View>
        </>
      )}
    </TouchableOpacity>
  );
}

function HalfContent(props: {
  listing: MarketplaceListingWithPhotos; seller: UserProfile | null; isOwner: boolean; blockedSeller: boolean;
  onExpand: () => void; onMakeOffer: () => void; onMessageSeller: () => void;
  onRenew: () => void;
}) {
  const s = useThemedStyles(sStyles);
  const { listing, seller } = props;
  // Not scrollable: the sheet owns vertical drags at this height, and the
  // content (three description lines, the seller) is sized to fit it.
  return (
    <ScrollView showsVerticalScrollIndicator={false} scrollEnabled={false}>
      <CollapsedContent {...props} />
      {listing.description && (
        <Text style={s.description} numberOfLines={3}>{listing.description}</Text>
      )}
      {seller && (
        <View style={s.sellerRow}>
          <Text style={s.sellerName}>{seller.full_name}</Text>
          <Text style={s.meta}>Member since {memberSinceLabel(seller.created_at)}</Text>
        </View>
      )}
    </ScrollView>
  );
}

function FullContent({ listing, seller, onReport, scrollProps }: {
  listing: MarketplaceListingWithPhotos; seller: UserProfile | null; onReport: () => void;
  scrollProps: SheetScrollProps;
}) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <ScrollView {...scrollProps} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={s.title}>{listing.title}</Text>
      <View style={s.priceRow}>
        <Text style={s.price}>{formatPriceCents(listing.asking_price_cents)}</Text>
        <View style={s.conditionBadge}><Text style={s.conditionText}>{conditionLabel(listing.condition)}</Text></View>
      </View>

      <Text style={s.sectionLabel}>DESCRIPTION</Text>
      <Text style={s.description}>{listing.description || 'No description provided.'}</Text>

      <Text style={s.sectionLabel}>SELLER</Text>
      <Text style={s.sellerName}>{seller?.full_name ?? 'Pickleball App user'}</Text>
      <Text style={s.meta}>Member since {memberSinceLabel(seller?.created_at ?? null)}</Text>

      {listing.pickupFacility && (
        <>
          <Text style={s.sectionLabel}>PICKUP</Text>
          <Text style={s.pickupHint}>
            A public court the seller chose for the handoff — not their address. Agree the exact
            spot and time in chat.
          </Text>
          <LocationCard
            name={listing.pickupFacility.name}
            addressLines={[
              listing.pickupFacility.address,
              [listing.pickupFacility.city, listing.pickupFacility.state].filter(Boolean).join(', '),
            ]}
            latitude={listing.pickupFacility.latitude}
            longitude={listing.pickupFacility.longitude}
            directionsQuery={`${listing.pickupFacility.latitude},${listing.pickupFacility.longitude}`}
            onViewFacility={() => router.push(`/facility/${listing.pickupFacility!.id}` as never)}
          />
        </>
      )}

      <Text style={s.sectionLabel}>LISTING DETAILS</Text>
      <DetailRow label="Condition" value={conditionLabel(listing.condition)} />
      <DetailRow label="Listed" value={listingAgeLabel(listing.created_at)} />
      {(listing.location_city || listing.location_state) && (
        <DetailRow label="Location" value={[listing.location_city, listing.location_state].filter(Boolean).join(', ')} />
      )}
      <DetailRow
        label="Handoff"
        value={
          listing.fulfillment === 'shipping' ? 'Ships to buyer'
          : listing.fulfillment === 'both' ? 'Local pickup or shipping'
          : 'Local pickup'
        }
      />

      <TouchableOpacity style={s.reportLink} onPress={onReport}>
        <Ionicons name="flag-outline" size={14} color={th.textMuted} />
        <Text style={s.reportLinkText}>Report Listing</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  const s = useThemedStyles(sStyles);
  return (
    <View style={s.detailRow}>
      <Text style={s.detailLabel}>{label}</Text>
      <Text style={s.detailValue}>{value}</Text>
    </View>
  );
}

function MakeOfferModal({ visible, onClose, listing, onSubmit }: {
  visible: boolean; onClose: () => void; listing: MarketplaceListingWithPhotos;
  onSubmit: (offerCents: number) => void;
}) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  const [amount, setAmount] = useState(String(Math.round(listing.asking_price_cents / 100)));
  const insets = useSafeAreaInsets();

  // min_offer_cents was collected at listing creation, stored, and constrained
  // (<= asking price) but never read by anything -- any offer above $0 was
  // accepted. A field the seller fills in that does nothing is worse than one
  // that is missing, so it is now the actual floor.
  const cents = Math.round(parseFloat(amount || '0') * 100);
  const minCents = listing.min_offer_cents;
  const tooLow = cents > 0 && cents < minCents;
  const canSend = cents > 0 && !tooLow;

  // The sheet is bottom-anchored, which is exactly where the keypad opens, so
  // without this the amount field, the too-low warning and Send Offer are all
  // behind the keyboard. Worse than a normal overlap: decimal-pad has no Done
  // key on iOS and the scrim used to be a plain View, so there was no way to
  // dismiss either the keyboard or the sheet — the only escape was backgrounding
  // the app. Same structure as community/[id].tsx's "Join as Guest" sheet:
  // backdrop Pressable closes, inner Pressable swallows taps so touching the
  // sheet doesn't dismiss it, KeyboardAvoidingView lifts it clear.
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.modalScrim} onPress={onClose}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{ width: '100%' }}
        >
          {/* insets.bottom matters only when the keyboard is down (the sheet
              then sits on the home indicator); while it's up the keypad already
              covers that area, so keep the extra padding small or it reads as
              dead space under the CTA. */}
          <Pressable style={[s.offerSheet, { paddingBottom: insets.bottom + 12 }]} onPress={() => {}}>
          <View style={s.reportHeader}>
            <Text style={s.reportTitle}>Make Offer</Text>
            <TouchableOpacity onPress={onClose}><Ionicons name="close" size={22} color={th.textPrimary} /></TouchableOpacity>
          </View>
          <Text style={s.meta}>Asking price: {formatPriceCents(listing.asking_price_cents)}</Text>
          <Text style={s.meta}>Seller accepts offers from {formatPriceCents(minCents)}</Text>
          <View style={s.amountRow}>
            <Text style={s.amountPrefix}>$</Text>
            <TextInputAmount value={amount} onChangeText={setAmount} />
          </View>
          {tooLow && (
            <Text style={s.offerError}>
              This seller does not accept offers below {formatPriceCents(minCents)}.
            </Text>
          )}
          {/* offerBtn's flex:1 is for ctaRow, where it shares a ROW with the
              Message button. Here the parent is a column, so flex:1 would mean
              flexBasis:0 on the vertical axis -- the button contributes no
              height and clips its own label away, rendering as an empty navy
              bar. Reset it and stretch to the sheet's width instead. */}
          <TouchableOpacity
            style={[s.offerBtn, s.offerBtnBlock, !canSend && s.offerBtnDisabled]}
            disabled={!canSend}
            onPress={() => { if (canSend) onSubmit(cents); }}
          >
            <Text style={s.offerBtnText}>Send Offer</Text>
          </TouchableOpacity>
          </Pressable>
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>
  );
}

function TextInputAmount({ value, onChangeText }: { value: string; onChangeText: (v: string) => void }) {
  const s = useThemedStyles(sStyles);
  return (
    <TextInput
      style={s.amountInput}
      value={value}
      onChangeText={(v) => onChangeText(v.replace(/[^0-9.]/g, ''))}
      keyboardType="decimal-pad"
      placeholder="0"
    />
  );
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: '#111' },
  centerFill: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#111' },

  topControls: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between', zIndex: 10 },
  topRight: { flexDirection: 'row', gap: 8 },
  topBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.38)', alignItems: 'center', justifyContent: 'center' },

  title: { color: th.textPrimary, fontSize: text.cardTitle.size, fontWeight: '800', marginBottom: 6 },
  brandRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  brandLine: { color: th.textPrimary, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing, marginBottom: 2, textTransform: 'uppercase' },
  modelLine: { color: th.textPrimary, fontSize: text.cardTitle.size, fontWeight: '800', marginBottom: 6 },
  brandLogo: { width: 80, height: 80 / (320 / 84), marginTop: 2 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  price: { color: th.successText, fontSize: text.cardTitle.size, fontWeight: '800' },
  conditionBadge: { backgroundColor: th.infoBg, borderRadius: shape.pill, paddingHorizontal: 10, paddingVertical: 3 },
  conditionText: { color: th.textPrimary, fontSize: text.chipValue.size, fontWeight: '800' },
  meta: { color: th.textMuted, fontSize: text.caption.size, fontWeight: '500', marginBottom: 4 },
  offerError: { color: th.danger, fontSize: text.caption.size, fontWeight: '600', marginBottom: 8 },
  offerBtnDisabled: { opacity: 0.4 },
  ownerBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: th.accentBg,
    borderRadius: shape.card, paddingHorizontal: 12, paddingVertical: 10,
    marginBottom: 10,
  },
  ownerBannerText: { flex: 1, color: th.textPrimary, fontSize: text.caption.size, fontWeight: '600' },
  // Seller tip (2026-10-04): goldLight card, goldDeep action (readable on white).
  tipCard: { backgroundColor: th.accentSurface, borderRadius: shape.card, padding: 14, gap: 8, marginBottom: 10 },
  tipText: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '600', lineHeight: 18 },
  tipCta: { color: th.accentDeep, fontSize: text.caption.size, fontWeight: '800' },
  locationText: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '500', marginBottom: 4 },
  pickupHint: { color: th.textMuted, fontSize: text.caption.size, lineHeight: 17, marginBottom: 10 },
  description: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', lineHeight: 20, marginTop: 12 },
  sectionLabel: { color: th.textMuted, fontSize: text.sectionLabel.size, fontWeight: '800', letterSpacing: text.sectionLabel.letterSpacing, marginTop: 20, marginBottom: 8 },
  sellerRow: { marginTop: 14 },
  sellerName: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700' },

  ctaRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  blockedNotice: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 14,
    backgroundColor: th.surfaceElevated, borderRadius: shape.cta, padding: 12,
  },
  blockedNoticeText: { flex: 1, color: th.textMuted, fontSize: text.caption.size, fontWeight: '500', lineHeight: 18 },
  blockedNoticeLink: { color: th.textPrimary, fontWeight: '800' },
  offerBtn: { flex: 1, backgroundColor: th.primary, borderRadius: shape.cta, paddingVertical: 14, alignItems: 'center' },
  // Undoes offerBtn's row-oriented flex:1 when the button is a column child
  // (the Make Offer sheet) — see the comment at its usage.
  offerBtnBlock: { flex: 0, alignSelf: 'stretch' },
  offerBtnText: { color: th.onPrimary, fontSize: text.actionLarge.size, fontWeight: '800' },
  msgBtn: { flex: 1, flexDirection: 'row', gap: 6, borderWidth: 1.5, borderColor: th.accent, borderRadius: shape.cta, paddingVertical: 14, alignItems: 'center', justifyContent: 'center' },
  msgBtnText: { color: th.textPrimary, fontSize: text.actionLarge.size, fontWeight: '800' },

  detailRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: th.border },
  detailLabel: { color: th.textMuted, fontSize: text.caption.size, fontWeight: '500' },
  detailValue: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '500' },
  reportLink: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 24, alignSelf: 'center' },
  reportLinkText: { color: th.textMuted, fontSize: text.link.size, fontWeight: '700' },

  modalScrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },

  reportHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  reportTitle: { color: th.textPrimary, fontSize: text.modalTitle.size, fontWeight: '900' },

  offerSheet: { backgroundColor: th.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 32 },
  amountRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: th.border, borderRadius: shape.cta, paddingHorizontal: 16, marginVertical: 16 },
  amountPrefix: { color: th.textPrimary, fontSize: text.cardTitle.size, fontWeight: '800', marginRight: 4 },
  amountInput: { flex: 1, fontSize: text.cardTitle.size, fontWeight: '800', color: th.textPrimary, paddingVertical: 12 },
});
