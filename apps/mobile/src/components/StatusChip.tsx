import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text as type } from '@shared/tokens';

export type StatusVariant = 'gold' | 'green' | 'gray' | 'navy' | 'red';

// Built from the theme at render time. `gray` was #EEF2F9, a one-off grey a
// shade off surfaceElevated (#F0F4FA); it takes the role. `navy` is the
// strong chip: primary/onPrimary, so it turns gold in dark like the CTA.
function variants(t: ThemeRoles): Record<StatusVariant, { bg: string; border: string; fg: string }> {
  return {
    gold:  { bg: t.accentBg,        border: t.accentBorder,  fg: t.accent },
    green: { bg: t.successBg,       border: t.successBorder, fg: t.success },
    gray:  { bg: t.surfaceElevated, border: t.border,        fg: t.textSecondary },
    navy:  { bg: t.primary,         border: t.primary,       fg: t.onPrimary },
    red:   { bg: t.dangerBg,        border: t.dangerBorder,  fg: t.danger },
  };
}

/**
 * StatusChip — pill used for invite/event/player statuses.
 * Variants: gold | green | gray | navy | red.
 */
export function StatusChip({
  label, variant = 'gray', icon, style,
}: {
  label: string;
  variant?: StatusVariant;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: ViewStyle;
}) {
  const { roles } = useTheme();
  const v = variants(roles)[variant];
  return (
    <View style={[s.chip, { backgroundColor: v.bg, borderColor: v.border }, style]}>
      {icon && <Ionicons name={icon} size={13} color={v.fg} />}
      <Text style={[s.text, { color: v.fg }]}>{label}</Text>
    </View>
  );
}

// Layout only — colours come from variants() above.
const s = StyleSheet.create({
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    // shape.pill is 20, the same value radius.chip held — no visual change.
    borderWidth: 1, borderRadius: shape.pill,
    paddingHorizontal: 9, paddingVertical: 4, alignSelf: 'flex-start',
  },
  // cardLabel is 11/800. This was 11/700, so the label gets slightly bolder —
  // the entire visible effect of migrating this component, across 33 screens.
  text: { fontSize: type.cardLabel.size, fontWeight: '800' },
});

export default StatusChip;
