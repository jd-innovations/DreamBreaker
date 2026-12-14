import { supabase } from '@/lib/supabase';
import { IS_PRODUCTION_BUILD } from '@/lib/featureFlags';
import type { Database, Tables, TablesUpdate } from '@shared/database.types';

// Coach Marketplace V1 Phase 2 — Coach Offers service layer. Mirrors
// apps/mobile/src/lib/marketplace/listingService.ts's conventions (thin
// wrappers over generated Tables<> types, pre-generated client id for
// photo-before-row upload). No purchase/payment logic here — Phase 3.

export type CoachOffer = Tables<'coach_offers'>;
export type CoachOfferImage = Tables<'coach_offer_images'>;
export type CoachOfferType = CoachOffer['offer_type'];
export type CoachOfferStatus = CoachOffer['status'];

export type CoachOfferWithImages = CoachOffer & { images: CoachOfferImage[] };

const OFFER_WITH_IMAGES_SELECT = '*, images:coach_offer_images(*)';

function sortImages(row: CoachOfferWithImages): CoachOfferWithImages {
  return { ...row, images: [...row.images].sort((a, b) => a.sort_order - b.sort_order) };
}

// ── Fetch ──────────────────────────────────────────────────────────────────

export async function fetchCoachOffers(coachId: string): Promise<CoachOfferWithImages[]> {
  const { data, error } = await supabase
    .from('coach_offers')
    .select(OFFER_WITH_IMAGES_SELECT)
    .eq('coach_id', coachId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data as unknown as CoachOfferWithImages[]).map(sortImages);
}

export async function fetchCoachOfferDetail(id: string): Promise<CoachOfferWithImages | null> {
  const { data, error } = await supabase
    .from('coach_offers')
    .select(OFFER_WITH_IMAGES_SELECT)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return sortImages(data as unknown as CoachOfferWithImages);
}

// Browse — active offers only (public marketplace surface, no purchase yet).
export async function fetchActiveCoachOffers(params: { facilityId?: string; limit?: number } = {}): Promise<CoachOfferWithImages[]> {
  let q = supabase.from('coach_offers').select(OFFER_WITH_IMAGES_SELECT).eq('status', 'active');
  if (params.facilityId) q = q.eq('facility_id', params.facilityId);
  q = q.order('created_at', { ascending: false });
  if (params.limit) q = q.limit(params.limit);

  const { data, error } = await q;
  if (error) throw error;
  return (data as unknown as CoachOfferWithImages[]).map(sortImages);
}

// Player-facing browse — active offers with the coach name/avatar and
// facility name joined in for card display. Minimal Phase 2 addition (no
// purchase/checkout — that's Phase 3+); a real discovery/search surface is
// Phase 10 UI, not this.
export type CoachOfferBrowseCard = CoachOfferWithImages & {
  coach: { full_name: string; avatar_url: string | null } | null;
  facility: { name: string; city: string; state: string } | null;
};

// !inner so the coach row can be filtered on, not merely embedded.
const OFFER_BROWSE_SELECT = `
  *,
  images:coach_offer_images(*),
  coach:profiles!coach_offers_coach_id_fkey!inner(full_name, avatar_url, coach_status),
  facility:facilities!coach_offers_facility_id_fkey(name, city, state)
`.trim();

export async function fetchActiveCoachOffersBrowse(): Promise<CoachOfferBrowseCard[]> {
  let query = supabase
    .from('coach_offers')
    .select(OFFER_BROWSE_SELECT)
    .eq('status', 'active');

  // Production shows only payout-ready coaches.
  //
  // coach_status 'test_ready' is a development fixture — 13 of 14 coaches sit
  // in it, holding 25 of the 26 active offers, none with a Stripe Connect
  // account. create_coach_offer_purchase accepts test_ready, so without this a
  // real buyer could pay for a lesson from a fixture account that can never be
  // paid out or delivered. Internal builds keep seeing them, because that
  // fixture data is what internal QA tests against.
  if (IS_PRODUCTION_BUILD) {
    query = query.eq('coach.coach_status', 'active');
  }

  const { data, error } = await query
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data as unknown as CoachOfferBrowseCard[]).map((row) => ({
    ...row,
    images: [...row.images].sort((a, b) => a.sort_order - b.sort_order),
  }));
}

