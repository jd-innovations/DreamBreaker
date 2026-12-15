/**
 * Pickleball App Design System v1 — theme barrel.
 *
 * Fixed palette (does not flip between themes):
 *   import { colors, typography, spacing, radius, iconCircle } from '@/theme';
 *
 * Theme-aware colour roles (light / dark / system) — see THEMING_PLAN.md:
 *   import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
 */
export { colors, quickActionTints, type QuickActionTint } from './colors';
export { typography, displayText, displayFontFamily } from './typography';
export { spacing } from './spacing';
export { radius, iconCircle } from './radius';
export { gradients } from './gradients';
export { motion } from './motion';

export { lightRoles, darkRoles, themes, avatarPalettes } from './roles';
export { fixedColors, whiteA, blackA, finderStage } from './fixed';
export {
  ThemeProvider,
  useTheme,
  useThemeRoles,
  useThemedStyles,
  THEME_MIGRATION_COMPLETE,
} from './ThemeProvider';

export type { ColorToken } from './colors';
export type { TypographyToken } from './typography';
export type { SpacingToken } from './spacing';
export type { RadiusToken } from './radius';
export type { GradientToken } from './gradients';
export type { MotionToken } from './motion';
export type { ThemeName, ThemeRole, ThemeRoles } from './roles';
export type { ThemeSetting } from './ThemeProvider';
