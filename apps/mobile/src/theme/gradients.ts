/**
 * Pickleball App Design System v1 - canonical gradient ramps.
 */
export const gradients = {
  appLight: ['#FFFFFF', '#FFFDF9', '#F9F6EE'],
  /** Soft button fill, top to bottom (SoftButton). Added 2026-09-30. */
  ctaSoft: ['#FFFFFF', '#F3F5F9'],
  /**
   * Tint over the sign-in photo (AuthBackground), one per theme. CSS strings,
   * not colour arrays: native renders them with React Native's own
   * `experimental_backgroundImage` (0.76+, new architecture) and web with
   * `backgroundImage`, so no gradient library sits on this path. Light is a
   * white wash that clears near the bottom, then a slight shade under the
   * white footer link; dark dims the whole photo. Added 2026-12-11.
   */
  authTintLight:
    'linear-gradient(to bottom, rgba(255,255,255,0.62) 0%, rgba(255,255,255,0.5) 50%, rgba(255,255,255,0.5) 74%, rgba(255,255,255,0) 88%, rgba(0,0,0,0.3) 100%)',
  authTintDark:
    'linear-gradient(to bottom, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.62) 55%, rgba(0,0,0,0.45) 75%, rgba(0,0,0,0.6) 100%)',
} as const;

export type GradientToken = keyof typeof gradients;
