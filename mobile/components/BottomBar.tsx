import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { palette, spacing } from '@/theme';

/** Keeps a screen's main action within thumb reach while the content scrolls. */
export function BottomBar({ children }: { children: React.ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  return <View style={[styles.bar, { paddingBottom: Math.max(bottom, spacing.sm) }]}>{children}</View>;
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.base,
    borderTopWidth: 1,
    borderTopColor: palette.border,
    backgroundColor: palette.background,
  },
});
