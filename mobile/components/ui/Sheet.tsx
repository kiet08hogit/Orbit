import React from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { X } from 'lucide-react-native';
import { palette, spacing, type } from '@/theme';
import { IconButton } from './IconButton';

interface Props {
  visible: boolean;
  title: string;
  detail?: string;
  /** Main action, kept in reach when the keyboard is up. */
  action?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}

/** Native page sheet. Drag it down or use the close button to dismiss. */
export function Sheet({ visible, title, detail, action, onClose, children }: Props) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.sheet}>
        <View style={styles.head}>
          <View style={styles.titles}>
            <Text accessibilityRole="header" style={[type.displaySm, { color: palette.foreground }]}>
              {title}
            </Text>
            {detail ? <Text style={[type.body, styles.detail]}>{detail}</Text> : null}
          </View>
          {action ? <View style={styles.action}>{action}</View> : null}
          <IconButton label="Close" onPress={onClose}>
            <X color={palette.body} size={22} strokeWidth={1.7} />
          </IconButton>
        </View>
        {children}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: palette.card },
  head: {
    minHeight: 68,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingTop: spacing.base,
    paddingBottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  // Centres the first title line on the 44pt close button.
  titles: { flex: 1, paddingTop: 9 },
  action: { minHeight: 44, justifyContent: 'center', marginRight: spacing.xs },
  detail: { color: palette.body, marginTop: 2 },
});
