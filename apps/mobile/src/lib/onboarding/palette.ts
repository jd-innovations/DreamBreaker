import { useMemo } from 'react';
import { useTheme, type ThemeName, type ThemeRoles } from '@/theme';

/**
 * Onboarding's own colours, on top of the app theme roles.
 *
 * Onboarding is a sanctioned warm-neutral sub-theme (THEMING_PLAN.md decision
 * 3, owner 2026-12-15: "it is a neutral experience"). Its cream page and warm
 * borders are app roles (`backgroundWarm`, `borderWarm`); the frosted cards,
 * progress track and the rest live here, named by job, so the onboarding
 * screens hold no raw colour values.
 *
 * Light values are exactly what the screens used before, so light mode does
 * not change. Dark values are proposals, to be checked by eye on the phone.
 */
export type OnboardingPalette = {
  /** Frosted card over the cream page (was rgba(255,255,255,0.82)). */
  glass: string;
  /** Slightly more opaque frosted card (was rgba(255,255,255,0.86)). */
  glassStrong: string;
  /** Progress-bar track (was #E8E3D9). */
  track: string;
  /** Round marker riding the progress bar: near-black in both themes. */
  marker: string;
  /** Pale-gold ring around the marker (was #F4E6BC). */
  markerRing: string;
};

const light: OnboardingPalette = {
  glass: 'rgba(255,255,255,0.82)',
  glassStrong: 'rgba(255,255,255,0.86)',
  track: '#E8E3D9',
  marker: 'rgba(0,0,0,0.9)',
  markerRing: '#F4E6BC',
};

const dark: OnboardingPalette = {
  glass: 'rgba(20,18,14,0.82)',
  glassStrong: 'rgba(20,18,14,0.88)',
  track: '#2C2820',
  marker: 'rgba(0,0,0,0.9)',
  markerRing: '#8C7840',
};

export const onboardingPalettes: Record<ThemeName, OnboardingPalette> = { light, dark };

export type OnboardingColors = { t: ThemeRoles; o: OnboardingPalette };

/** Theme roles plus onboarding's extras, for the current theme. */
export function useOnboardingColors(): OnboardingColors {
  const { roles, scheme } = useTheme();
  return useMemo(() => ({ t: roles, o: onboardingPalettes[scheme] }), [roles, scheme]);
}

/**
 * Like useThemedStyles, with onboarding's extras. Define the factory at module
 * scope so the memo holds.
 */
export function useOnboardingStyles<T>(factory: (c: OnboardingColors) => T): T {
  const c = useOnboardingColors();
  return useMemo(() => factory(c), [c, factory]);
}
