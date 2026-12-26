import React, { useEffect } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { palette, radius, spacing } from '@/theme';

export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (!reduceMotion) pulse.value = withRepeat(withTiming(0.5, { duration: 800 }), -1, true);
  }, [reduceMotion, pulse]);
  const animated = useAnimatedStyle(() => ({ opacity: pulse.value }));
  return <Animated.View style={[styles.block, style, animated]} />;
}

/** Placeholder for a list of rows with a leading image or avatar. */
export function SkeletonRows({ count = 6, round }: { count?: number; round?: boolean }) {
  return (
    <View accessibilityLabel="Loading" style={{ paddingHorizontal: spacing.base }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={styles.row}>
          <Skeleton style={round ? styles.avatar : styles.thumb} />
          <View style={{ flex: 1, gap: 8 }}>
            <Skeleton style={{ height: 14, width: '62%' }} />
            <Skeleton style={{ height: 12, width: '38%' }} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Placeholder for the two-column listing grid. */
export function SkeletonGrid({ count = 6 }: { count?: number }) {
  return (
    <View accessibilityLabel="Loading" style={styles.grid}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ width: '47.5%', gap: 8 }}>
          <Skeleton style={{ aspectRatio: 1, borderRadius: radius.lg }} />
          <Skeleton style={{ height: 14, width: '40%' }} />
          <Skeleton style={{ height: 12, width: '80%' }} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { backgroundColor: palette.secondary, borderRadius: radius.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  thumb: { width: 64, height: 64, borderRadius: radius.md },
  avatar: { width: 48, height: 48, borderRadius: 24 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.lg,
    paddingHorizontal: spacing.base,
  },
});
