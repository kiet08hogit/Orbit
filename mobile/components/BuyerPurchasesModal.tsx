import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { palette, spacing, type } from '@/theme';
import { EmptyState, LoadError, Sheet, SkeletonRows } from '@/components/ui';
import { MeetupCode } from '@/components/MeetupCode';
import { TransactionRow } from '@/components/TransactionRow';
import { transactionsApi } from '@/lib/api';
import type { Transaction } from '@/lib/types';

interface BuyerPurchasesModalProps {
  visible: boolean;
  onClose: () => void;
  sellerId: string | undefined;
  onReload?: () => void;
}

export function BuyerPurchasesModal({ visible, onClose, sellerId, onReload }: BuyerPurchasesModalProps) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [codes, setCodes] = useState<Record<string, string | null | 'failed'>>({});
  const loadGen = useRef(0);

  const fetchTransactions = useCallback(async () => {
    if (!visible) return;
    const gen = ++loadGen.current;
    if (!sellerId) {
      setTransactions([]);
      setFailed(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await transactionsApi.activeAsBuyer();
      if (gen !== loadGen.current) return;
      const filtered = data.filter((t) => t.sellerId === sellerId);
      setTransactions(filtered);
      setFailed(false);

      const nextCodes: Record<string, string | null | 'failed'> = {};
      await Promise.all(
        filtered.map(async (transaction) => {
          if (transaction.paymentMethod !== 'STRIPE' || transaction.orderStatus !== 'MEETING_STARTED') {
            nextCodes[transaction.id] = null;
            return;
          }
          try {
            const codeRes = await transactionsApi.activeMeetupCode(transaction.listingId, sellerId);
            nextCodes[transaction.id] = codeRes.activeCode?.code ?? null;
          } catch {
            nextCodes[transaction.id] = 'failed';
          }
        }),
      );
      if (gen !== loadGen.current) return;
      setCodes(nextCodes);
    } catch (e) {
      if (gen !== loadGen.current) return;
      console.warn('Failed to fetch buyer transactions', e);
      setFailed(true);
    } finally {
      if (gen === loadGen.current) setLoading(false);
    }
  }, [visible, sellerId]);

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions]);

  return (
    <Sheet visible={visible} onClose={onClose} title="Your purchases" detail="Active deals with this seller.">
      {loading ? (
        <SkeletonRows count={2} />
      ) : failed ? (
        <LoadError
          what="Purchases"
          onRetry={() => {
            onReload?.();
            void fetchTransactions();
          }}
        />
      ) : transactions.length === 0 ? (
        <EmptyState title="No active purchases" body="Reserve one of this seller's items and it shows up here." />
      ) : (
        <FlatList
          data={transactions}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          renderItem={({ item }) => {
            const note =
              item.orderStatus === 'COMPLETED_BY_SELLER'
                ? null
                : item.paymentMethod === 'DIRECT'
                  ? 'Pay the seller directly when you meet. They mark the item as sold.'
                  : item.orderStatus !== 'MEETING_STARTED'
                    ? 'Your six-digit code appears when the seller starts the meetup.'
                    : null;
            return (
              <View>
                <TransactionRow transaction={item} linked={false} />
                {item.paymentMethod === 'STRIPE' && item.orderStatus === 'MEETING_STARTED' ? (
                  <MeetupCode code={codes[item.id]} onRetry={() => void fetchTransactions()} />
                ) : null}
                {note ? <Text style={[type.body, styles.note]}>{note}</Text> : null}
              </View>
            );
          }}
        />
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.md, paddingBottom: spacing.xxl },
  separator: { height: 1, backgroundColor: palette.border },
  note: { color: palette.body, paddingBottom: spacing.base },
});
