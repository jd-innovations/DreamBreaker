/**
 * Colours that deliberately do NOT change with the theme, kept here so screens
 * hold no raw colour values (THEMING_PLAN.md: "colours live in the theme").
 *
 * - media*: text and panels over photos. A photo does not get lighter in light
 *   mode, so what sits on it stays the same.
 * - hero*: the navy greeting/credential card on Home. It is a brand surface,
 *   navy with gold in both themes.
 */
export const fixedColors = {
  // Over photos
  onMedia: '#FFFFFF',
  onMediaStrong: 'rgba(255,255,255,0.88)',
  onMediaSoft: 'rgba(255,255,255,0.8)',
  onMediaMuted: 'rgba(255,255,255,0.65)',
  mediaPanel: 'rgba(0,0,0,0.45)',
  mediaGradient: ['rgba(0,0,0,0.08)', 'rgba(0,0,0,0.72)'] as const,
  mediaButton: '#FFFFFF',
  onMediaButton: '#0A1228',
  mediaBadge: '#C9A84C',
  onMediaBadge: '#0A1228',

  // Navy hero card
  heroBg: '#0A1228',
  heroAccent: '#C9A84C',
  heroText: '#FFFFFF',
  heroTextSoft: 'rgba(255,255,255,0.85)',
  heroIcon: 'rgba(255,255,255,0.7)',
  heroTextMuted: 'rgba(255,255,255,0.6)',
  heroTextFaint: 'rgba(255,255,255,0.55)',
  heroIconFaint: 'rgba(255,255,255,0.5)',
  heroDotOff: 'rgba(255,255,255,0.25)',
  heroRingStrong: 'rgba(255,255,255,0.3)',
  heroRing: 'rgba(255,255,255,0.15)',
  heroFill: 'rgba(255,255,255,0.08)',
  heroFillSoft: 'rgba(255,255,255,0.07)',
  /** Light track of the completion ring on a navy card. */
  heroTrack: '#E0E8F5',

  /** Small navy logo chip over a card/photo. */
  logoChip: 'rgba(10,18,40,0.85)',

  /** Chat story bubbles: white icon on a brand colour. */
  storyTiles: {
    area: '#0A1228', games: '#2A7A4B', tournaments: '#C9A84C',
    partners: '#B07A5A', marketplace: '#3A6B9A', courts: '#1A3A5C',
  },

  // Status
  /** Online-presence dot (iOS system green). */
  online: '#34C759',
  /** Saved-heart coral. */
  heart: '#FF6B6B',
  /** Check or count on a green/red status fill. */
  onStatus: '#FFFFFF',
  /** Chat swipe actions. */
  swipeMute: '#E8A33D',
  swipeDelete: '#D64545',
  swipeArchive: '#A6ADBB',
} as const;

/** White at an alpha, for text and fills over photos or a fixed dark stage. */
export const whiteA = (alpha: number) => `rgba(255,255,255,${alpha})`;
/** Black at an alpha, for scrims over photos. */
export const blackA = (alpha: number) => `rgba(0,0,0,${alpha})`;

/**
 * Partner Finder is a full-screen photo stage, dark in both themes.
 */
export const finderStage = {
  background: '#111',
  noPhoto: '#111827',
  pass: '#FF4D4D',
  connect: '#34C759',
} as const;
