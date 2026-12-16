/**
 * Semantic colour roles — the theme-aware layer of Design System v1.
 *
 * See THEMING_PLAN.md at the repo root for how these were derived and for the
 * decisions behind them. The short version:
 *
 * A role names a JOB, not a value. `colors.navy` says what a colour IS;
 * `roles.textPrimary` says what it is FOR. Only the second can flip between
 * themes — "navy" as a background is meaningless in dark mode.
 *
 * `colors` (theme/colors.ts) is NOT deprecated. It stays as the fixed palette:
 * the raw values these ramps are built from, plus the deliberately-fixed
 * surfaces (the `player*` credential family) that must not flip. New screen
 * code should reach for roles; fixed-by-design components keep using `colors`.
 *
 * Most dark values are not inventions. They come from `constants/Colors.ts`,
 * the app's own dark palette from before it went light, absorbed here when
 * that file was deleted.
 */

export type ThemeName = 'light' | 'dark';

export type ThemeRoles = {
  // Surfaces
  background: string;
  surface: string;
  surfaceElevated: string;
  /**
   * Home greeting card, the dark half of a two-tone block over the to-do list:
   * navy in light, a raised charcoal in dark (owner 2026-12-15).
   */
  heroBg: string;
  /** Track of the completion ring on the greeting card. */
  heroTrack: string;
  /**
   * Onboarding's warm neutral page (decision 3, 2026-12-15: owner kept it —
   * "it is a neutral experience"). Light is the existing #F8F5EF / #E7DED0;
   * dark is a warm charcoal so the flow stays warm-neutral in both themes.
   * Onboarding only — the rest of the app uses background/surface.
   */
  backgroundWarm: string;
  borderWarm: string;

  // Lines
  border: string;
  borderSubtle: string;
  /** Stronger outline: dashed to-do circles, empty checkboxes. */
  borderStrong: string;

  // Text
  textPrimary: string;
  /**
   * Paragraph text (decision 4, 2026-12-15). textSecondary #8A9DC0 is fine
   * for short labels but under the 4.5:1 floor on white for running copy;
   * onboarding's #39415A was the screens finding that out first.
   */
  textBody: string;
  textSecondary: string;
  textMuted: string;
  textInverse: string;

  /**
   * Links and informational badges (decision 2, 2026-12-15). Replaces the two
   * off-palette blues: #2563EB stays as the light value; iOS system blue
   * #007AFF is retired. Back/close chevrons are NOT info — they use
   * textPrimary.
   */
  info: string;
  infoBg: string;
  infoBorder: string;

  // Action
  primary: string;
  onPrimary: string;
  accent: string;
  onAccent: string;
  accentBg: string;
  accentBorder: string;
  /** Deep gold for icons on a light control (v1 `goldDeep`). */
  accentDeep: string;
  /** Gold accent text/icons on a `primary` fill: gold on navy in light, navy on gold in dark. */
  accentOnPrimary: string;
  /** Text/icon on a gold fill where light mode uses white: white on the light gold, navy on the brighter dark gold. */
  onGold: string;
  /** Solid pale-gold fill for a selected row or chip (v1 `goldLight`). */
  accentSurface: string;

  /** SoftButton's top-to-bottom fill (v1 `gradients.ctaSoft`). */
  softFillTop: string;
  softFillBottom: string;
  /** Grab handle on bottom sheets. */
  handle: string;
  /** shadowColor. Shadows barely read on a dark ground; black is the honest value there. */
  shadow: string;

  // Status
  success: string;
  successBg: string;
  /**
   * Border for a tinted status chip. Added 2026-09-04: `accent` had
   * `accentBorder` and the status family did not, so `community/[id]` invented
   * its own `greenBorder: '#BBF7D0'` locally — a solid Tailwind green-200 that
   * would glow on a dark ground. These are alpha-of-base at 0.35, matching
   * `accentBorder`, so they compose over either theme's surface.
   */
  successBorder: string;
  /** Green for text on a plain surface (prices, 'Active'): readable on white and on charcoal. */
  successText: string;
  danger: string;
  /** Text/icons on a solid `danger` fill (the offline banner). */
  onDanger: string;
  dangerBg: string;
  dangerBorder: string;
  warning: string;
  warningBg: string;
  warningBorder: string;

  // Overlays
  overlay: string;
  scrimMedia: string;
  scrimMediaStrong: string;
};

export const lightRoles: ThemeRoles = {
  background: '#F3F6FC',
  surface: '#FFFFFF',
  surfaceElevated: '#F0F4FA',
  heroBg: '#0A1228',
  heroTrack: '#E0E8F5',
  backgroundWarm: '#F8F5EF',
  borderWarm: '#E7DED0',

  border: '#E0E8F5',
  borderSubtle: '#F0F4FA',
  borderStrong: '#CBD5E1',

  textPrimary: '#0A1228',
  textBody: '#39415A',
  textSecondary: '#8A9DC0',
  textMuted: '#9AAABF',
  textInverse: '#FFFFFF',

  info: '#2563EB',
  infoBg: '#EFF6FF',
  infoBorder: 'rgba(37,99,235,0.35)',

  primary: '#0A1228',
  onPrimary: '#FFFFFF',
  accent: '#C9A84C',
  onAccent: '#0A1228',
  accentBg: 'rgba(201,168,76,0.12)',
  accentBorder: 'rgba(201,168,76,0.35)',
  accentDeep: '#7A6428',
  accentOnPrimary: '#C9A84C',
  onGold: '#FFFFFF',
  accentSurface: '#FDF6E7',

  softFillTop: '#FFFFFF',
  softFillBottom: '#F3F5F9',
  handle: '#B8C4D9',
  shadow: '#0A1228',

  success: '#22C55E',
  successBg: '#F0FDF4',
  successBorder: 'rgba(34,197,94,0.35)',
  successText: '#16A34A',
  danger: '#EF4444',
  onDanger: '#FFFFFF',
  dangerBg: '#FEF2F2',
  dangerBorder: 'rgba(239,68,68,0.35)',
  warning: '#CA8A04',
  warningBg: '#FEF9E7',
  warningBorder: 'rgba(202,138,4,0.35)',

  overlay: 'rgba(10,18,40,0.45)',
  scrimMedia: 'rgba(0,0,0,0.45)',
  scrimMediaStrong: 'rgba(10,18,40,0.72)',
};

