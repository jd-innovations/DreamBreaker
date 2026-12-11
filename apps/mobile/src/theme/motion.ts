/**
 * Pickleball App Design System v1 - motion tokens.
 */
export const motion = {
  /**
   * Sign-in photo slow zoom (AuthBackground): scale 1 to `scale` over
   * `durationMs` (ease-in-out), back over the same time, looping. Skipped
   * under Reduce Motion. Added 2026-12-11.
   */
  authZoom: { durationMs: 20000, scale: 1.15 },
} as const;

export type MotionToken = keyof typeof motion;
