import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { goBack } from '@/lib/navigation';
import { StatusChip, type StatusVariant } from '@/components';
import { fetchCourts, type Court } from '@/lib/supabase/courts';
import { fetchBallMachines, type BallMachine } from '@/lib/supabase/ballMachines';
import { fetchFlashDealsForFacility, type FlashDeal } from '@/lib/supabase/flashDeals';
import { fetchOperatingHours } from '@/lib/supabase/operatingHours';
import {
  fetchAssetAvailability,
  createReservation,
  fetchMyReservationSeat,
  joinReservation,
  projectedOccupancy,
  occupancyStatusLabel,
  type AssetAvailabilitySlot,
  type Reservation,
} from '@/lib/supabase/reservations';
import {
  getBookingSearch,
  getBookingFacility,
  setBookingSelection,
  setBookingReservationId,
} from '@/lib/bookingStore';


type AssetKind = 'court' | 'ball_machine';

type AssetInfo = {
  id: string;
  kind: AssetKind;
  name: string;
  subtitle: string | null;
  hourlyRateCents: number | null;
};

type RowState = {
  available: boolean;
  label: string;
  variant: StatusVariant;
  current: number | null;   // null for ball machines -- no occupancy concept
  max: number | null;
  projected: number | null;
  fitsGroup: boolean;       // whether the incoming group fully fits this slot
  reservationId: string | null; // set only when joining an existing court game
};

type SuccessState = {
  action: 'created' | 'joined';
  reservationId: string;
  assetName: string;
  startsAt: string;
  endsAt: string;
  finalPriceCents: number | null;
  holdExpiresAt: string | null;
};

const DEFAULT_HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];

const RPC_ERROR_MESSAGES: Record<string, string> = {
  not_authenticated: 'Please sign in to book a court.',
  invalid_asset_type: 'This asset type is not bookable.',
  asset_not_found: 'This court or ball machine is no longer available at this facility.',
  invalid_game_format_for_ball_machine: 'Ball machines do not use a game format.',
  game_format_required: 'Please choose singles or doubles before booking a court.',
  slot_unavailable: 'That time was just booked by someone else. Please pick another slot.',
  reservation_not_found: 'That game no longer exists.',
  reservation_not_joinable: 'That game is no longer open to join.',
  hold_expired: 'That hold expired. Please pick another slot.',
  reservation_full: 'That game just filled up. Please pick another slot.',
  already_joined: "You're already in that game.",
};

function showRpcError(e: unknown) {
  const code = e instanceof Error ? e.message : 'unknown_error';
  Alert.alert('Could Not Book', RPC_ERROR_MESSAGES[code] ?? 'Something went wrong. Please try again.');
}