export async function fetchCoachOfferBrowseDetail(id: string): Promise<CoachOfferBrowseCard | null> {
  const { data, error } = await supabase
    .from('coach_offers')
    .select(OFFER_BROWSE_SELECT)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as unknown as CoachOfferBrowseCard;
  return { ...row, images: [...row.images].sort((a, b) => a.sort_order - b.sort_order) };
}

// ── Create / edit ────────────────────────────────────────────────────────────

export type CreateCoachOfferInput = {
  id: string; // pre-generated client-side (see draftCoachOfferId()) — photos upload against this id before the row exists
  coachId: string;
  offerType: CoachOfferType;
  title: string;
  description?: string | null;
  skillLevelLabel?: string | null;
  durationMinutes?: number | null;
  maxParticipants?: number | null;
  lessonsIncluded?: number | null; // package only
  regularPriceCents: number;
  discountedPriceCents: number;
  quantityAvailable?: number | null; // null = unlimited
  purchaseLimitPerCustomer?: number | null;
  facilityId?: string | null; // location metadata only — see coach_offers table comment
  /** Travels to you (2026-10-04): home base city/state + range; all three or none. */
  travelBaseCity?: string | null;
  travelBaseState?: string | null;
  travelRadiusMiles?: number | null;
  premiumOnly?: boolean;
  premiumPriceCents?: number | null;
  terms?: string | null;
  photoUrls: string[]; // already-uploaded URLs, in display order
  /** 'draft' (default) or 'active' — publishing here runs the server-side minimum-discount + readiness check (trg_enforce_coach_offer_publish_rules). */
  status?: CoachOfferStatus;
};

export async function createCoachOffer(input: CreateCoachOfferInput): Promise<CoachOffer> {
  const { data: offer, error } = await supabase
    .from('coach_offers')
    .insert({
      id: input.id,
      coach_id: input.coachId,
      offer_type: input.offerType,
      title: input.title,
      description: input.description ?? null,
      skill_level_label: input.skillLevelLabel ?? null,
      duration_minutes: input.durationMinutes ?? null,
      max_participants: input.maxParticipants ?? null,
      lessons_included: input.lessonsIncluded ?? null,
      regular_price_cents: input.regularPriceCents,
      discounted_price_cents: input.discountedPriceCents,
      quantity_available: input.quantityAvailable ?? null,
      quantity_remaining: input.quantityAvailable ?? null,
      purchase_limit_per_customer: input.purchaseLimitPerCustomer ?? null,
      facility_id: input.facilityId ?? null,
      travel_base_city: input.travelBaseCity ?? null,
      travel_base_state: input.travelBaseState ?? null,
      travel_radius_miles: input.travelRadiusMiles ?? null,
      premium_only: input.premiumOnly ?? false,
      premium_price_cents: input.premiumPriceCents ?? null,
      terms: input.terms ?? null,
      status: input.status ?? 'draft',
    })
    .select()
    .single();
  if (error) throw error;

  if (input.photoUrls.length > 0) {
    const { error: imagesError } = await supabase
      .from('coach_offer_images')
      .insert(input.photoUrls.map((url, i) => ({ coach_offer_id: input.id, url, sort_order: i })));
    if (imagesError) throw imagesError;
  }

  return offer;
}

// Editing an existing offer's price/terms only ever touches this live
// coach_offers row — it never reaches back into any purchase record.
// Phase 3's purchase ledger snapshots the fields it needs at purchase time,
// so a later edit here structurally cannot mutate an already-purchased
// voucher's terms (there is no code path from this function to any
// purchase/wallet table).
export type UpdateCoachOfferInput = Partial<{
  title: string;
  description: string | null;
  skillLevelLabel: string | null;
  durationMinutes: number | null;
  maxParticipants: number | null;
  lessonsIncluded: number | null;
  regularPriceCents: number;
  discountedPriceCents: number;
  quantityAvailable: number | null;
  purchaseLimitPerCustomer: number | null;
  facilityId: string | null;
  travelBaseCity: string | null;
  travelBaseState: string | null;
  travelRadiusMiles: number | null;
  premiumOnly: boolean;
  premiumPriceCents: number | null;
  terms: string | null;
}>;

