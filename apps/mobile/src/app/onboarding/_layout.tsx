import { Stack, router } from 'expo-router';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { OnboardingProvider } from '@/lib/onboarding/state';
import { spacing } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { useOnboardingColors, useOnboardingStyles, type OnboardingColors } from '@/lib/onboarding/palette';


export default function OnboardingLayout() {
  const s = useOnboardingStyles(styles);
  return (
    <OnboardingProvider>
      <View style={s.root}>
        <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }} />
        {__DEV__ && <DevExitButton />}
      </View>
    </OnboardingProvider>
  );
}

function DevExitButton() {
  const s = useOnboardingStyles(styles);
  const { t } = useOnboardingColors();
  return (
    <TouchableOpacity
      style={s.devExit}
      activeOpacity={0.82}
      onPress={() => router.replace('/(tabs)')}
      hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }}
    >
      <Ionicons name="close" size={16} color={t.textPrimary} />
      <Text style={s.devExitText}>Exit</Text>
    </TouchableOpacity>
  );
}

const styles = ({ t, o }: OnboardingColors) => StyleSheet.create({
  root: {
    flex: 1,
  },
  devExit: {
    position: 'absolute',
    top: 54,
    right: spacing.lg,
    zIndex: 999,
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: shape.pill,
    backgroundColor: o.glassHigh,
    borderWidth: 1,
    borderColor: o.goldLine,
    paddingHorizontal: spacing.sm,
    shadowColor: t.shadow,
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  devExitText: {
    color: t.textPrimary,
    fontSize: text.chipValue.size,
    fontWeight: '800',
  },
});
