import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { fixedColors as F, useTheme, useThemedStyles, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { skillLabel } from '@/lib/supabase/playEvents';
import { formatEventDay, formatStartTime, humanizeFormat } from '@/lib/tournamentDisplay';
import type { Tournament } from '@/lib/tournamentTypes';
import { FillBar } from './FillBar';
import { PressableCTA } from './PressableCTA';

// The large tournament card from the Home tab, shared so the Events tab can
// show a registered tournament the same way Home shows an open one.
//
// It lived inline in (tabs)/index.tsx as `TrendingCard`, typed against
// `typeof TRENDING[0]` - the demo array. Extracting it needed a real type, so
// TrendingTournament is now named and tournamentToTrending returns it.
//
// Named TournamentTrendingCard because a different, smaller TournamentCard
// already exists locally on the facility screen.

export type TrendingTournament = {
  id: string;
  badge: string;
  badgeGold: boolean;
  name: string;
  verified: boolean;
  players: number;
  holdSpots: number;
  pctFilled: number;
  formats: string;
  dates: string;
  time: string | null;
  venue: string;
  city: string;
  skill: string | null;
  holdFee: string;
  entryFee: string;
  photo: string;
  logoLines: string[];
  primaryAction: 'hold' | 'view';
};

export function tournamentToTrending(t: Tournament): TrendingTournament {
  const pctFilled = t.drawSize > 0 ? Math.round((t.spotsFilled / t.drawSize) * 100) : 0;
  const words = t.name.toUpperCase().split(' ');
  const mid = Math.ceil(words.length / 2);
  return {
    id: t.id,
    badge: t.status === 'filling_fast' ? 'FAST FILLING' : 'HOLD SPOTS',
    badgeGold: t.status === 'filling_fast',
    name: t.name,
    verified: true,
    players: t.spotsFilled,
    holdSpots: Math.max(0, t.drawSize - t.spotsFilled),
    pctFilled,
    // Divisions first: tournaments.formats is not maintained by division
    // creation, so a mixed-doubles tournament can carry formats = [] and used
    // to fall through to a hardcoded "Doubles" — announcing the wrong event.
    // Falls back to the column only when divisions were not loaded, and to ''
    // when neither knows, so the pill is hidden rather than guessing.
    formats: Array.from(new Set(
      (t.divisionFormats.length > 0 ? t.divisionFormats : t.formats).map(humanizeFormat),
    )).join(' · '),
    dates: formatEventDay(t.eventDate),
    time: formatStartTime(t.startTime),
    venue: t.venue,
    city: `${t.city}, ${t.state}`,
    // Divisions first, same reasoning as formats above. Null (row hidden) when
    // neither source declares a range, instead of rendering "0 – 0".
    skill: (() => {
      const lo = t.divisionSkillMin ?? (t.skillMin > 0 ? t.skillMin : null);
      const hi = t.divisionSkillMax ?? (t.skillMax > 0 ? t.skillMax : null);
      return lo != null || hi != null ? skillLabel(lo ?? hi!, hi ?? lo!) : null;
    })(),
    // "Free" rather than "$0": a zero hold fee means holding costs nothing,
    // and "Hold My Spot · $0" reads like a broken price.
    holdFee: t.holdFeeCents > 0 ? `$${Math.round(t.holdFeeCents / 100)}` : 'Free',
    entryFee: `$${Math.round(t.entryFeeCents / 100)}`,
    // director/create-tournament.tsx already asks for a hero image and shows
    // the bundled local placeholder (DEFAULT_EVENT_COVER) when the director
    // hasn't uploaded one yet -- that flow was never the problem. This card's
    // own render dropped the hero image entirely (see the card{} style comment
    // below), so `photo` isn't rendered by this component today; empty string
    // is the "no real cover" sentinel for whoever reads it next, matching the
    // imageUri pattern in round-robin-created.tsx / mini-tournament-created.tsx.
    // A remote stock photo has no place here even unrendered -- the bundled
    // default is a render-time concern for eventCoverSource(photo) to apply,
    // not something to bake into the data.
    photo: t.coverImgUrl ?? '',
    logoLines: [words.slice(0, mid).join(' '), words.slice(mid).join(' ')],
    primaryAction: t.status === 'filling_fast' ? 'hold' as const : 'view' as const,
  };
}

export function TournamentTrendingCard({ item, onSave, saved, registered, style }: {
  item: TrendingTournament; onSave: () => void; saved: boolean; registered?: boolean;
  /** Outer spacing belongs to the host list, not to the card. */
  style?: StyleProp<ViewStyle>;
}) {
  const tc = useThemedStyles(makeStyles);
  const { roles: t } = useTheme();
  return (
    <TouchableOpacity
      style={[tc.card, style]}
      activeOpacity={0.88}
      onPress={() => router.push(`/tournament/${item.id}` as never)}
    >
      <View style={tc.info}>
        {/* Top row: type label left, verified badge right — the cl.topRow
            pattern. Pairing them here frees the row the badge used to own,
            which this card needs now that it carries four meta lines. */}
        <View style={tc.topRow}>
          <Text style={tc.typeText}>TOURNAMENT</Text>
          {item.verified && (
            <View style={tc.verifiedRow}>
              <Ionicons name="checkmark-circle" size={12} color={t.info} />
              <Text style={tc.verifiedText}>Verified Director</Text>
            </View>
          )}
        </View>

        <View style={tc.nameRow}>
          <Text style={tc.name}>{item.name}</Text>
          <PressableCTA
            onPress={onSave}
            hapticType="light"
            pulseOn={saved}
            hitSlop={8}
            accessibilityLabel={saved ? 'Remove from favorites' : 'Add to favorites'}
          >
            <Ionicons name={saved ? 'heart' : 'heart-outline'} size={18} color={saved ? F.heart : t.textSecondary} />
          </PressableCTA>
        </View>

        <View style={tc.statsRow}>
          <View style={tc.statItem}>
            <Text style={tc.statNum}>{item.players}</Text>
            <Text style={tc.statLabel}>Players</Text>
          </View>
          <View style={tc.statDivider} />
          <View style={tc.statItem}>
            <Text style={tc.statNum}>{item.holdSpots}</Text>
            <Text style={tc.statLabel}>Hold Spots</Text>
          </View>
          <View style={tc.statDivider} />
          <View style={tc.statItem}>
            <Text style={[tc.statNum, { color: t.accent }]}>{item.pctFilled}%</Text>
            <Text style={tc.statLabel}>Filled</Text>
          </View>
        </View>

        {/* Format pill, shaped like cl.gameTypePill on the community cards.
            Hidden when neither the divisions nor the column say anything. */}
        {!!item.formats && (
          <View style={tc.formatPill}>
            <Text style={tc.formatPillText} numberOfLines={1}>{item.formats}</Text>
          </View>
        )}

        {/* Meta rows mirror CommunityCard: gold icon at 14, 15pt label. */}
        <View style={tc.metaRow}>
          <Ionicons name="calendar-outline" size={14} color={t.accent} />
          <Text style={tc.metaText}>{item.dates}</Text>
        </View>
        {/* Omitted entirely when the director set no start time, rather than
            showing a placeholder or a fabricated default. */}
        {!!item.time && (
          <View style={tc.metaRow}>
            <Ionicons name="time-outline" size={14} color={t.accent} />
            <Text style={tc.metaText}>{item.time}</Text>
          </View>
        )}
        {!!item.venue && (
          <View style={tc.metaRow}>
            <Ionicons name="business-outline" size={14} color={t.accent} />
            <Text style={tc.metaText} numberOfLines={1}>{item.venue}</Text>
          </View>
        )}
        <View style={tc.metaRow}>
          <Ionicons name="location-outline" size={14} color={t.accent} />
          <Text style={tc.metaText}>{item.city}</Text>
        </View>
        {!!item.skill && (
          <View style={tc.metaRow}>
            <Ionicons name="speedometer-outline" size={14} color={t.accent} />
            <Text style={tc.metaText}>{item.skill}</Text>
          </View>
        )}

        {/* Fill bar, no label: Players / Hold Spots / % Filled sit in the stats
            block directly above, so a trailing "N left" would restate two of
            them. The bar is here for the colour, not the number. */}
        {/* capacity is players + holdSpots: the mapper derives holdSpots as
            drawSize - spotsFilled, so the two sum back to the draw size, which
            the trending item does not carry directly. */}
        <FillBar filled={item.players} capacity={item.players + item.holdSpots} style={tc.fillBar} />

        <View style={tc.btns}>
          {/* `registered` suppresses both entry CTAs. In the original this
              button was unconditional and only Register/View alternated, so a
              tournament the viewer had already entered still offered to hold
              them a spot. */}
          {!registered && (
          <View style={tc.btnRow}>
            <TouchableOpacity
              style={tc.holdBtn}
              activeOpacity={0.85}
              onPress={() => router.push({
                pathname: `/tournament/${item.id}/select-division` as never,
                params: { intent: 'hold' },
              } as never)}
            >
              <Ionicons name="hand-left-outline" size={15} color={t.accent} />
              <Text style={tc.holdBtnLabel} numberOfLines={1}>Hold My Spot · {item.holdFee}</Text>
            </TouchableOpacity>
            {item.primaryAction === 'hold' && (
              <TouchableOpacity
                style={tc.registerBtn}
                activeOpacity={0.85}
                onPress={() => router.push({
                  pathname: `/tournament/${item.id}/select-division` as never,
                  params: { intent: 'register' },
                } as never)}
              >
                <Text style={tc.registerLabel}>Register {item.entryFee}</Text>
              </TouchableOpacity>
            )}
          </View>
          )}
          {(registered || item.primaryAction !== 'hold') && (
            <TouchableOpacity
              style={tc.viewTournBtn}
              activeOpacity={0.85}
              onPress={() => router.push(`/tournament/${item.id}` as never)}
            >
              <Text style={tc.viewTournText}>View Tournament</Text>
              <Ionicons name="arrow-forward" size={12} color={t.textPrimary} />
            </TouchableOpacity>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
}

const makeStyles = (t: ThemeRoles) => StyleSheet.create({
  // Column card matching CommunityCard (cl.card): same radius, border and
  // background, no photo. The hero image and its gradient were dropped so the
  // tournament listing reads as the community event listing does.
  card: {
    borderRadius: shape.card, overflow: 'hidden',
    borderWidth: 1, borderColor: t.border, backgroundColor: t.surface,
    // No outer margin at all. Both insets here belonged to the Home list and
    // were wrong on the Events list, so spacing is the host's to set.
  },
  // Mirrors cl.typeText -- plain gold label, deliberately not a pill, because
  // COMMUNITY PLAY is not one either.
  topRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: 6,
  },
  typeText: { color: t.accent, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },
  badge: {
    position: 'absolute', top: 10, left: 8,
    flexDirection: 'row', alignItems: 'center', gap: 3,
    borderRadius: shape.badge, paddingHorizontal: 6, paddingVertical: 3,
  },
  badgeGold: { backgroundColor: t.accent },
  badgeGreen: { backgroundColor: t.success },
  badgeText: { color: t.onAccent, fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  miniLogo: {
    position: 'absolute', bottom: 8, left: 8,
    backgroundColor: F.logoChip,
    borderRadius: shape.badge, padding: 5, alignItems: 'center',
  },
  miniLogoText: { color: F.heroText, fontSize: 8, fontWeight: '900', letterSpacing: 0.5, lineHeight: 10 },

  info: { padding: 16, gap: 4 },
  nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 },
  // Matches cl.name: uppercase, 22/26. flex + marginRight stay because this
  // title shares its row with the save heart, which cl.name does not.
  name: {
    color: t.textPrimary, fontSize: text.cardTitle.size, fontWeight: '800', lineHeight: 26,
    textTransform: 'uppercase', flex: 1, marginRight: 8,
  },
  verifiedRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  verifiedText: { color: t.info, fontSize: text.caption.size, fontWeight: '500' },

  // Tinted block so the three figures read as one unit. The border alone was
  // not enough separation: the card is t.surface, so an unfilled block was white on
  // white with only a hairline holding it. t.background is the same tint the
  // community card's chips use against the same background.
  statsRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: t.background,
    borderWidth: 1, borderColor: t.border, borderRadius: shape.panel,
    paddingHorizontal: 8, paddingVertical: 10,
    marginBottom: 10,
  },
  statItem: { flex: 1, alignItems: 'center' },
  statNum: { color: t.textPrimary, fontSize: text.rowValue.size, fontWeight: '800' },
  statLabel: { color: t.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  statDivider: { width: 1, height: 20, backgroundColor: t.border, marginHorizontal: 8 },

  fillBar: { marginTop: 4, marginBottom: 10 },
  formatPill: {
    alignSelf: 'flex-start',
    backgroundColor: t.accentBg, borderRadius: shape.pill,
    paddingHorizontal: 10, paddingVertical: 3,
    marginBottom: 8,
  },
  formatPillText: { color: t.accent, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },
  // Mirrors cl.meta / cl.metaText.
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  metaText: { color: t.textPrimary, fontSize: text.body.size, fontWeight: '500', flex: 1 },

  btns: { gap: 6 },
  btnRow: { flexDirection: 'row', gap: 6 },
  holdBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderWidth: 1.5, borderColor: t.accent, borderRadius: shape.cta,
    paddingVertical: 7,
  },
  holdBtnLabel: { color: t.accent, fontSize: text.action.size, fontWeight: '800' },
  registerBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
    backgroundColor: t.accent, borderRadius: shape.cta, paddingVertical: 7,
  },
  registerLabel: { color: t.onGold, fontSize: text.action.size, fontWeight: '800' },
  viewTournBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    borderWidth: 1.5, borderColor: t.border, borderRadius: shape.cta,
    paddingVertical: 7,
  },
  viewTournText: { color: t.textPrimary, fontSize: text.action.size, fontWeight: '800' },
});
