import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fontFamily, palette, radius } from '@/theme';
import { Press } from './Press';

interface Props {
  label: string;
  onPress: () => void;
  badge?: number;
  children: React.ReactNode;
}

/** 44pt icon target for headers, with an optional unread count. */
export function IconButton({ label, onPress, badge = 0, children }: Props) {
  return (
    <Press
      onPress={onPress}
      scaleTo={0.9}
      accessibilityLabel={badge > 0 ? `${label}, ${badge} new` : label}
      style={styles.target}
    >
      {children}
      {badge > 0 ? <CountBadge count={badge} style={styles.badge} /> : null}
    </Press>
  );
}

export function CountBadge({ count, style }: { count: number; style?: object }) {
  return (
    <View style={[styles.count, style]}>
      <Text allowFontScaling={false} style={styles.countText}>{count > 9 ? '9+' : count}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  target: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 4, right: 2 },
  count: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: radius.pill,
    backgroundColor: palette.primary,
    borderWidth: 2,
    borderColor: palette.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { fontFamily: fontFamily.bodySemi, fontSize: 11, lineHeight: 13, color: palette.onAccent },
});
