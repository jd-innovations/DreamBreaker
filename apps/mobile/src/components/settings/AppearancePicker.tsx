import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles, type ThemeRoles, type ThemeSetting } from '@/theme';
import { radius as shape, text } from '@shared/tokens';

const OPTIONS: { value: ThemeSetting; label: string; icon: string }[] = [
  { value: 'light', label: 'Light', icon: 'sunny-outline' },
  { value: 'dark', label: 'Dark', icon: 'moon-outline' },
  { value: 'system', label: 'System', icon: 'phone-portrait-outline' },
];

/**
 * Light / Dark / System. Android only for now: iOS still lacks the native
 * dark setup (THEMING_PLAN.md), so account-settings renders this on Android.
 */
export function AppearancePicker() {
  const s = useThemedStyles(styles);
  const { roles: th, setting, setSetting } = useTheme();
  return (
    <View style={s.wrap}>
      <Text style={s.heading}>APPEARANCE</Text>
      <View style={s.row} accessibilityRole="radiogroup">
        {OPTIONS.map((o) => {
          const on = setting === o.value;
          return (
            <TouchableOpacity
              key={o.value}
              style={[s.option, on && s.optionOn]}
              activeOpacity={0.8}
              onPress={() => setSetting(o.value)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${o.label} appearance`}
            >
              <Ionicons name={o.icon as never} size={18} color={on ? th.onAccent : th.textPrimary} />
              <Text style={[s.label, on && s.labelOn]}>{o.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {setting === 'system' ? (
        <Text style={s.hint}>Matches your phone's dark mode setting.</Text>
      ) : null}
    </View>
  );
}

const styles = (th: ThemeRoles) => StyleSheet.create({
  wrap: {
    backgroundColor: th.surface,
    borderRadius: shape.panel,
    borderWidth: 1,
    borderColor: th.border,
    padding: 14,
    gap: 10,
  },
  heading: {
    fontSize: text.sectionLabel.size,
    fontWeight: '800',
    letterSpacing: text.sectionLabel.letterSpacing,
    color: th.textSecondary,
  },
  row: { flexDirection: 'row', gap: 8 },
  option: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: shape.panel,
    borderWidth: 1,
    borderColor: th.border,
  },
  optionOn: { backgroundColor: th.accent, borderColor: th.accent },
  label: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700' },
  labelOn: { color: th.onAccent },
  hint: { color: th.textSecondary, fontSize: 13 },
});