export async function updateCoachOffer(id: string, updates: UpdateCoachOfferInput): Promise<void> {
  const patch: TablesUpdate<'coach_offers'> = {};
  if (updates.title !== undefined) patch.title = updates.title;
  if (updates.description !== undefined) patch.description = updates.description;
  if (updates.skillLevelLabel !== undefined) patch.skill_level_label = updates.skillLevelLabel;
  if (updates.durationMinutes !== undefined) patch.duration_minutes = updates.durationMinutes;
  if (updates.maxParticipants !== undefined) patch.max_participants = updates.maxParticipants;
  if (updates.lessonsIncluded !== undefined) patch.lessons_included = updates.lessonsIncluded;
  if (updates.regularPriceCents !== undefined) patch.regular_price_cents = updates.regularPriceCents;
  if (updates.discountedPriceCents !== undefined) patch.discounted_price_cents = updates.discountedPriceCents;
  if (updates.quantityAvailable !== undefined) patch.quantity_available = updates.quantityAvailable;
  if (updates.purchaseLimitPerCustomer !== undefined) patch.purchase_limit_per_customer = updates.purchaseLimitPerCustomer;
  if (updates.facilityId !== undefined) patch.facility_id = updates.facilityId;
  if (updates.travelBaseCity !== undefined) patch.travel_base_city = updates.travelBaseCity;
  if (updates.travelBaseState !== undefined) patch.travel_base_state = updates.travelBaseState;
  if (updates.travelRadiusMiles !== undefined) patch.travel_radius_miles = updates.travelRadiusMiles;
  if (updates.premiumOnly !== undefined) patch.premium_only = updates.premiumOnly;
  if (updates.premiumPriceCents !== undefined) patch.premium_price_cents = updates.premiumPriceCents;
  if (updates.terms !== undefined) patch.terms = updates.terms;

  const { error } = await supabase.from('coach_offers').update(patch).eq('id', id);
  if (error) throw error;
}

// ── Cover image ──────────────────────────────────────────────────────────────
// The cover is the lowest-sort_order coach_offer_images row (what browse, the
// lesson screen and a new voucher's hero all read). Replacing it rewrites that
// row's url in place, so the other photos keep their order; an offer with no
// photos gets one at sort_order 0.
//
// The previous file is deliberately NOT deleted from storage: a duplicated
// offer shares the same URL (duplicateCoachOffer copies urls, not files), and
// every voucher already sold snapshotted it as metadata.heroImageUrl.
// Owner-only by RLS ("coach_offer_images: owner write own").
export async function setCoachOfferCover(
  offerId: string,
  url: string,
  currentCover: CoachOfferImage | undefined,
): Promise<void> {
  if (!currentCover) {
    const { error } = await supabase.from('coach_offer_images').insert({ coach_offer_id: offerId, url, sort_order: 0 });
    if (error) throw error;
    return;
  }
  // An UPDATE that RLS filters out reports success with zero rows, so the
  // row count is checked rather than trusting the absence of an error.
  const { data, error } = await supabase
    .from('coach_offer_images').update({ url }).eq('id', currentCover.id).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('The cover photo could not be updated.');
}

// ── Status transitions ───────────────────────────────────────────────────────
// publish()/resume() both set status='active', which re-runs
// trg_enforce_coach_offer_publish_rules server-side (minimum discount +
// is_coach_publish_ready) every time — the client cannot bypass this by
// only calling it once at creation.

export async function publishCoachOffer(id: string): Promise<void> {
  const { error } = await supabase.from('coach_offers').update({ status: 'active' }).eq('id', id);
  if (error) throw error;
}

export async function pauseCoachOffer(id: string): Promise<void> {
  const { error } = await supabase.from('coach_offers').update({ status: 'paused' }).eq('id', id);
  if (error) throw error;
}

export async function resumeCoachOffer(id: string): Promise<void> {
  const { error } = await supabase.from('coach_offers').update({ status: 'active' }).eq('id', id);
  if (error) throw error;
}

export async function archiveCoachOffer(id: string): Promise<void> {
  const { error } = await supabase.from('coach_offers').update({ status: 'archived' }).eq('id', id);
  if (error) throw error;
}

