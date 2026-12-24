// The iOS native splash, restated for LaunchReveal's copy of it.
//
// These cannot be read from app.config.js at runtime (an image needs a static
// require), so splashConfig.test.ts fails if they drift from the
// expo-splash-screen settings there. A mismatch shows as the logo jumping when
// the native splash hands over.
export const SPLASH_BACKGROUND = '#07091A';
export const SPLASH_IMAGE_WIDTH = 260;
