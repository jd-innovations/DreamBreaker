import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
import { facilityAccessColors } from '@/lib/facilityAccessColors';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { facilityAccessType, type FacilityDetail } from '@/lib/supabase/facilities';


const ACCESS_BADGE = {
  public:     { label: 'Public',     bg: '#DCFCE7', color: '#16A34A' },
  membership: { label: 'Membership', bg: '#FEF9C3', color: '#CA8A04' },
  private:    { label: 'Private',    bg: '#FEE2E2', color: '#DC2626' },
};

export function FacilityCard({ facility }: { facility: FacilityDetail }) {
  const s = useThemedStyles(sStyles);
  const { roles: th, scheme } = useTheme();
  const access = facilityAccessType(facility);
  const badge  = ACCESS_BADGE[access];
  const ac     = facilityAccessColors(access, th, scheme);

  return (
    <TouchableOpacity
      style={s.card}
      activeOpacity={0.85}
      onPress={() => router.push(`/facility/${facility.id}` as never)}
    >
      <View style={s.nameRow}>
        <Text style={s.name}>{facility.name}</Text>
        {facility.verified && (
          <View style={s.verBadge}>
            <Ionicons name="shield-checkmark" size={10} color={th.info} />
            <Text style={s.verText}>Verified</Text>
          </View>
        )}
      </View>
      <View style={s.meta}>
        <View style={[s.accessBadge, { backgroundColor: ac.bg }]}>
          <Text style={[s.accessText, { color: ac.color }]}>{badge.label}</Text>
        </View>
        <Text style={s.courts}>{facility.court_count} {facility.court_count === 1 ? 'Court' : 'Courts'}</Text>
        <Text style={s.dot}>·</Text>
        <Text style={s.loc}>{facility.city}, {facility.state}</Text>
      </View>
      <View style={s.viewPill}>
        <Text style={s.viewText}>View Facility</Text>
        <Ionicons name="chevron-forward" size={13} color={th.accent} />
      </View>
    </TouchableOpacity>
  );
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  card: { backgroundColor: th.surface, borderWidth: 1, borderColor: th.border, borderRadius: shape.card, padding: 14, marginHorizontal: 16, marginBottom: 12, gap: 10 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  name: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700', flexShrink: 1 },
  verBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: th.infoBg, borderRadius: shape.cta, paddingHorizontal: 6, paddingVertical: 2 },
  verText: { fontSize: 9, fontWeight: '800', color: th.info, letterSpacing: 0.2 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  accessBadge: { borderRadius: shape.badge, paddingHorizontal: 7, paddingVertical: 2 },
  accessText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.3 },
  courts: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  dot: { color: th.border, fontSize: text.caption.size, fontWeight: '500' },
  loc: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  viewPill: {
    flexDirection: 'row', alignItems: 'center', gap: 3, alignSelf: 'flex-end',
    borderWidth: 1.5, borderColor: th.accent, borderRadius: shape.pill,
    paddingHorizontal: 10, paddingVertical: 6,
  },
  viewText: { color: th.accent, fontSize: text.action.size, fontWeight: '800' },
});