// Duplicate always lands in 'draft', regardless of the source offer's
// status — never silently re-publishes a paused/archived offer.
export async function duplicateCoachOffer(id: string, newId: string): Promise<CoachOffer> {
  const source = await fetchCoachOfferDetail(id);
  if (!source) throw new Error('Offer not found');

  const { data: copy, error } = await supabase
    .from('coach_offers')
    .insert({
      id: newId,
      coach_id: source.coach_id,
      offer_type: source.offer_type,
      title: `${source.title} (Copy)`,
      description: source.description,
      skill_level_label: source.skill_level_label,
      duration_minutes: source.duration_minutes,
      max_participants: source.max_participants,
      lessons_included: source.lessons_included,
      regular_price_cents: source.regular_price_cents,
      discounted_price_cents: source.discounted_price_cents,
      quantity_available: source.quantity_available,
      quantity_remaining: source.quantity_available,
      purchase_limit_per_customer: source.purchase_limit_per_customer,
      facility_id: source.facility_id,
      premium_only: source.premium_only,
      premium_price_cents: source.premium_price_cents,
      terms: source.terms,
      applicable_audience: source.applicable_audience,
      status: 'draft',
    })
    .select()
    .single();
  if (error) throw error;

  if (source.images.length > 0) {
    const { error: imagesError } = await supabase
      .from('coach_offer_images')
      .insert(source.images.map((img) => ({ coach_offer_id: newId, url: img.url, sort_order: img.sort_order })));
    if (imagesError) throw imagesError;
  }

  return copy;
}

// ── Location-aware browse (2026-10-04) ───────────────────────────────────────
// The Lesson Marketplace now reads browse_coach_offers (20261004120000), the
// same search web uses: position + radius, "nearest" sort, distance, type,
// text search, sold-out hidden. Test coaches show on internal builds only —
// the same rule fetchActiveCoachOffersBrowse applied with IS_PRODUCTION_BUILD.

export type LessonSort = 'nearest' | 'price_low' | 'price_high' | 'newest';

export type BrowseLessonsParams = {
  search?: string;
  offerType?: string | null;
  /** Buyer position; omitted = no distance, no radius. Used for this query only. */
  near?: { lat: number; lng: number } | null;
  /** null = anywhere. */
  radiusMiles?: number | null;
  sort?: LessonSort;
  limit?: number;
  offset?: number;
  /** Only lessons at this facility (the map's "See lessons"). */
  facilityId?: string | null;
  /** Only lessons whose coach travels (the map's travel banner). */
  travelOnly?: boolean;
};

export type BrowseLesson = Database['public']['Functions']['browse_coach_offers']['Returns'][number];

export async function browseLessons(params: BrowseLessonsParams): Promise<BrowseLesson[]> {
  const { data, error } = await supabase.rpc('browse_coach_offers', {
    p_search: params.search?.trim() || undefined,
    p_offer_type: params.offerType || undefined,
    p_sort: params.sort ?? 'nearest',
    p_limit: params.limit ?? 60,
    p_offset: params.offset ?? 0,
    p_lat: params.near?.lat,
    p_lng: params.near?.lng,
    p_radius_miles: params.near && params.radiusMiles != null ? params.radiusMiles : undefined,
    p_include_test: !IS_PRODUCTION_BUILD,
    p_facility_id: params.facilityId ?? undefined,
    p_travel_only: params.travelOnly || undefined,
  });
  if (error) throw error;
  return data ?? [];
}

export type LessonMapPin = Database['public']['Functions']['coach_offer_map_pins']['Returns'][number];

/** One pin per facility with lessons, around a point (20261004130000). */
export async function fetchLessonMapPins(
  center: { lat: number; lng: number }, radiusMiles: number | null, offerType: string | null,
): Promise<LessonMapPin[]> {
  const { data, error } = await supabase.rpc('coach_offer_map_pins', {
    p_lat: center.lat,
    p_lng: center.lng,
    // Anywhere still needs a bound for a map: 50 mi around the centre.
    p_radius_meters: (radiusMiles ?? 50) * 1609.344,
    p_include_test: !IS_PRODUCTION_BUILD,
    p_offer_type: offerType ?? undefined,
  });
  if (error) throw error;
  return data ?? [];
}

/** "Travels to you · from Bradenton, up to 15 mi", or null for a facility-only lesson. */
export function travelAreaLabel(o: { travel_base_city: string | null; travel_radius_miles: number | null }): string | null {
  if (!o.travel_radius_miles || !o.travel_base_city) return null;
  return `Travels to you · from ${o.travel_base_city}, up to ${o.travel_radius_miles} mi`;
}