export const darkRoles: ThemeRoles = {
  // Warm charcoal, not navy (owner 2026-12-15: "charcoal is better"). The navy
  // values came from the pre-light dark palette; this matches onboarding.
  background: '#14120E',
  surface: '#1E1B16',
  surfaceElevated: '#26221C',
  heroBg: '#2E2922',
  heroTrack: 'rgba(255,255,255,0.18)',
  // Proposed 2026-12-15, to be checked by eye on the onboarding pilot.
  backgroundWarm: '#14120E',
  borderWarm: '#2C2820',

  // Lifted from the old dark palette's #1C2B4A (1.41:1 against the ground).
  // Cards were dissolving into the page on the phase 2 pilot; this carries the
  // card edge at 1.61:1 without lifting every surface.
  border: '#332E25',
  borderSubtle: '#221F19',
  borderStrong: '#4A4336',

  textPrimary: '#F4F1EA',
  textBody: '#CFC9BE',
  textSecondary: '#A39E94',
  // Was #3D506E, inherited from the old dark palette — 2.21:1 on surface, well
  // under the 4.5:1 WCAG floor, and unreadable for listing metadata on the
  // phase 2 pilot. #6B80A6 is 4.52:1: the least change that passes, so muted
  // text still reads as muted.
  // Warm grey at ~4.9:1 on surface (was #6B80A6 on the navy ground).
  textMuted: '#8F897F',
  textInverse: '#0A1228',

  // #2563EB is too dark to read on the dark ground; blue-400 is.
  info: '#60A5FA',
  infoBg: 'rgba(96,165,250,0.12)',
  infoBorder: 'rgba(96,165,250,0.35)',

  // Decision 1 (2026-09-02): gold, not navy. Navy #0A1228 sits at ~1.6:1
  // against a dark ground — a primary CTA that reads as part of the page.
  primary: '#EAC96A',
  onPrimary: '#0A1228',
  // Gold brightens in dark for the same reason the old dark theme brightened
  // it: #C9A84C loses contrast against a dark ground.
  accent: '#EAC96A',
  onAccent: '#0A1228',
  accentBg: 'rgba(201,168,76,0.18)',
  accentBorder: 'rgba(201,168,76,0.35)',
  // Deep gold disappears on a dark control; a mid gold reads without
  // competing with the brighter accent.
  accentDeep: '#D9B95A',
  accentOnPrimary: '#0A1228',
  onGold: '#0A1228',
  accentSurface: 'rgba(234,201,106,0.14)',

  softFillTop: '#26221C',
  softFillBottom: '#1E1B16',
  handle: '#4A4336',
  shadow: '#000000',

  success: '#34D399',
  successBg: 'rgba(52,211,153,0.12)',
  successBorder: 'rgba(52,211,153,0.35)',
  successText: '#34D399',
  danger: '#EF4444',
  onDanger: '#FFFFFF',
  dangerBg: 'rgba(239,68,68,0.12)',
  dangerBorder: 'rgba(239,68,68,0.35)',
  warning: '#F59E0B',
  warningBg: 'rgba(245,158,11,0.12)',
  warningBorder: 'rgba(245,158,11,0.35)',

  overlay: 'rgba(20,18,14,0.85)',
  // Text over a photo needs a dark scrim in BOTH themes — the photo does not
  // get lighter when the app does. These roles deliberately do not flip.
  scrimMedia: 'rgba(0,0,0,0.45)',
  // Solid chip sitting ON media (a condition badge on a listing photo), as
  // opposed to a wash laid OVER it. Added during the Phase 2 marketplace pilot:
  // scrimMedia at 0.45 was too weak to carry small type on a bright photo.
  scrimMediaStrong: 'rgba(10,18,40,0.72)',
};

export const themes: Record<ThemeName, ThemeRoles> = {
  light: lightRoles,
  dark: darkRoles,
};

export type ThemeRole = keyof ThemeRoles;

/**
 * Per-person identity colours (avatars without a photo). Categorical data,
 * not a semantic role, so it lives beside the ramps rather than in them.
 * Decision 5 (2026-12-15): dark gets a brightened set with the same hues, in
 * the same order, so a person keeps "their" colour across themes. The light
 * set is AVATAR_COLORS from (tabs)/chat.tsx, which migrates onto this.
 */
export const avatarPalettes: Record<ThemeName, readonly string[]> = {
  light: ['#4A8C6F', '#3A6B9A', '#1A3A5C', '#B07A5A', '#2A7A4B', '#C9A84C'],
  dark:  ['#5FA886', '#5A8FC4', '#4A7AAE', '#C9926F', '#3FA066', '#EAC96A'],
};
