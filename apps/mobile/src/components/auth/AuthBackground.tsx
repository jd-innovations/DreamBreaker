import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { gradients, motion, useTheme } from '@/theme';
import { useReduceMotion } from '@/hooks/useReduceMotion';

const PHOTO = require('../../../assets/images/auth-bg.webp');
// Dark mode takes a little colour out of the photo: a grey layer blended in
// `saturation` mode, at this strength. mixBlendMode works on iOS, Android (new
// architecture) and web alike, where `filter: saturate()` is not on iOS.
const DARK_DESATURATE = 0.2;

function tintStyle(gradient: string): ViewStyle {
  // Same CSS string both ways; only the property name differs.
  return (Platform.OS === 'web'
    ? { backgroundImage: gradient }
    : { experimental_backgroundImage: gradient }) as ViewStyle;
}

/**
 * Full-screen photo behind every sign-in step, rendered once by the (auth)
 * group layout so it neither reloads nor restarts its zoom between steps.
 *
 * Phones pin the photo to the bottom so the court always shows; a window
 * wider than tall (desktop web) centres it instead, or only the ground would
 * be visible. The tint sits outside the zooming layer, so it stays still
 * while the photo moves. Decorative: hidden from screen readers.
 */
export function AuthBackground() {
  const { scheme } = useTheme();
  const { width, height } = useWindowDimensions();
  const wide = width > height;
  const reduceMotion = useReduceMotion();
  const zoom = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reduceMotion) {
      zoom.setValue(1);
      return;
    }
    const { durationMs, scale } = motion.authZoom;
    const easing = Easing.inOut(Easing.ease);
    const useNativeDriver = Platform.OS !== 'web';
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(zoom, { toValue: scale, duration: durationMs, easing, useNativeDriver }),
        Animated.timing(zoom, { toValue: 1, duration: durationMs, easing, useNativeDriver }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, zoom]);

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { transformOrigin: wide ? 'center' : 'bottom', transform: [{ scale: zoom }] },
        ]}
      >
        <Image
          source={PHOTO}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          contentPosition={wide ? 'center' : 'bottom'}
          accessible={false}
        />
      </Animated.View>
      {scheme === 'dark' && <View style={[StyleSheet.absoluteFill, s.desaturate]} />}
      <View style={[StyleSheet.absoluteFill, tintStyle(scheme === 'dark' ? gradients.authTintDark : gradients.authTintLight)]} />
    </View>
  );
}

const s = StyleSheet.create({
  desaturate: { backgroundColor: '#808080', opacity: DARK_DESATURATE, mixBlendMode: 'saturation' },
});
