import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fontFamily, palette, radius, spacing, type } from '@/theme';
import { Button, Input } from '@/components/ui';

/** The buyer's side: six digits, large enough to read across a table. */
export function MeetupCode({ code, onRetry }: { code?: string | null | 'failed'; onRetry?: () => void }) {
  if (code === 'failed') {
    return (
      <View style={styles.panel}>
        <Text style={[type.body, { color: palette.foreground }]}>Your code did not load</Text>
        <Button label="Try again" variant="outline" onPress={onRetry} style={{ marginTop: spacing.sm }} />
      </View>
    );
  }
  return (
    <View style={styles.panel}>
      <Text style={[type.body, { color: palette.body }]}>
        {code ? 'Show this code to the seller at the meetup' : 'Your code is not ready yet'}
      </Text>
      <Text
        style={[styles.code, !code && { color: palette.mutedForeground }]}
        accessibilityLabel={code ? code.split('').join(' ') : 'No code yet'}
      >
        {code ? `${code.slice(0, 3)} ${code.slice(3)}` : '••• •••'}
      </Text>
    </View>
  );
}

/** The seller's side: enter the buyer's six digits to release the payment. */
export function MeetupCodeEntry({
  value,
  onChange,
  onVerify,
  loading,
}: {
  value: string;
  onChange: (code: string) => void;
  onVerify: () => void;
  loading?: boolean;
}) {
  return (
    <View style={styles.entry}>
      <Input
        placeholder="6-digit code"
        accessibilityLabel="Buyer's 6-digit code"
        keyboardType="number-pad"
        maxLength={6}
        value={value}
        onChangeText={onChange}
        containerStyle={{ flex: 1 }}
      />
      <Button label="Verify" onPress={onVerify} loading={loading} disabled={value.length !== 6} />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    marginBottom: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.base,
    borderRadius: radius.lg,
    backgroundColor: palette.secondary,
    alignItems: 'center',
  },
  code: {
    marginTop: spacing.xs,
    fontFamily: fontFamily.monoMedium,
    fontSize: 38,
    lineHeight: 46,
    color: palette.foreground,
  },
  entry: { flexDirection: 'row', gap: spacing.xs, marginBottom: spacing.sm },
});
