import React from 'react';
import { Pressable, PressableProps, StyleProp, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface Props extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  /** Scale while held. Large surfaces want a value closer to 1. */
  scaleTo?: number;
}

/** Pressable that responds on touch-down and settles back without a bounce. */
export function Press({ style, scaleTo = 0.97, onPressIn, onPressOut, ...rest }: Props) {
  const reduceMotion = useReducedMotion();
  const held = useSharedValue(0);
  const animated = useAnimatedStyle(() => ({
    opacity: 1 - held.value * 0.18,
    transform: [{ scale: reduceMotion ? 1 : 1 - held.value * (1 - scaleTo) }],
  }));

  return (
    <AnimatedPressable
      accessibilityRole="button"
      {...rest}
      onPressIn={(e) => {
        held.value = withTiming(1, { duration: 90 });
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        held.value = withSpring(0, { damping: 30, stiffness: 320, mass: 0.8 });
        onPressOut?.(e);
      }}
      style={[style, animated]}
    />
  );
}
