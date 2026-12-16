import React from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { fixedColors, spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
import { radius as shape, text } from '@shared/tokens';
import { OFFER_TYPE_OPTIONS, formatPriceCents, discountPercent, effectiveOfferPrice } from '@/lib/coach/constants';
import { travelAreaLabel, type BrowseLesson } from '@/lib/coach/offers';
import { CourtArt, lessonTint } from '@/components/coach/CourtArt';

// One lesson in the Lesson Marketplace list (owner-approved redesign,
// 2026-10-04). Header: the lesson's photo when it has one; otherwise a drawn
// court with a gold ball on the lesson type's tint (lessonTypeTint) — most
// lessons have no photo (1 of 27), so the illustration is the normal case,
// not a fallback that looks broken. Type lives in the badge only, so the coach
// line reads "with …". Price is large and heavy in the body face, never
// condensed (owner dislikes condensed type).

const HEADER_H = 150;

function initials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '·';
}

export function LessonCard({ item, isMember, onPress }: { item: BrowseLesson; isMember: boolean; onPress: () => void }) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  const typeLabel = OFFER_TYPE_OPTIONS.find((o) => o.value === item.offer_type)?.label ?? item.offer_type;
  const tint = lessonTint(item.offer_type);
  const price = effectiveOfferPrice(item, isMember);
  const off = discountPercent(item.regular_price_cents, price.cents);
  const travel = travelAreaLabel(item);
  const miles = item.distance_miles != null ? `${item.distance_miles} mi` : null;
  const place = item.facility_name
    ? [miles && !travel ? miles : null, item.facility_name, [item.city, item.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ')
    : null;

  return (
    <TouchableOpacity
      style={s.card}
      activeOpacity={0.9}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${typeLabel} with ${item.coach_name ?? 'a coach'}, ${formatPriceCents(price.cents)}`}
    >
      <View style={s.header}>
        {item.photo_url
          ? <Image source={{ uri: item.photo_url }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          : <CourtArt tint={tint} />}
        <View style={s.badge}><Text style={s.badgeText}>{typeLabel}</Text></View>
        {item.premium_only && <View style={s.premium}><Text style={s.premiumText}>MEMBERS</Text></View>}
      </View>

      <View style={s.body}>
        <Text style={s.title} numberOfLines={2}>{item.title}</Text>

        <View style={s.coachRow}>
          {item.coach_avatar_url
            ? <Image source={{ uri: item.coach_avatar_url }} style={s.avatar} />
            : <View style={[s.avatar, s.avatarInitials]}><Text style={s.initials}>{initials(item.coach_name)}</Text></View>}
          <Text style={s.coach} numberOfLines={1}>with {item.coach_name ?? 'a coach'}</Text>
        </View>

        {!!place && (
          <View style={s.metaRow}>
            <Ionicons name="location-outline" size={15} color={th.textSecondary} />
            <Text style={s.meta} numberOfLines={1}>{place}</Text>
          </View>
        )}
        {!!travel && (
          <View style={s.metaRow}>
            <Ionicons name="car-outline" size={15} color={th.textPrimary} />
            <Text style={[s.meta, s.travel]} numberOfLines={1}>{miles && !place ? `${miles} · ` : ''}{travel}</Text>
          </View>
        )}

        <View style={s.priceRow}>
          {item.regular_price_cents > price.cents && (
            <Text style={s.was}>{formatPriceCents(item.regular_price_cents)}</Text>
          )}
          <Text style={s.price}>{formatPriceCents(price.cents)}</Text>
          {off > 0 && <View style={s.offPill}><Text style={s.offText}>{off}% OFF</Text></View>}
          <View style={{ flex: 1 }} />
          <Ionicons name="chevron-forward" size={20} color={th.textSecondary} />
        </View>

        {!price.isMemberPrice && item.premium_price_cents != null && (
          <View style={s.memberRow}>
            <Ionicons name="star" size={14} color={th.accentDeep} />
            <Text style={s.memberText}>Members pay {formatPriceCents(item.premium_price_cents)}</Text>
          </View>
        )}
        {price.isMemberPrice && (
          <View style={s.memberRow}>
            <Ionicons name="star" size={14} color={th.accentDeep} />
            <Text style={s.memberText}>Your member price</Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  card: {
    backgroundColor: th.surface, borderRadius: shape.card, overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth, borderColor: th.border,
    shadowColor: th.textPrimary, shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2,
  },
  header: { height: HEADER_H, backgroundColor: th.heroBg },
  badge: {
    position: 'absolute', top: 14, left: 14,
    backgroundColor: 'rgba(10,18,40,0.85)', borderRadius: shape.badge, paddingHorizontal: 10, paddingVertical: 5,
  },
  badgeText: {
    color: fixedColors.onMedia, fontSize: text.cardLabel.size, fontWeight: '800',
    letterSpacing: text.cardLabel.letterSpacing, textTransform: 'uppercase',
  },
  premium: {
    position: 'absolute', top: 14, right: 14,
    backgroundColor: th.accent, borderRadius: shape.badge, paddingHorizontal: 8, paddingVertical: 5,
  },
  premiumText: { color: th.onAccent, fontSize: text.microLabel.size, fontWeight: '800' },

  body: { padding: spacing.md, gap: 8 },
  title: { color: th.textPrimary, fontSize: text.cardTitle.size, lineHeight: text.cardTitle.lineHeight, fontWeight: '800' },
  coachRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 30, height: 30, borderRadius: 15 },
  avatarInitials: { backgroundColor: th.accentSurface, alignItems: 'center', justifyContent: 'center' },
  initials: { color: th.textPrimary, fontSize: text.microLabel.size, fontWeight: '800' },
  coach: { flex: 1, color: th.textSecondary, fontSize: text.body.size, fontWeight: '600' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meta: { flex: 1, color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  travel: { color: th.textPrimary, fontWeight: '600' },

  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  was: { color: th.textSecondary, fontSize: text.body.size, fontWeight: '500', textDecorationLine: 'line-through' },
  price: { color: th.textPrimary, fontSize: text.statNumber.size, fontWeight: '900', letterSpacing: -0.5 },
  offPill: { backgroundColor: th.accentSurface, borderRadius: shape.badge, paddingHorizontal: 8, paddingVertical: 4 },
  offText: { color: th.accentDeep, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  memberText: { color: th.accentDeep, fontSize: text.caption.size, fontWeight: '700' },
});
