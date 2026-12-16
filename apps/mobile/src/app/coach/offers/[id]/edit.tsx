import React, { useState, useEffect, useCallback, useRef } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput, Image, ActivityIndicator, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { fixedColors, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import {
  fetchCoachOfferDetail, updateCoachOffer, publishCoachOffer, pauseCoachOffer,
  resumeCoachOffer, archiveCoachOffer, setCoachOfferCover, type CoachOfferWithImages,
} from '@/lib/coach/offers';
import { uploadCoachOfferPhoto, cleanupAbandonedCoachOfferPhotos } from '@/lib/coach/offerPhotos';
import { useSession } from '@/hooks/useSession';
import { OFFER_TYPE_OPTIONS, formatPriceCents, discountPercent } from '@/lib/coach/constants';
import { coachOfferErrorMessage } from '@/lib/coach/offerErrors';
import {
  LessonLocationFields, hasLessonLocation, lessonLocationColumns, type LessonLocationValue,
} from '@/components/coach/LessonLocationFields';
import { supabase } from '@/lib/supabase';
import { useProfile } from '@/hooks/useProfile';

// Editing here only ever writes to this offer's own coach_offers row —
// there is no purchase/wallet table for it to reach into (Phase 3+), so
// price/terms changes here structurally cannot mutate an already-purchased
// voucher. See lib/coach/offers.ts's UpdateCoachOfferInput comment.
//
// Photos: the cover (first photo) can be replaced here since 2026-12-14. The
// new image uploads when picked but only becomes the cover on Save/Publish,
// like every other field; leaving without saving deletes the unused upload.
// Adding, removing or reordering the other photos is still create-time only.


export default function EditCoachOfferScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [offer, setOffer] = useState<CoachOfferWithImages | null>(null);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [regularPrice, setRegularPrice] = useState('');
  const [discountedPrice, setDiscountedPrice] = useState('');
  const [quantityAvailable, setQuantityAvailable] = useState('');
  const [purchaseLimit, setPurchaseLimit] = useState('');
  const [terms, setTerms] = useState('');
  const [location, setLocation] = useState<LessonLocationValue>({ facility: null, travel: null });
  const { profile } = useProfile();
  const { user } = useSession();
  const [saving, setSaving] = useState(false);
  // An uploaded replacement cover not yet saved to the offer.
  const [pendingCoverUrl, setPendingCoverUrl] = useState<string | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const pendingCoverRef = useRef<string | null>(null);
  pendingCoverRef.current = pendingCoverUrl;

  // Leaving with an unsaved upload: it is referenced by nothing, so remove it.
  useEffect(() => () => {
    if (pendingCoverRef.current && user?.id) {
      void cleanupAbandonedCoachOfferPhotos([pendingCoverRef.current], user.id);
    }
  }, [user?.id]);

  async function pickCover() {
    if (!id) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.9,
    });
    if (result.canceled || !result.assets.length) return;

    setUploadingCover(true);
    try {
      const url = await uploadCoachOfferPhoto(result.assets[0].uri, id);
      // A second pick before saving replaces the first upload, which nothing uses.
      if (pendingCoverUrl && user?.id) void cleanupAbandonedCoachOfferPhotos([pendingCoverUrl], user.id);
      setPendingCoverUrl(url);
    } catch (err) {
      Alert.alert('Upload Failed', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setUploadingCover(false);
    }
  }

  const load = useCallback(() => {
    if (!id) return;
    setLoading(true);
    fetchCoachOfferDetail(id).then((o) => {
      if (!o) return;
      setOffer(o);
      setTitle(o.title);
      setDescription(o.description ?? '');
      setRegularPrice((o.regular_price_cents / 100).toString());
      setDiscountedPrice((o.discounted_price_cents / 100).toString());
      setQuantityAvailable(o.quantity_available?.toString() ?? '');
      setPurchaseLimit(o.purchase_limit_per_customer?.toString() ?? '');
      setTerms(o.terms ?? '');
      const travel = o.travel_radius_miles && o.travel_base_city
        ? { city: o.travel_base_city, state: o.travel_base_state ?? '', radiusMiles: o.travel_radius_miles }
        : null;
      setLocation({ facility: null, travel });
      // The picker needs the facility's name, not just its id.
      if (o.facility_id) {
        void supabase.from('facilities').select('id, name, city, state, address').eq('id', o.facility_id).maybeSingle()
          .then(({ data: f }) => {
            if (f) setLocation((cur) => ({ ...cur, facility: { mode: 'facility', facilityId: f.id, name: f.name, city: f.city ?? '', state: f.state ?? '', address: f.address ?? '' } }));
          });
      }
    }).finally(() => setLoading(false));
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const regularCents = Math.round((parseFloat(regularPrice) || 0) * 100);
  const discountedCents = Math.round((parseFloat(discountedPrice) || 0) * 100);
  const pct = regularCents > 0 ? discountPercent(regularCents, discountedCents) : 0;
  const canSave = title.trim().length > 0 && regularCents > 0 && discountedCents > 0 && discountedCents <= regularCents;

  async function persist() {
    if (!id) return false;
    try {
      await updateCoachOffer(id, {
        title: title.trim(),
        description: description.trim() || null,
        regularPriceCents: regularCents,
        discountedPriceCents: discountedCents,
        quantityAvailable: quantityAvailable ? parseInt(quantityAvailable, 10) : null,
        purchaseLimitPerCustomer: purchaseLimit ? parseInt(purchaseLimit, 10) : null,
        terms: terms.trim() || null,
        ...lessonLocationColumns(location),
      });
      if (pendingCoverUrl) {
        await setCoachOfferCover(id, pendingCoverUrl, offer?.images[0]);
        // Saved: it is the cover now, so unmount must not delete it.
        pendingCoverRef.current = null;
        setPendingCoverUrl(null);
      }
      return true;
    } catch (err) {
      Alert.alert('Could Not Save', coachOfferErrorMessage(err));
      return false;
    }
  }

  async function handleSave() {
    setSaving(true);
    const ok = await persist();
    setSaving(false);
    if (ok) load();
  }

  async function handlePublishOrResume() {
    if (!id) return;
    setSaving(true);
    const saved = await persist();
    if (saved) {
      try {
        if (offer?.status === 'paused') await resumeCoachOffer(id);
        else await publishCoachOffer(id);
        load();
      } catch (err) {
        Alert.alert('Could Not Publish', coachOfferErrorMessage(err));
      }
    }
    setSaving(false);
  }

  async function handlePause() {
    if (!id) return;
    setSaving(true);
    try { await pauseCoachOffer(id); load(); }
    catch (err) { Alert.alert('Could Not Pause', err instanceof Error ? err.message : 'Please try again.'); }
    finally { setSaving(false); }
  }

  async function handleArchive() {
    if (!id) return;
    Alert.alert('Archive Offer', 'This offer will no longer be visible to players. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Archive', style: 'destructive', onPress: async () => {
          setSaving(true);
          try { await archiveCoachOffer(id); router.replace('/coach/offers' as never); }
          catch (err) { Alert.alert('Could Not Archive', err instanceof Error ? err.message : 'Please try again.'); }
          finally { setSaving(false); }
        },
      },
    ]);
  }

  if (loading || !offer) {
    return (
      <View style={[s.root, { alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator size="large" color={th.accent} />
      </View>
    );
  }

  const typeLabel = OFFER_TYPE_OPTIONS.find((o) => o.value === offer.offer_type)?.label ?? offer.offer_type;
  const coverUrl = pendingCoverUrl ?? offer.images[0]?.url ?? null;

  return (
    <View style={s.root}>
      {/* Safe-area inset on the HEADER, not the root, so the white header
          colour runs to the top of the screen. Pattern from wallet.tsx. */}
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity style={s.backBtn} onPress={() => router.back()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={24} color={th.textPrimary} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Edit Offer</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 140 }]} showsVerticalScrollIndicator={false}>
        <Text style={s.typeLabel}>{typeLabel} · {offer.status.toUpperCase()}</Text>

        <Text style={s.sectionLabel}>Cover Photo</Text>
        <TouchableOpacity
          style={s.coverWrap}
          onPress={pickCover}
          disabled={uploadingCover || saving}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={coverUrl ? 'Change cover photo' : 'Add cover photo'}
        >
          {coverUrl
            ? <Image source={{ uri: coverUrl }} style={s.hero} />
            : (
              <View style={[s.hero, s.coverEmpty]}>
                <Ionicons name="image-outline" size={28} color={th.textSecondary} />
              </View>
            )}
          <View style={s.coverChip}>
            {uploadingCover
              ? <ActivityIndicator size="small" color={fixedColors.onMedia} />
              : <Ionicons name="camera-outline" size={14} color={fixedColors.onMedia} />}
            <Text style={s.coverChipText}>{coverUrl ? 'Change cover' : 'Add cover'}</Text>
          </View>
        </TouchableOpacity>
        {pendingCoverUrl && (
          <Text style={s.coverHint}>New cover. Tap Save to apply it.</Text>
        )}

        <Text style={s.sectionLabel}>Title</Text>
        <TextInput style={s.input} value={title} onChangeText={setTitle} placeholderTextColor={th.textSecondary} />

        <Text style={s.sectionLabel}>Description</Text>
        <TextInput style={[s.input, s.textArea]} value={description} onChangeText={setDescription} multiline placeholderTextColor={th.textSecondary} />

        <View style={s.row2}>
          <View style={s.col}>
            <Text style={s.sectionLabel}>Regular Price ($)</Text>
            <TextInput style={s.input} value={regularPrice} onChangeText={setRegularPrice} keyboardType="decimal-pad" placeholderTextColor={th.textSecondary} />
          </View>
          <View style={s.col}>
            <Text style={s.sectionLabel}>Sell For ($)</Text>
            <TextInput style={s.input} value={discountedPrice} onChangeText={setDiscountedPrice} keyboardType="decimal-pad" placeholderTextColor={th.textSecondary} />
          </View>
        </View>
        <Text style={s.discountHint}>
          {pct}% off. Price changes here only apply to future purchases — anything already purchased keeps its original terms.
        </Text>

        <View style={s.row2}>
          <View style={s.col}>
            <Text style={s.sectionLabel}>Quantity Available</Text>
            <TextInput style={s.input} value={quantityAvailable} onChangeText={setQuantityAvailable} keyboardType="number-pad" placeholder="Unlimited" placeholderTextColor={th.textSecondary} />
          </View>
          <View style={s.col}>
            <Text style={s.sectionLabel}>Limit Per Customer</Text>
            <TextInput style={s.input} value={purchaseLimit} onChangeText={setPurchaseLimit} keyboardType="number-pad" placeholder="No limit" placeholderTextColor={th.textSecondary} />
          </View>
        </View>

        <Text style={s.sectionLabel}>Terms</Text>
        <TextInput style={[s.input, s.textArea]} value={terms} onChangeText={setTerms} multiline placeholderTextColor={th.textSecondary} />

        <Text style={s.sectionLabel}>Location</Text>
        <LessonLocationFields
          value={location}
          onChange={setLocation}
          defaultCity={profile?.location_city ?? ''}
          defaultState={profile?.location_state ?? ''}
        />
      </ScrollView>

      <View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}>
        <View style={s.footerRow}>
          <TouchableOpacity style={[s.secondaryBtn, saving && s.btnDisabled]} disabled={saving} onPress={handleSave}>
            <Text style={s.secondaryBtnText}>Save</Text>
          </TouchableOpacity>
          {offer.status === 'active' ? (
            <TouchableOpacity style={[s.secondaryBtn, saving && s.btnDisabled]} disabled={saving} onPress={handlePause}>
              <Text style={s.secondaryBtnText}>Pause</Text>
            </TouchableOpacity>
          ) : offer.status !== 'archived' ? (
            <TouchableOpacity style={[s.primaryBtn, (!canSave || !hasLessonLocation(location) || saving) && s.btnDisabled]} disabled={!canSave || !hasLessonLocation(location) || saving} onPress={handlePublishOrResume}>
              {saving ? <ActivityIndicator size="small" color={th.onPrimary} /> : <Text style={s.primaryBtnText}>{offer.status === 'paused' ? 'Resume' : 'Publish'}</Text>}
            </TouchableOpacity>
          ) : null}
        </View>
        {offer.status !== 'archived' && (
          <TouchableOpacity style={s.archiveBtn} disabled={saving} onPress={handleArchive}>
            <Text style={s.archiveBtnText}>Archive Offer</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12, backgroundColor: th.surface,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },

  scroll: { paddingHorizontal: 20, paddingTop: 16 },
  typeLabel: { color: th.textSecondary, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing, marginBottom: 12 },
  coverWrap: { marginBottom: 4 },
  hero: { width: '100%', height: 140, borderRadius: shape.card },
  coverEmpty: { backgroundColor: th.surface, borderWidth: 1, borderColor: th.border, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  coverChip: {
    position: 'absolute', right: 10, bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: 'rgba(10,18,40,0.75)', borderRadius: shape.pill, paddingHorizontal: 10, paddingVertical: 6,
  },
  coverChipText: { color: fixedColors.onMedia, fontSize: text.caption.size, fontWeight: '800' },
  coverHint: { color: th.accent, fontSize: text.caption.size, fontWeight: '500', marginTop: 6 },
  sectionLabel: { color: th.textPrimary, fontSize: text.sectionLabel.size, fontWeight: '800', letterSpacing: text.sectionLabel.letterSpacing, marginTop: 14, marginBottom: 6 },
  discountHint: { color: th.accent, fontSize: text.caption.size, fontWeight: '500', marginTop: 6, lineHeight: 17 },

  input: {
    borderWidth: 1, borderColor: th.border, borderRadius: shape.cta,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: text.body.size, fontWeight: '500', color: th.textPrimary, backgroundColor: th.surface,
  },
  textArea: { minHeight: 70, textAlignVertical: 'top' },
  row2: { flexDirection: 'row', gap: 12 },
  col: { flex: 1 },

  footer: {
    paddingHorizontal: 20, paddingTop: 12, backgroundColor: th.surface,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: th.border, gap: 8,
  },
  footerRow: { flexDirection: 'row', gap: 10 },
  secondaryBtn: {
    flex: 1, borderRadius: shape.cta, borderWidth: 1, borderColor: th.textPrimary,
    paddingVertical: 14, alignItems: 'center', justifyContent: 'center',
  },
  secondaryBtnText: { color: th.textPrimary, fontSize: text.action.size, fontWeight: '800' },
  primaryBtn: {
    flex: 1, borderRadius: shape.cta, backgroundColor: th.primary,
    paddingVertical: 14, alignItems: 'center', justifyContent: 'center',
  },
  primaryBtnText: { color: th.onPrimary, fontSize: text.actionLarge.size, fontWeight: '800' },
  archiveBtn: { alignItems: 'center', paddingVertical: 8 },
  archiveBtnText: { color: th.danger, fontSize: text.action.size, fontWeight: '800' },
  btnDisabled: { opacity: 0.5 },
});
