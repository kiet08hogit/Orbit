import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { palette, spacing, type } from '@/theme';
import { Button } from './Button';

interface Props {
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
}

/** Says what belongs here and offers the way to fill it. */
export function EmptyState({ title, body, actionLabel, onAction, icon }: Props) {
  return (
    <View style={styles.wrap}>
      {icon ? <View style={styles.icon}>{icon}</View> : null}
      <Text style={[type.displaySm, styles.title]}>{title}</Text>
      {body ? <Text style={[type.body, styles.body]}>{body}</Text> : null}
      {actionLabel ? <Button label={actionLabel} onPress={onAction} style={styles.action} /> : null}
    </View>
  );
}

/** For a request that failed, so it never reads as "you have nothing here". */
export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <EmptyState
      title={`${what} did not load`}
      body="Check your connection, then try again."
      actionLabel="Try again"
      onAction={onRetry}
    />
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.xxl,
  },
  icon: { marginBottom: spacing.base },
  title: { color: palette.foreground, textAlign: 'center' },
  body: { color: palette.body, textAlign: 'center', marginTop: spacing.xs, maxWidth: 300 },
  action: { marginTop: spacing.lg },
});
