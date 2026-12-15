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
  /** Page behind onboarding screens and their footer: white in light, the warm charcoal page in dark. */
  page: string;
  /** Inputs, cards and chips: white in light, a raised warm charcoal in dark (the app's navy surface clashed). */
  surface: string;
  /** Input, card and chip borders; also the disabled button fill. */
  border: string;
  /** Flash behind the all-set celebration: navy over cream, near-black over charcoal. */
  celebrationShade: string;
  /** Page gradient, top to bottom (Profile setup screen; was gradients.appLight). */
  pageGradient: readonly [string, string, string];
  /** Near-opaque frosted card (selected chips). */
  glassSolid: string;
  /** Selected court card. */
  glassBright: string;
  /** Selected option card, radius chip, dev exit pill. */
  glassHigh: string;
  /** Resting option card; also 0.74 (celebration icons), folded in. */
  glassSoft: string;
  /** Faint fill inside the empty radio. */
  glassFaint: string;
  /** Warm card border; #E4DED1 and #E9E1D5 folded in (1-4 RGB units). */
  line: string;
  /** Slider track. */
  lineStrong: string;
  /** Cool input / chip border. */
  lineCool: string;
  /** Radius rings. */
  sandLine: string;
  /** Radius spokes. */
  sandWash: string;
  /** Strong gold outline. */
  goldLine: string;
  /** Gold ring on celebration icons. */
  goldRing: string;
  /** Gold border on the radius bubble. */
  goldTint: string;
  /** Gold fill on the radius bubble. */
  goldWash: string;
  /** Icon/text on a gold fill: white on the light gold, navy on the brighter dark gold. */
  onGold: string;
  /** Subtitles and helper text. */
  textHint: string;
  /** Meta text, radio outlines, inactive tab. */
  textMeta: string;
  /** Court card meta. */
  textSlate: string;
  /** Field label on Your name. */
  textLabel: string;
  /** Preview card captions (Welcome to the court). */
  textGrey: string;
  /** Preview card body text. */
  textGreyStrong: string;
  /** Preview card borders; #E7EAF0 and #EEF1F5 folded in. */
  previewLine: string;
  /** Image placeholder and preview tab-bar border. */
  previewFill: string;
  /** Small grey chips; #F0F1F4 folded in. */
  previewChip: string;
  /** Game card fill. */
  previewGameBg: string;
  /** Game card border. */
  previewGameBorder: string;
  /** Recommendation accent. */
  purple: string;
  /** Recommendation label. */
  purpleText: string;
  /** Recommendation card fill. */
  purpleBg: string;
  /** Recommendation card border. */
  purpleBorder: string;
  /** Star badge fill. */
  purpleChip: string;
  /** All-set summary card. */
  infoCardBg: string;
  /** Text on photos and on red/green status fills. Same in both themes. */
  onMedia: string;
  /** Switch thumb. Same in both themes. */
  switchThumb: string;
  /** Darkening over the court photo. Same in both themes. */
  mediaShade: string;
  /** Text shadow on photos. Same in both themes. */
  mediaTextShadow: string;
  /** Google logo colour (brand). Same in both themes. */
  googleBlue: string;
  /** Celebration ball. Same in both themes. */
  neonPickle: string;
  /** Celebration ball rim. Same in both themes. */
  neonPickleRim: string;
  /** Holes on the celebration ball. Same in both themes. */
  neonPickleDot: string;
  /** Confetti. Same in both themes. */
  confettiGreen: string;
  /** Confetti. Same in both themes. */
  confettiYellow: string;
  /** Gold celebration icons. Same in both themes. */
  celebrationGold: string;
};

/** Colours that do not change with the theme (photos, brand, celebration). */
const fixed = {
  onMedia: '#FFFFFF',
  switchThumb: '#FFFFFF',
  mediaShade: 'rgba(0,0,0,0.22)',
  mediaTextShadow: 'rgba(0,0,0,0.28)',
  googleBlue: '#4285F4',
  neonPickle: '#B9FF00',
  neonPickleRim: '#6CCB00',
  neonPickleDot: 'rgba(1, 28, 46, 0.28)',
  confettiGreen: '#36C768',
  confettiYellow: '#F6C347',
  celebrationGold: '#C9A84C',
};

