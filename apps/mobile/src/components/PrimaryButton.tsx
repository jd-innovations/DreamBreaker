import React from 'react';
import {
  Text, StyleSheet, TouchableOpacity, ViewStyle, TextStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text as type } from '@shared/tokens';

/**
 * PrimaryButton — the single canonical primary call-to-action, radius 10
 * (shape.cta). Theme roles: `primary` fill with `onPrimary` text — navy/white
 * in light, gold/navy in dark (THEMING_PLAN.md decision 1).
 */
export function PrimaryButton({
  label, onPress, icon, disabled, style, textStyle,
}: {
  label: string;
  onPress?: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
}) {
  const s = useThemedStyles(styles);
  const { roles: t } = useTheme();
  return (
    <TouchableOpacity
      style={[s.btn, disabled && s.disabled, style]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.88}
    >
      {icon && <Ionicons name={icon} size={18} color={t.onPrimary} />}
      <Text style={[s.text, textStyle]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = (t: ThemeRoles) => StyleSheet.create({
  btn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: t.primary, borderRadius: shape.cta,
    paddingHorizontal: 24, paddingVertical: 15,
  },
  disabled: { opacity: 0.5 },
  text: { color: t.onPrimary, fontSize: type.actionLarge.size, fontWeight: '800' },
});

export default PrimaryButton;
