import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { palette, radius, spacing, type } from '@/theme';
import { Press } from '@/components/ui';
import { ListingPhoto } from '@/components/ListingCard';
import { formatPrice, formatRelative } from '@/lib/format';
import type { Transaction } from '@/lib/types';

const STATUS_LABEL: Record<string, string> = {
  PENDING_PAYMENT: 'Awaiting payment',
  PENDING_MEETUP: 'Meetup pending',
  PAID_PENDING_MEETUP: 'Paid, meetup pending',
  MEETING_STARTED: 'Meetup in progress',
  MEETUP_CONFIRMED: 'Meetup confirmed',
  COMPLETED_BY_SELLER: 'Marked sold',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  REFUNDED: 'Refunded',
  DISPUTED: 'Disputed',
  EXPIRED: 'Expired',
  DECLINED: 'Declined',
};

/** Closed deals read quieter than ones that still need something. */
const CLOSED = ['COMPLETED', 'COMPLETED_BY_SELLER', 'CANCELLED', 'REFUNDED', 'EXPIRED', 'DECLINED'];

interface Props {
  transaction: Transaction;
  counterpartyLabel?: string;
  /** Off inside sheets, where opening a listing would leave the sheet on top. */
  linked?: boolean;
}

export function TransactionRow({ transaction, counterpartyLabel, linked = true }: Props) {
  const router = useRouter();
  const listing = transaction.listing;
  const status = STATUS_LABEL[transaction.orderStatus] ?? transaction.orderStatus;
  const price = formatPrice(transaction.amount / 100);

  return (
    <Press
      scaleTo={0.99}
      disabled={!linked || !listing}
      accessibilityLabel={`${listing?.title ?? 'Listing'}, ${price}, ${status}`}
      onPress={() => listing && router.push(`/listings/${listing.id}` as any)}
      style={styles.row}
    >
      <ListingPhoto url={listing?.images?.[0]?.url} style={styles.photo} />
      <View style={{ flex: 1 }}>
        <View style={styles.top}>
          <Text style={[type.titleSm, styles.title]} numberOfLines={1}>
            {listing?.title ?? 'Listing'}
          </Text>
          <Text style={[type.titleSm, styles.price]}>{price}</Text>
        </View>
        <Text
          style={[
            type.body,
            { color: CLOSED.includes(transaction.orderStatus) ? palette.body : palette.foreground },
          ]}
        >
          {status}
        </Text>
        <Text style={[type.bodySm, styles.meta]} numberOfLines={1}>
          {[counterpartyLabel, formatRelative(transaction.updatedAt)].filter(Boolean).join(' · ')}
        </Text>
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.base, paddingVertical: spacing.sm },
  photo: { width: 72, height: 72, borderRadius: radius.md },
  top: { flexDirection: 'row', gap: spacing.sm },
  title: { flex: 1, color: palette.foreground },
  price: { color: palette.foreground, fontVariant: ['tabular-nums'] },
  meta: { color: palette.mutedForeground, marginTop: 2 },
});
