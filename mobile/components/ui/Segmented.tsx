import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { palette, radius, type } from '@/theme';

interface Props<T extends string> {
  options: readonly { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
}

/** Switches between a few views of the same screen. The thumb slides to the choice. */
export function Segmented<T extends string>({ options, value, onChange }: Props<T>) {
  const reduceMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.key === value));
  const cell = width / options.length;
  const x = useSharedValue(0);

  useEffect(() => {
    const to = index * cell;
    x.value = reduceMotion ? to : withSpring(to, { damping: 30, stiffness: 300, mass: 0.8 });
  }, [index, cell, reduceMotion, x]);

  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View style={styles.track}>
      <View style={styles.inner} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {cell > 0 ? <Animated.View style={[styles.thumb, { width: cell }, thumb]} /> : null}
        {options.map((o) => {
          const selected = o.key === value;
          return (
            <Pressable
              key={o.key}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              hitSlop={{ top: 4, bottom: 4 }}
              onPress={() => {
                if (selected) return;
                Haptics.selectionAsync().catch(() => {});
                onChange(o.key);
              }}
              style={styles.option}
            >
              <Text numberOfLines={1} style={[type.label, { color: selected ? palette.foreground : palette.body }]}>
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: 44,
    padding: 4,
    borderRadius: radius.pill,
    backgroundColor: palette.card,
  },
  inner: { flex: 1, flexDirection: 'row' },
  thumb: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: radius.pill,
    backgroundColor: palette.border,
  },
  option: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
