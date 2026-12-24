import { useEffect } from 'react';
import * as SplashScreen from 'expo-splash-screen';

// Android and web: no animation, just hide the native splash.
// The iOS zoom-through is in LaunchReveal.ios.tsx.
export function LaunchReveal({ ready }: { ready: boolean }) {
  useEffect(() => {
    // Fast Refresh can re-run this after the splash is already gone, which
    // throws harmlessly.
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  return null;
}
