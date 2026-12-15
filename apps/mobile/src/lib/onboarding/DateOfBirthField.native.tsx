import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { spacing } from '@/theme';
import { useOnboardingColors, useOnboardingStyles, type OnboardingColors } from './palette';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import type { DateOfBirthFieldProps } from './DateOfBirthField.types';
import { parseISODateLocal, toISODateLocal } from './dobDate';


const DEFAULT_DATE = new Date(new Date().getFullYear() - 25, 0, 1);

function fmtDate(d: Date): string {
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

export function DateOfBirthField({ value, onChange, maxDate }: DateOfBirthFieldProps) {
  const s = useOnboardingStyles(styles);
  const { t } = useOnboardingColors();
  const [pickerOpen, setPickerOpen] = useState(false);
  const valueDate = parseISODateLocal(value);
  const [tempDate, setTempDate] = useState(valueDate ?? DEFAULT_DATE);

  return (
    <View>
      <TouchableOpacity style={s.field} activeOpacity={0.8} onPress={() => setPickerOpen(v => !v)}>
        <Ionicons name="calendar-outline" size={18} color={t.textSecondary} />
        <Text style={[s.fieldText, !valueDate && s.fieldPlaceholder]}>
          {valueDate ? fmtDate(valueDate) : 'MM / DD / YYYY'}
        </Text>
        <Ionicons name={pickerOpen ? 'chevron-up' : 'chevron-down'} size={16} color={t.textSecondary} />
      </TouchableOpacity>

      {pickerOpen && (
        <DateTimePicker
          value={tempDate}
          mode="date"
          display="spinner"
          maximumDate={maxDate ?? new Date()}
          textColor={t.textPrimary}
          onChange={(_, d) => {
            if (d) {
              setTempDate(d);
              onChange(toISODateLocal(d));
            }
          }}
          style={{ marginTop: spacing.sm }}
        />
      )}
    </View>
  );
}

const styles = ({ t, o }: OnboardingColors) => StyleSheet.create({
  field: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    borderWidth: 1.5, borderColor: o.border, borderRadius: shape.cta,
    paddingHorizontal: spacing.lg, paddingVertical: 14, backgroundColor: o.surface,
  },
  fieldText: { flex: 1, fontSize: text.body.size, color: t.textPrimary, fontWeight: '500' },
  fieldPlaceholder: { color: t.textSecondary, fontWeight: '400' },
});
