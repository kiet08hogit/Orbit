import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { palette, radius, spacing, type } from '@/theme';

interface RowProps {
  label: string;
  detail?: string;
  icon?: React.ReactNode;
  badge?: number;
  trailing?: React.ReactNode;
  destructive?: boolean;
  onPress?: () => void;
}

/** One line in a hairline-divided group. Put rows inside `ListGroup`. */
export function ListRow({ label, detail, icon, badge = 0, trailing, destructive, onPress }: RowProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={badge > 0 ? `${label}, ${badge} new` : undefined}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {icon ? <View style={styles.icon}>{icon}</View> : null}
      <View style={styles.copy}>
        <Text style={[type.titleSm, { color: destructive ? palette.error : palette.foreground }]}>{label}</Text>
        {detail ? <Text style={[type.bodySm, styles.detail]}>{detail}</Text> : null}
      </View>
      {badge > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
        </View>
      ) : null}
      {trailing !== undefined ? (
        trailing
      ) : onPress && !destructive ? (
        <ChevronRight color={palette.mutedForeground} size={18} strokeWidth={1.6} />
      ) : null}
    </Pressable>
  );
}

export function ListGroup({ title, children }: { title?: string; children: React.ReactNode }) {
  const rows = React.Children.toArray(children);
  return (
    <View>
      {title ? <Text style={[type.label, styles.title]}>{title}</Text> : null}
      <View style={styles.group}>
        {rows.map((row, i) => (
          <View key={i} style={i > 0 && styles.divided}>
            {row}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { color: palette.body, marginBottom: spacing.xs },
  group: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: palette.border },
  divided: { borderTopWidth: 1, borderTopColor: palette.border },
  row: {
    minHeight: 56,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  pressed: { opacity: 0.6 },
  icon: { width: 24, alignItems: 'center' },
  copy: { flex: 1 },
  detail: { color: palette.body, marginTop: 2 },
  badge: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: radius.pill,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: type.label.fontFamily, fontSize: 12, color: palette.onAccent },
});
