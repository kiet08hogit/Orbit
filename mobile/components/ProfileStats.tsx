import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { palette, spacing, type } from '@/theme';

/** A plain row of counts under a profile header. */
export function ProfileStats({ items }: { items: { label: string; value: string | number }[] }) {
  return (
    <View style={styles.row}>
      {items.map((item) => (
        <View key={item.label} style={styles.cell} accessible accessibilityLabel={`${item.value} ${item.label}`}>
          <Text style={[type.displaySm, { color: palette.foreground, fontVariant: ['tabular-nums'] }]}>
            {item.value}
          </Text>
          <Text style={[type.bodySm, { color: palette.body, marginTop: 1 }]}>{item.label}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignSelf: 'stretch', gap: spacing.base },
  cell: { flex: 1 },
});
