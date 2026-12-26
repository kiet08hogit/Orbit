import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Tabs } from 'expo-router';
import { Compass, Layers, MessageCircle, User, Users } from 'lucide-react-native';
import { fontFamily, palette, radius, spacing } from '@/theme';
import { CountBadge } from '@/components/ui';
import { useUnreadChats } from '@/hooks/useUnreadChats';

const TABS = {
  home: { label: 'Home', Icon: Compass },
  community: { label: 'Community', Icon: Users },
  swipe: { label: 'Match', Icon: Layers },
  chat: { label: 'Chat', Icon: MessageCircle },
  profile: { label: 'You', Icon: User },
} as const;

const BAR_HEIGHT = 60;

/** Bottom padding that keeps the end of a tab's content above the bar. */
export function useTabBarSpace() {
  return BAR_HEIGHT + Math.max(useSafeAreaInsets().bottom, spacing.xs);
}

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

/**
 * Sliding-pill tab bar. Pattern from "Tab bar" by xevrion on 21st.dev (MIT),
 * rebuilt on Reanimated with labels always visible.
 */
export function TabBar({ state, emitter, navigateToTab }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const unread = useUnreadChats();
  const [width, setWidth] = useState(0);
  const cell = width / state.routes.length;
  const x = useSharedValue(0);

  useEffect(() => {
    const to = state.index * cell;
    x.value = reduceMotion ? to : withSpring(to, { damping: 30, stiffness: 300, mass: 0.8 });
  }, [state.index, cell, reduceMotion, x]);

  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <BlurView
      intensity={60}
      tint="dark"
      style={[styles.bar, { paddingBottom: Math.max(insets.bottom, spacing.xs) }]}
    >
      <View style={styles.row} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {cell > 0 ? <Animated.View style={[styles.pill, { width: cell }, pill]} /> : null}
        {state.routes.map((route, i) => {
          const tab = TABS[route.name as keyof typeof TABS];
          if (!tab) return null;
          const focused = state.index === i;
          const color = focused ? palette.foreground : palette.body;
          const badge = route.name === 'chat' ? unread : 0;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={badge > 0 ? `${tab.label}, ${badge} unread` : tab.label}
              accessibilityState={{ selected: focused }}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (focused || event.defaultPrevented) return;
                Haptics.selectionAsync().catch(() => {});
                navigateToTab(route.key);
              }}
              style={styles.tab}
            >
              <View>
                <tab.Icon
                  size={22}
                  color={color}
                  strokeWidth={focused ? 2 : 1.6}
                  fill={focused ? 'rgba(247, 247, 244, 0.22)' : 'transparent'}
                />
                {badge > 0 ? <CountBadge count={badge} style={styles.badge} /> : null}
              </View>
              <Text maxFontSizeMultiplier={1.1} numberOfLines={1} style={[styles.label, { color }]}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </BlurView>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.xs,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: palette.hairlineStrong,
  },
  row: { height: BAR_HEIGHT, flexDirection: 'row', alignItems: 'center' },
  pill: {
    position: 'absolute',
    top: 5,
    bottom: 3,
    borderRadius: radius.xl,
    backgroundColor: 'rgba(247, 247, 244, 0.08)',
  },
  tab: { flex: 1, height: BAR_HEIGHT, alignItems: 'center', justifyContent: 'center', gap: 3 },
  label: { fontFamily: fontFamily.bodyMedium, fontSize: 11, lineHeight: 14 },
  badge: { position: 'absolute', top: -7, left: 12 },
});
