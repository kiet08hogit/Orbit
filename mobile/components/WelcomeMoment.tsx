import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { fontFamily, palette, spacing } from '@/theme';

const EASE = Easing.bezier(0.22, 1, 0.36, 1);
const HOLD_MS = 1700;

/**
 * Plays once when someone goes from signed out to signed in, then fades away to
 * the screen behind it. A cold start with a saved session does not play it.
 */
export function WelcomeMoment({ isLoaded, isSignedIn }: { isLoaded: boolean; isSignedIn: boolean }) {
  const wasSignedIn = useRef<boolean | null>(null);
  const [visible, setVisible] = useState(false);

  useLayoutEffect(() => {
    if (!isLoaded) return;
    if (wasSignedIn.current === false && isSignedIn) setVisible(true);
    if (!isSignedIn) setVisible(false);
    wasSignedIn.current = isSignedIn;
  }, [isLoaded, isSignedIn]);

  return visible ? <Overlay onDone={() => setVisible(false)} /> : null;
}

function Overlay({ onDone }: { onDone: () => void }) {
  const reduceMotion = useReducedMotion();
  const logo = useSharedValue(0);
  const words = useSharedValue(0);
  const cover = useSharedValue(1);
  const rise = reduceMotion ? 0 : 14;

  // The words clear first so they never ghost over the screen underneath.
  const leave = (duration: number) => {
    logo.value = withTiming(0, { duration: 180 });
    words.value = withTiming(0, { duration: 180 });
    cover.value = withDelay(
      140,
      withTiming(0, { duration, easing: EASE }, (finished) => {
        if (finished) runOnJS(onDone)();
      }),
    );
  };

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility('Welcome to Orbit');
    logo.value = withDelay(80, withTiming(1, { duration: 600, easing: EASE }));
    words.value = withDelay(260, withTiming(1, { duration: 700, easing: EASE }));
    const timer = setTimeout(() => leave(450), HOLD_MS);
    return () => clearTimeout(timer);
    // Runs once per sign-in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const coverStyle = useAnimatedStyle(() => ({ opacity: cover.value }));
  const logoStyle = useAnimatedStyle(() => ({
    opacity: logo.value,
    transform: [{ scale: reduceMotion ? 1 : 0.92 + logo.value * 0.08 }],
  }));
  const wordStyle = useAnimatedStyle(() => ({
    opacity: words.value,
    transform: [{ translateY: (1 - words.value) * rise }],
  }));

  return (
    <Animated.View style={[styles.cover, coverStyle]}>
      <Pressable style={styles.center} onPress={() => leave(200)} accessibilityLabel="Welcome to Orbit. Continue">
        <Animated.View style={logoStyle}>
          <Image
            source={require('@/assets/images/landing/orbit-logo-transparent.png')}
            style={styles.logo}
            contentFit="contain"
          />
        </Animated.View>
        <Animated.Text style={[styles.title, wordStyle]}>Welcome to Orbit</Animated.Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  cover: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: palette.background,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  logo: { width: 104, height: 104 },
  title: {
    marginTop: spacing.xs,
    fontFamily: fontFamily.bodyMedium,
    fontSize: 38,
    lineHeight: 42,
    letterSpacing: -1.5,
    color: palette.foreground,
    textAlign: 'center',
  },
});
