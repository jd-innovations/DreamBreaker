import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { SPLASH_BACKGROUND, SPLASH_IMAGE_WIDTH } from '@/lib/launch/splashConfig';

const LOGO = require('../../../assets/images/pickleballapp-logo-light.png');

const SQUEEZE_END = 150;
const DISSOLVE_START = 500;
const ZOOM_END = 700;
const TOTAL = 850;
const REDUCED_FADE = 350;

/** Continue without the logo's load event after this long. */
const LOGO_WAIT_MS = 500;
/** Unmount this long after the animation should have ended, if it never says so. */
const FINISH_GRACE_MS = 1000;

// Module scope, so a remounted root cannot play it twice in one launch.
let played = false;

type Segment = {
  start: number; end: number; from: number; to: number; easing: (t: number) => number;
};

/**
 * Samples eased segments into a linear interpolation over the 0-850ms clock.
 *
 * One native-driven clock rather than Animated.sequence/delay: those start each
 * step from JS, and JS is busiest exactly now, so a late step would stutter.
 * Native interpolation has no easing of its own, hence the sampling.
 */
function timeline(clock: Animated.Value, segments: Segment[]) {
  const STEPS = 16;
  const inputRange: number[] = [];
  const outputRange: number[] = [];
  segments.forEach(({ start, end, from, to, easing }, index) => {
    // A segment's first point repeats the previous one's last when they touch.
    for (let i = index === 0 ? 0 : 1; i <= STEPS; i++) {
      const t = i / STEPS;
      inputRange.push(start + (end - start) * t);
      outputRange.push(from + (to - from) * easing(t));
    }
  });
  return clock.interpolate({ inputRange, outputRange, extrapolate: 'clamp' });
}

function createAnimation() {
  const clock = new Animated.Value(0);
  const fade = new Animated.Value(1);
  return {
    clock,
    fade,
    logoScale: timeline(clock, [
      { start: 0, end: SQUEEZE_END, from: 1, to: 0.86, easing: Easing.inOut(Easing.quad) },
      { start: SQUEEZE_END, end: ZOOM_END, from: 0.86, to: 9, easing: Easing.in(Easing.cubic) },
    ]),
    logoOpacity: timeline(clock, [
      { start: SQUEEZE_END, end: ZOOM_END, from: 1, to: 0, easing: Easing.in(Easing.quad) },
    ]),
    overlayOpacity: Animated.multiply(fade, timeline(clock, [
      { start: DISSOLVE_START, end: TOTAL, from: 1, to: 0, easing: Easing.out(Easing.quad) },
    ])),
  };
}

const nextFrame = () => new Promise<void>(resolve => { requestAnimationFrame(() => resolve()); });

function readReduceMotion(): Promise<boolean> {
  return Promise.race([
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false),
    new Promise<boolean>(resolve => { setTimeout(() => resolve(false), 200); }),
  ]);
}

/**
 * An exact copy of the native splash that takes over from it, then zooms
 * through to the app. Render it last in the root layout.
 *
 * The native splash is the same in light and dark mode, so this is too.
 */
export function LaunchReveal({ ready }: { ready: boolean }) {
  const [phase, setPhase] = useState<'waiting' | 'revealing' | 'done'>(played ? 'done' : 'waiting');
  const [logoSettled, setLogoSettled] = useState(false);
  const [animation] = useState(createAnimation);

  useEffect(() => {
    const timer = setTimeout(() => setLogoSettled(true), LOGO_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready || !logoSettled || played) return;
    played = true;

    // No cleanup on purpose: once started this runs to the end, whatever
    // re-renders, so nothing can cancel it and strand the overlay.
    (async () => {
      const reduceMotion = await readReduceMotion();
      // Loaded is not yet painted; give the copy a frame to reach the screen.
      await nextFrame();
      await nextFrame();
      try {
        SplashScreen.setOptions({ fade: false });
        await SplashScreen.hideAsync();
      } catch {
        // Already hidden (Fast Refresh). Still run the reveal.
      }

      setPhase('revealing');
      const run = reduceMotion
        ? Animated.timing(animation.fade, { toValue: 0, duration: REDUCED_FADE, useNativeDriver: true })
        : Animated.timing(animation.clock, {
          toValue: TOTAL, duration: TOTAL, easing: Easing.linear, useNativeDriver: true,
        });
      setTimeout(() => setPhase('done'), (reduceMotion ? REDUCED_FADE : TOTAL) + FINISH_GRACE_MS);
      run.start(() => setPhase('done'));
    })();
  }, [ready, logoSettled, animation]);

  if (phase === 'done') return null;

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, s.overlay, { opacity: animation.overlayOpacity }]}
      pointerEvents={phase === 'waiting' ? 'auto' : 'none'}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.Image
        source={LOGO}
        resizeMode="contain"
        onLoadEnd={() => setLogoSettled(true)}
        style={[s.logo, { opacity: animation.logoOpacity, transform: [{ scale: animation.logoScale }] }]}
      />
    </Animated.View>
  );
}

const s = StyleSheet.create({
  overlay: {
    backgroundColor: SPLASH_BACKGROUND,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Square, like the native splash's image view; `contain` centres the wordmark.
  logo: { width: SPLASH_IMAGE_WIDTH, height: SPLASH_IMAGE_WIDTH },
});