const light: OnboardingPalette = {
  glass: 'rgba(255,255,255,0.82)',
  glassStrong: 'rgba(255,255,255,0.86)',
  track: '#E8E3D9',
  marker: 'rgba(0,0,0,0.9)',
  markerRing: '#F4E6BC',
  page: '#FFFFFF',
  surface: '#FFFFFF',
  border: '#E0E8F5',
  celebrationShade: '#031225',
  pageGradient: ['#FFFFFF', '#FFFDF9', '#F9F6EE'],
  glassSolid: 'rgba(255,255,255,0.98)',
  glassBright: 'rgba(255,255,255,0.94)',
  glassHigh: 'rgba(255,255,255,0.9)',
  glassSoft: 'rgba(255,255,255,0.72)',
  glassFaint: 'rgba(255,255,255,0.38)',
  line: '#E5DED1',
  lineStrong: '#D6D1C7',
  lineCool: '#D8DEEA',
  sandLine: 'rgba(212,196,166,0.45)',
  sandWash: 'rgba(212,196,166,0.16)',
  goldLine: 'rgba(211,169,67,0.6)',
  goldRing: 'rgba(211,169,67,0.32)',
  goldTint: 'rgba(211,169,67,0.22)',
  goldWash: 'rgba(211,169,67,0.12)',
  onGold: '#FFFFFF',
  textHint: '#7F8AA3',
  textMeta: '#7C8494',
  textSlate: '#4C5262',
  textLabel: '#8190B4',
  textGrey: '#6B7280',
  textGreyStrong: '#4B5563',
  previewLine: '#EBEEF3',
  previewFill: '#E5E7EB',
  previewChip: '#EEF0F4',
  previewGameBg: '#F8FCFA',
  previewGameBorder: '#DDEAE6',
  purple: '#8B5CF6',
  purpleText: '#7A49CB',
  purpleBg: '#FBF7FF',
  purpleBorder: '#E0D0FA',
  purpleChip: '#F0E7FF',
  infoCardBg: '#FFF9E8',
  ...fixed,
};

const dark: OnboardingPalette = {
  glass: 'rgba(20,18,14,0.82)',
  glassStrong: 'rgba(20,18,14,0.88)',
  track: '#2C2820',
  marker: 'rgba(0,0,0,0.9)',
  markerRing: '#8C7840',
  page: '#14120E',
  surface: '#1E1B16',
  border: '#332E25',
  celebrationShade: '#050403',
  pageGradient: ['#14120E', '#16130F', '#1A1712'],
  glassSolid: 'rgba(20,18,14,0.96)',
  glassBright: 'rgba(20,18,14,0.92)',
  glassHigh: 'rgba(20,18,14,0.9)',
  glassSoft: 'rgba(20,18,14,0.72)',
  glassFaint: 'rgba(255,255,255,0.06)',
  line: '#2C2820',
  lineStrong: '#3A342A',
  lineCool: '#2E3A55',
  sandLine: 'rgba(212,196,166,0.22)',
  sandWash: 'rgba(212,196,166,0.08)',
  goldLine: 'rgba(234,201,106,0.6)',
  goldRing: 'rgba(234,201,106,0.32)',
  goldTint: 'rgba(234,201,106,0.22)',
  goldWash: 'rgba(234,201,106,0.12)',
  onGold: '#0A1228',
  textHint: '#8E97AE',
  textMeta: '#8C93A2',
  textSlate: '#B0B5C2',
  textLabel: '#8E9CC0',
  textGrey: '#9CA3AF',
  textGreyStrong: '#B4BAC6',
  previewLine: '#243459',
  previewFill: '#1A2440',
  previewChip: '#16203A',
  previewGameBg: 'rgba(34,197,94,0.08)',
  previewGameBorder: 'rgba(34,197,94,0.25)',
  purple: '#A78BFA',
  purpleText: '#B79CF5',
  purpleBg: 'rgba(139,92,246,0.10)',
  purpleBorder: 'rgba(139,92,246,0.35)',
  purpleChip: 'rgba(139,92,246,0.18)',
  infoCardBg: 'rgba(234,201,106,0.10)',
  ...fixed,
};

/**
 * The Welcome screen is the brand splash: navy with gold in both themes, so it
 * reads these fixed values instead of the theme.
 */
export const welcomeHero = {
  background: '#0A1228',
  shade: 'rgba(2, 9, 23, 0.24)',
  ring: 'rgba(246, 199, 102, 0.95)',
  gold: '#C9A84C',
  text: '#FFFFFF',
  onGold: '#0A1228',
  secondaryFill: '#FFFFFF',
  secondaryText: '#0A1228',
} as const;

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
