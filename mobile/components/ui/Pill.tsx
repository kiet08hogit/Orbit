import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { fontFamily, palette, radius, spacing } from '@/theme';
import { Press } from './Press';

interface Props {
  label: string;
  selected?: boolean;
  onPress: () => void;
}

/** Outlined filter chip from the landing page. White when selected. */
export function Pill({ label, selected, onPress }: Props) {
  return (
    <Press
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      accessibilityState={{ selected: !!selected }}
      style={[styles.chip, selected && styles.chipOn]}
    >
      <Text style={[styles.label, selected && styles.labelOn]}>{label}</Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 40,
    paddingHorizontal: spacing.base,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: palette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: palette.primary, borderColor: palette.primary },
  label: { fontFamily: fontFamily.body, fontSize: 14, color: palette.body },
  labelOn: { fontFamily: fontFamily.bodyMedium, color: palette.onAccent },
});