function todayIsoDate(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Drops hours that have already started, but only when the date IS today.
 *
 * create_reservation already refuses a past start ("slot_in_past", P0008), so
 * offering one is a dead end reached three screens later — pick a time, pick a
 * court, fill in Review, then fail. The server guard stays the authority; this
 * stops the UI advertising what it will refuse.
 *
 * Strictly greater than the current hour: at 7:50 the 7 AM slot began 50
 * minutes ago, and the 8 o'clock one is still bookable. The hour in progress is
 * never offered, because by the time the request lands its start is past.
 */
function futureHoursOnly(hours: number[], dateStr: string): number[] {
  if (dateStr !== todayIsoDate()) return hours;
  const currentHour = new Date().getHours();
  return hours.filter(h => h > currentHour);
}

function formatHourLabel(hour: number): string {
  const period = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12} ${period}`;
}

function formatDateHeader(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

// Spec: default 1 hour, maximum 4 (BOOKING_ENGINE_V1_SPEC.md, Reservation
// Rules). create_reservation enforces the same ceiling server-side.
const MAX_BOOKING_HOURS = 4;
const DURATION_OPTIONS = [1, 2, 3, 4] as const;

function hourRange(dateStr: string, hour: number, hours = 1): { startsAt: string; endsAt: string } {
  const start = new Date(`${dateStr}T${String(hour).padStart(2, '0')}:00:00`);
  const end = new Date(start.getTime() + hours * 60 * 60 * 1000);
  return { startsAt: start.toISOString(), endsAt: end.toISOString() };
}

// Client-side preview only -- mirrors reservation_best_flash_deal()'s "max
// discount among active deals covering this instant" logic so the price
// shown here matches what create_reservation() will actually charge. The
// server always recomputes and snapshots the real price at creation time;
// this never needs to be authoritative, only accurate as a preview.
function bestFlashDealPercent(deals: FlashDeal[], kind: AssetKind, assetId: string, atIso: string): number | null {
  const at = new Date(atIso).getTime();
  let best: number | null = null;
  for (const d of deals) {
    if (d.owner_type !== kind || d.owner_id !== assetId || !d.is_active) continue;
    const starts = new Date(d.starts_at).getTime();
    const ends = new Date(d.ends_at).getTime();
    if (at >= starts && at < ends && (best == null || d.discount_percent > best)) best = d.discount_percent;
  }
  return best;
}

function findSlotAt(
  slots: AssetAvailabilitySlot[], dateStr: string, hour: number, hours = 1,
): AssetAvailabilitySlot | null {
  const { startsAt, endsAt } = hourRange(dateStr, hour, hours);
  const spanStart = new Date(startsAt).getTime();
  const spanEnd = new Date(endsAt).getTime();
  // Any overlap anywhere in the span. A 3-hour booking is blocked by something
  // sitting in its third hour just as surely as in its first — the server's
  // exclusion constraint would reject it, and finding that out at the end of
  // the flow is the worst place to learn it.
  return slots.find(s =>
    new Date(s.startsAt).getTime() < spanEnd && new Date(s.endsAt).getTime() > spanStart) ?? null;
}

/**
 * The longest booking that fits from this hour: stops at the first hour that
 * is occupied, at the facility's closing hour, or at the 4-hour ceiling.
 */
function maxHoursFrom(
  slots: AssetAvailabilitySlot[], dateStr: string, hour: number, openHours: number[],
): number {
  let n = 0;
  for (let h = 1; h <= MAX_BOOKING_HOURS; h++) {
    const covered = hour + h - 1;
    if (!openHours.includes(covered)) break;
    if (findSlotAt(slots, dateStr, covered, 1)) break;
    n = h;
  }
  return n;
}

// A ball machine is one thing, rented by one person. It has no game format
// and no group -- the search screen hides both for machines, but gameFormat
// and playersInGroup keep whatever was last chosen for a court, so anything
// deriving numbers from them must ask the asset kind first.
//
// These mirror create_reservation exactly: it sets max_players = 1 for a
// machine and clamps slots to it. Quoting a price off a different capacity is
// how the picker came to advertise a $20/hour machine at $5.00.
function assetCapacity(kind: AssetKind, gameFormat: string | null | undefined): number {
  if (kind === 'ball_machine') return 1;
  return gameFormat === 'singles' ? 2 : 4;
}

function assetSlots(kind: AssetKind, playersInGroup: number): number {
  return kind === 'ball_machine' ? 1 : playersInGroup;
}

function computeRowState(
  kind: AssetKind,
  slot: AssetAvailabilitySlot | null,
  playersInGroup: number,
  newGameMax: number,
): RowState {
  if (kind === 'ball_machine') {
    return slot
      ? { available: false, label: 'Booked', variant: 'gray', current: null, max: null, projected: null, fitsGroup: true, reservationId: null }
      : { available: true, label: 'Available', variant: 'green', current: null, max: null, projected: null, fitsGroup: true, reservationId: null };
  }

  if (!slot) {
    return {
      available: true,
      label: 'Starting New Game',
      variant: 'gold',
      current: 0,
      max: newGameMax,
      projected: Math.min(playersInGroup, newGameMax),
      fitsGroup: playersInGroup <= newGameMax,
      reservationId: null,
    };
  }

  const { currentPlayers: current, maxPlayers: max } = slot;
  if (current >= max) {
    return { available: false, label: 'Game Complete', variant: 'navy', current, max, projected: current, fitsGroup: false, reservationId: slot.reservationId };
  }

  const projected = projectedOccupancy(current, playersInGroup);
  return {
    available: true,
    label: occupancyStatusLabel(current, max),
    variant: 'gold',
    current, max, projected,
    fitsGroup: projected <= max,
    reservationId: slot.reservationId,
  };
}

export default function ChooseTimeScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const search = getBookingSearch();
  const facility = getBookingFacility();
  const dateStr = search.date ?? todayIsoDate();
  const newGameMax = search.gameFormat === 'doubles' ? 4 : 2;

  const [inventoryTab, setInventoryTab] = useState<AssetKind>(
    (search.assetTypeFilter as AssetKind | null) ?? 'court',
  );
  const [courts, setCourts] = useState<Court[]>([]);
  const [ballMachines, setBallMachines] = useState<BallMachine[]>([]);
  const [deals, setDeals] = useState<FlashDeal[]>([]);
  const [availability, setAvailability] = useState<Record<string, AssetAvailabilitySlot[]>>({});
  // True when the venue IS open today but every remaining hour has already
  // started. Distinct from is_closed: "Closed on this date" would be a lie at
  // 9pm on a day that opened at 7am.
  const [allHoursPast, setAllHoursPast] = useState(false);

  // Starts empty (not DEFAULT_HOURS) so the hour-selection effect below never
  // locks onto the fallback range before the real operating-hours fetch
  // resolves -- otherwise "7 AM" (DEFAULT_HOURS[0]) wins the race against a
  // facility that actually opens at 6 AM.
  const [hours, setHours] = useState<number[]>([]);
  const [selectedHour, setSelectedHour] = useState<number | null>(null);
  const [durationHours, setDurationHours] = useState(1);
  // Slots the booker is taking = the group size they already chose on the
  // search screen ("How many players are in your group?"). Asking again here
  // was a duplicate of that question, and letting the two disagree meant
  // someone could say 3 players and be charged for 1.
  const slotCount = search.playersInGroup;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionAssetId, setActionAssetId] = useState<string | null>(null);
  const [success, setSuccess] = useState<SuccessState | null>(null);

  useEffect(() => {
    if (!facility.facilityId) { setError('No facility selected.'); setLoading(false); return; }
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [courtRows, machineRows, dealRows, hoursRows] = await Promise.all([
          fetchCourts(facility.facilityId!),
          fetchBallMachines(facility.facilityId!),
          fetchFlashDealsForFacility(facility.facilityId!),
          fetchOperatingHours('facility', facility.facilityId!),
        ]);
        if (cancelled) return;

        setCourts(courtRows);
        setBallMachines(machineRows);
        setDeals(dealRows);

        const dow = new Date(`${dateStr}T00:00:00`).getDay();
        const today = hoursRows.find(h => h.day_of_week === dow);
        if (today && !today.is_closed && today.open_time && today.close_time) {
          const openH = parseInt(today.open_time.slice(0, 2), 10);
          const closeH = parseInt(today.close_time.slice(0, 2), 10);
          const list = [];
          for (let h = openH; h < closeH; h++) list.push(h);
          const open = list.length > 0 ? list : DEFAULT_HOURS;
          const future = futureHoursOnly(open, dateStr);
          setAllHoursPast(open.length > 0 && future.length === 0);
          setHours(future);
        } else if (today?.is_closed) {
          setAllHoursPast(false);
          setHours([]);
        } else {
          const future = futureHoursOnly(DEFAULT_HOURS, dateStr);
          setAllHoursPast(future.length === 0);
          setHours(future);
        }

        const allAssets = [
          ...courtRows.map(c => ({ id: c.id, kind: 'court' as const })),
          ...machineRows.map(m => ({ id: m.id, kind: 'ball_machine' as const })),
        ];
        const slotsByAsset = await Promise.all(
          allAssets.map(a => fetchAssetAvailability(a.kind, a.id, dateStr).catch(() => [])),
        );
        if (cancelled) return;
        const map: Record<string, AssetAvailabilitySlot[]> = {};
        allAssets.forEach((a, i) => { map[a.id] = slotsByAsset[i]; });
        setAvailability(map);
      } catch (e: unknown) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load availability.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => { cancelled = true; };
  }, [facility.facilityId, dateStr]);

  useEffect(() => {
    if (selectedHour == null && hours.length > 0) setSelectedHour(hours[0]);
  }, [hours, selectedHour]);


  const primaryAssets: AssetInfo[] = useMemo(() => (
    inventoryTab === 'court'
      ? courts.map(c => ({ id: c.id, kind: 'court' as const, name: c.name, subtitle: c.indoor_outdoor === 'indoor' ? 'Indoor' : 'Outdoor', hourlyRateCents: c.hourly_rate_cents }))
      : ballMachines.map(m => ({ id: m.id, kind: 'ball_machine' as const, name: m.name, subtitle: m.description, hourlyRateCents: m.hourly_rate_cents }))
  ), [inventoryTab, courts, ballMachines]);

  const otherAssets: AssetInfo[] = useMemo(() => (
    inventoryTab === 'court'
      ? ballMachines.map(m => ({ id: m.id, kind: 'ball_machine' as const, name: m.name, subtitle: m.description, hourlyRateCents: m.hourly_rate_cents }))
      : courts.map(c => ({ id: c.id, kind: 'court' as const, name: c.name, subtitle: c.indoor_outdoor === 'indoor' ? 'Indoor' : 'Outdoor', hourlyRateCents: c.hourly_rate_cents }))
  ), [inventoryTab, courts, ballMachines]);

  // Keep the duration honest when the hour changes. A 4-hour choice carried
  // over to an hour where only 1 fits would be rejected by the server's
  // exclusion constraint at the very end of the flow; clamping it here means
  // the picker never shows a selection that cannot be booked.
  useEffect(() => {
    if (selectedHour == null) return;
    const best = Math.max(
      1,
      ...[...primaryAssets, ...otherAssets].map(a =>
        maxHoursFrom(availability[a.id] ?? [], dateStr, selectedHour, hours)),
    );
    setDurationHours(d => (d > best ? best : d));
  }, [selectedHour, availability, dateStr, hours, primaryAssets, otherAssets]);

  async function handleBook(asset: AssetInfo, row: RowState, slot: AssetAvailabilitySlot | null) {
    if (selectedHour == null || actionAssetId != null) return;

    const doIt = async () => {
      setActionAssetId(asset.id);
      // A join takes the existing reservation's window; a new booking takes the
      // picked duration.
      const { startsAt, endsAt } = row.reservationId && slot
        ? { startsAt: slot.startsAt, endsAt: slot.endsAt }
        : hourRange(dateStr, selectedHour, durationHours);
      try {
        if (row.reservationId) {
          // Existing joinable court game -- join only seats this one
          // authenticated user; the rest of their group is invited in the
          // (not-yet-built) Find Players step.
          // join_reservation HOLDS the seat and records the fee owed; the
          // charge follows. Holding first is what stops two people paying for
          // the last seat.
          await joinReservation(row.reservationId, assetSlots(asset.kind, slotCount));

          const discount = bestFlashDealPercent(deals, asset.kind, asset.id, startsAt);
          // Joining inherits the existing game's length — the duration picker
          // describes a NEW booking and must not reprice someone else's.
          const joinHours = slot
            ? (new Date(slot.endsAt).getTime() - new Date(slot.startsAt).getTime()) / 3_600_000
            : 1;
          // The seat, not the asset's rate: what this joiner owes is their
          // share plus their own fee, which the server has already written
          // onto their reservation_players row. Multiplying the whole-court
          // rate by the hours quoted the entire court to one player.
          const joinSeat = await fetchMyReservationSeat(row.reservationId).catch(() => null);
          const finalPriceCents = joinSeat?.totalCents
            ?? (asset.hourlyRateCents != null
              ? Math.round((asset.hourlyRateCents / assetCapacity(asset.kind, search.gameFormat))
                           * joinHours * assetSlots(asset.kind, slotCount)
                           * (100 - (discount ?? 0)) / 100)
              : null);
          setBookingSelection({
            assetType: asset.kind, assetId: asset.id, assetName: asset.name, startsAt, endsAt,
            basePriceCents: asset.hourlyRateCents, flashDealDiscountPercent: discount, finalPriceCents,
          });
          setBookingReservationId(row.reservationId);
          // Through Review & Pay, exactly like booking one.
          //
          // This used to open PaymentSheet straight from the picker, which was
          // reasonable when joining cost a flat $2 fee. Under per-slot pricing a
          // joiner owes a real court share — $24.50 on a $30/hour court for
          // three hours — and asking for that with no breakdown, no total and no
          // hold countdown is not something to do to somebody. The seat
          // join_reservation just held already carries their share and their
          // fee, so Review & Pay renders their numbers with nothing extra.
          router.push('/booking/review' as never);
        } else {
          const reservation: Reservation = await createReservation({
            facilityId: facility.facilityId!,
            assetType: asset.kind,
            assetId: asset.id,
            startsAt, endsAt,
            gameFormat: asset.kind === 'court' ? search.gameFormat : undefined,
            // Slots this booker is taking. Everyone reserves individually;
            // whatever they leave stays open for others to join and pay for.
            // A ball machine has exactly one slot, whatever the last court
            // search asked for.
            slots: assetSlots(asset.kind, slotCount),
          });
          // reservation.final_price_cents accrues from CONFIRMED seats, and the
          // booker is held until they pay — so it is 0 at exactly this moment
          // and "$0.00" on the Reservation Held card was never true. Their own
          // seat carries what they owe.
          const newSeat = await fetchMyReservationSeat(reservation.id).catch(() => null);
          const heldTotalCents = newSeat?.totalCents ?? null;
          setBookingSelection({
            assetType: asset.kind, assetId: asset.id, assetName: asset.name, startsAt, endsAt,
            basePriceCents: reservation.base_price_cents,
            flashDealDiscountPercent: reservation.flash_deal_discount_percent,
            finalPriceCents: heldTotalCents,
          });
          setBookingReservationId(reservation.id);
          setSuccess({
            action: 'created', reservationId: reservation.id, assetName: asset.name, startsAt, endsAt,
            finalPriceCents: heldTotalCents, holdExpiresAt: reservation.hold_expires_at,
          });
        }
      } catch (e) {
        showRpcError(e);
      } finally {
        setActionAssetId(null);
      }
    };

    if (row.reservationId && !row.fitsGroup) {
      Alert.alert(
        'Not Enough Room',
        `This game only has room for ${(row.max ?? 0) - (row.current ?? 0)} more, but your group is ${search.playersInGroup}. Join anyway?`,
        [{ text: 'Cancel', style: 'cancel' }, { text: 'Join Anyway', onPress: doIt }],
      );
      return;
    }
    await doIt();
  }

  if (loading) {
    return (
      <View style={[s.center, { paddingTop: insets.top }]}>
        <StatusBar style={statusBarStyle} />
        <ActivityIndicator size="large" color={th.textPrimary} />
      </View>
    );
  }

  if (error) {
    return (
      <View style={[s.center, { paddingTop: insets.top }]}>
        <StatusBar style={statusBarStyle} />
        <Ionicons name="alert-circle-outline" size={36} color={th.border} />
        <Text style={s.errorText}>{error}</Text>
        <TouchableOpacity onPress={() => goBack()} style={s.errorBackBtn}>
          <Text style={s.errorBackText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={s.root}>
      <StatusBar style={statusBarStyle} />

      {/* Safe-area inset on the HEADER, not the root, so the white header
          colour runs to the top of the screen. Pattern from wallet.tsx. */}
      <View style={[s.header, { paddingTop: insets.top + spacing.screenV }]}>
        <TouchableOpacity style={s.iconBtn} onPress={() => goBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="chevron-back" size={20} color={th.textPrimary} />
        </TouchableOpacity>
        <Text style={s.title}>Choose Time</Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={s.contextBar}>
        <Text style={s.contextText} numberOfLines={1}>
          {facility.facilityName ?? 'Facility'}  ·  {formatDateHeader(dateStr)}
          {/* A machine has no format and no group — saying "Doubles (3 players)"
              above a ball machine describes a game that cannot happen on it. */}
          {inventoryTab === 'ball_machine'
            ? '  ·  Ball Machine'
            : `  ·  ${search.gameFormat === 'doubles' ? 'Doubles' : 'Singles'} (${search.playersInGroup} ${search.playersInGroup === 1 ? 'player' : 'players'})`}
        </Text>
      </View>

      {success ? (
        <ScrollView contentContainerStyle={{ padding: spacing.screenH, paddingBottom: insets.bottom + 32 }}>
          <View style={s.successCard}>
            <Ionicons name="checkmark-circle" size={28} color={th.success} />
            <Text style={s.successTitle}>{success.action === 'created' ? 'Reservation Held' : "You're In!"}</Text>
            <Text style={s.successBody}>
              {success.assetName}  ·  {formatHourLabel(new Date(success.startsAt).getHours())} – {formatHourLabel(new Date(success.endsAt).getHours())}
              {success.finalPriceCents != null ? `  ·  $${(success.finalPriceCents / 100).toFixed(2)}` : ''}
            </Text>
            {success.holdExpiresAt && (
              <Text style={s.successHold}>
                Hold expires {new Date(success.holdExpiresAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} — confirm soon.
              </Text>
            )}
            <TouchableOpacity
              style={s.primaryBtn}
              activeOpacity={0.88}
              onPress={() => router.push('/booking/players' as never)}
            >
              <Text style={s.primaryBtnText}>Continue</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.hourRow} contentContainerStyle={{ paddingHorizontal: spacing.screenH, gap: spacing.sm }}>
            {hours.length === 0 ? (
              <Text style={s.closedText}>
                {allHoursPast
                  ? 'No times left today — try tomorrow.'
                  : 'Closed on this date.'}
              </Text>
            ) : hours.map(h => (
              <TouchableOpacity
                key={h}
                style={[s.hourChip, selectedHour === h && s.hourChipActive]}
                activeOpacity={0.85}
                onPress={() => setSelectedHour(h)}
              >
                <Text
                  style={[s.hourChipText, selectedHour === h && s.hourChipTextActive]}
                  numberOfLines={1}
                >
                  {formatHourLabel(h)}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {/* Duration. The server accepts 1-4 hours; an option is offered only
              when every hour it covers is open and unbooked on at least one
              asset — a duration that could never be booked anywhere is worse
              than no choice at all. */}
          {selectedHour != null && hours.length > 0 && (
            <View style={s.durationRow}>
              <Text style={s.durationLabel}>For</Text>
              {DURATION_OPTIONS.map(d => {
                const fitsSomewhere = [...primaryAssets, ...otherAssets].some(a =>
                  maxHoursFrom(availability[a.id] ?? [], dateStr, selectedHour, hours) >= d);
                const disabled = !fitsSomewhere;
                return (
                  <TouchableOpacity
                    key={d}
                    style={[
                      s.durationChip,
                      durationHours === d && s.durationChipActive,
                      disabled && s.durationChipDisabled,
                    ]}
                    disabled={disabled}
                    activeOpacity={0.85}
                    onPress={() => setDurationHours(d)}
                  >
                    <Text
                      style={[s.durationChipText, durationHours === d && s.durationChipTextActive]}
                      numberOfLines={1}
                    >
                      {d}h
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          <View style={s.tabRow}>
            <TouchableOpacity style={[s.tab, inventoryTab === 'court' && s.tabActive]} activeOpacity={0.85} onPress={() => setInventoryTab('court')}>
              <Text style={[s.tabText, inventoryTab === 'court' && s.tabTextActive]}>Courts</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.tab, inventoryTab === 'ball_machine' && s.tabActive]} activeOpacity={0.85} onPress={() => setInventoryTab('ball_machine')}>
              <Text style={[s.tabText, inventoryTab === 'ball_machine' && s.tabTextActive]}>Ball Machines</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.screenH, paddingBottom: insets.bottom + 32 }}>
            {selectedHour == null ? null : (
              <>
                {primaryAssets.length === 0 && (
                  <Text style={s.emptyText}>
                    {inventoryTab === 'court' ? 'No courts listed at this facility yet.' : 'No ball machines listed at this facility yet.'}
                  </Text>
                )}
                {primaryAssets.map(asset => {
                  const slot = findSlotAt(availability[asset.id] ?? [], dateStr, selectedHour, durationHours);
                  const row = computeRowState(asset.kind, slot, search.playersInGroup, newGameMax);
                  const discount = bestFlashDealPercent(deals, asset.kind, asset.id, hourRange(dateStr, selectedHour).startsAt);
                  // What THIS booker pays. The listed rate is for the WHOLE
                  // court per hour, so a slot-hour is that divided by the
                  // game's capacity — 4 for doubles, 2 for singles, and 1 for
                  // a ball machine, which is rented whole.
                  const capacity = assetCapacity(asset.kind, search.gameFormat);
                  const assetSlotCount = assetSlots(asset.kind, slotCount);
                  const finalPrice = asset.hourlyRateCents != null
                    ? Math.round((asset.hourlyRateCents / capacity) * durationHours * assetSlotCount
                                 * (100 - (discount ?? 0)) / 100)
                    : asset.hourlyRateCents;
                  const busy = actionAssetId === asset.id;

                  return (
                    <TouchableOpacity
                      key={asset.id}
                      style={s.row}
                      activeOpacity={row.available ? 0.85 : 1}
                      disabled={!row.available || busy}
                      onPress={() => handleBook(asset, row, slot)}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={s.rowName}>{asset.name}</Text>
                        {asset.subtitle ? <Text style={s.rowSubtitle}>{asset.subtitle}</Text> : null}
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
                          <StatusChip label={row.label} variant={row.variant} />
                          {row.current != null && row.max != null && (
                            <Text style={s.occupancyText}>
                              {row.current}/{row.max}{row.projected != null && row.available ? ` → ${Math.min(row.projected, row.max)}/${row.max} with your group` : ''}
                            </Text>
                          )}
                        </View>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 4 }}>
                        {discount != null && <StatusChip label="FLASH DEAL" variant="gold" icon="flash" />}
                        {finalPrice != null ? (
                          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                            {discount != null && <Text style={s.priceStrike}>${Math.round(asset.hourlyRateCents! / 100)}</Text>}
                            <Text style={s.price}>${Math.round(finalPrice / 100)}</Text>
                          </View>
                        ) : (
                          <Text style={s.priceUnavailable}>Pricing unavailable</Text>
                        )}
                        {busy && <ActivityIndicator size="small" color={th.accent} />}
                      </View>
                    </TouchableOpacity>
                  );
                })}

                {otherAssets.length > 0 && (
                  <>
                    <Text style={s.sectionTitle}>Also Available at This Time</Text>
                    {otherAssets.map(asset => {
                      const slot = findSlotAt(availability[asset.id] ?? [], dateStr, selectedHour, durationHours);
                      const row = computeRowState(asset.kind, slot, search.playersInGroup, newGameMax);
                      if (!row.available) return null; // "also available" -- only show open alternatives
                      const discount = bestFlashDealPercent(deals, asset.kind, asset.id, hourRange(dateStr, selectedHour).startsAt);
                      const finalPrice = asset.hourlyRateCents != null && discount != null
                        ? Math.round(asset.hourlyRateCents * (100 - discount) / 100)
                        : asset.hourlyRateCents;
                      const busy = actionAssetId === asset.id;

                      return (
                        <TouchableOpacity
                          key={asset.id}
                          style={[s.row, s.rowMuted]}
                          activeOpacity={0.85}
                          disabled={busy}
                          onPress={() => { setInventoryTab(asset.kind); handleBook(asset, row, slot); }}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={s.rowName}>{asset.name}</Text>
                            {asset.subtitle ? <Text style={s.rowSubtitle}>{asset.subtitle}</Text> : null}
                            <StatusChip label={row.label} variant={row.variant} style={{ marginTop: 6 }} />
                          </View>
                          {finalPrice != null && <Text style={s.price}>${Math.round(finalPrice / 100)}</Text>}
                        </TouchableOpacity>
                      );
                    })}
                  </>
                )}
              </>
            )}
          </ScrollView>
        </>
      )}
    </View>
  );
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: th.surface, paddingHorizontal: 32 },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.screenH, paddingVertical: spacing.screenV, backgroundColor: th.surface,
  },
  iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  title:   { color: th.textPrimary, fontSize: text.sectionTitle.size, fontWeight: '900' },

  contextBar: { paddingHorizontal: spacing.screenH, paddingBottom: spacing.sm, backgroundColor: th.surface },
  contextText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  // flexGrow/flexShrink 0: a horizontal ScrollView between flex siblings gets
  // squeezed vertically, which clips the chips rather than scrolling them.
  hourRow: {
    flexGrow: 0, flexShrink: 0,
    paddingVertical: spacing.sm, backgroundColor: th.surface,
    borderBottomWidth: 1, borderBottomColor: th.border,
  },
  hourChip: {
    flexShrink: 0, borderWidth: 1.5, borderColor: th.border, borderRadius: shape.pill,
    paddingHorizontal: 14, paddingVertical: 8, minWidth: 64, alignItems: 'center',
  },
  hourChipActive: { borderColor: th.accent, backgroundColor: th.accentBg },
  hourChipText: { color: th.textSecondary, fontSize: text.controlLabel.size, fontWeight: '700' },
  durationRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.screenH, paddingVertical: spacing.sm,
    backgroundColor: th.surface, borderBottomWidth: 1, borderBottomColor: th.border,
  },
  durationLabel: { color: th.textSecondary, fontSize: text.controlLabel.size, fontWeight: '700', marginRight: spacing.xs },
  durationChip: {
    flexShrink: 0, minWidth: 48, alignItems: 'center',
    borderWidth: 1.5, borderColor: th.border, borderRadius: shape.pill,
    paddingHorizontal: 12, paddingVertical: 6,
  },
  durationChipActive: { borderColor: th.accent, backgroundColor: th.accentBg },
  durationChipDisabled: { opacity: 0.35 },
  durationChipText: { color: th.textSecondary, fontSize: text.controlLabel.size, fontWeight: '700' },
  durationChipTextActive: { color: th.textPrimary },
  hourChipTextActive: { color: th.textPrimary },
  closedText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', paddingVertical: 8 },

  tabRow: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.screenH, paddingVertical: spacing.sm, backgroundColor: th.surface },
  tab: { flex: 1, alignItems: 'center', borderWidth: 1.5, borderColor: th.border, borderRadius: shape.cta, paddingVertical: 10 },
  tabActive: { borderColor: th.accent, backgroundColor: th.accentBg },
  tabText: { color: th.textSecondary, fontSize: text.controlLabel.size, fontWeight: '700' },
  tabTextActive: { color: th.textPrimary },

  sectionTitle: { color: th.textPrimary, fontSize: text.sectionLabel.size, fontWeight: '800', letterSpacing: text.sectionLabel.letterSpacing, textTransform: 'uppercase', marginTop: spacing.xl, marginBottom: spacing.sm },
  emptyText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center', paddingVertical: 24 },

  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: th.surface, borderRadius: shape.card, borderWidth: 1, borderColor: th.border,
    padding: spacing.md, marginTop: spacing.sm,
  },
  rowMuted: { opacity: 0.92 },
  rowName: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700' },
  rowSubtitle: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 2 },
  occupancyText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  price: { color: th.textPrimary, fontSize: text.rowValue.size, fontWeight: '800' },
  priceStrike: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', textDecorationLine: 'line-through' },
  priceUnavailable: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  successCard: {
    backgroundColor: th.surface, borderRadius: shape.card, borderWidth: 1, borderColor: th.border,
    padding: spacing.xl, alignItems: 'center', gap: 8,
  },
  successTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800', marginTop: 4 },
  successBody: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', textAlign: 'center' },
  successHold: { color: th.danger, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center' },

  primaryBtn: { backgroundColor: th.primary, borderRadius: shape.cta, paddingVertical: 16, paddingHorizontal: 32, alignItems: 'center', marginTop: spacing.lg, alignSelf: 'stretch' },
  primaryBtnText: { color: th.onPrimary, fontSize: text.actionLarge.size, fontWeight: '800' },

  errorText: { color: th.textSecondary, fontSize: text.body.size, fontWeight: '500', textAlign: 'center' },
  errorBackBtn: { marginTop: 8, paddingHorizontal: 20, paddingVertical: 10, borderRadius: shape.cta, backgroundColor: th.primary },
  errorBackText: { color: th.onPrimary, fontSize: text.action.size, fontWeight: '800' },
});
