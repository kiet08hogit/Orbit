import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, FlatList, StyleSheet, View } from 'react-native';
import { palette, spacing } from '@/theme';
import { Button, EmptyState, LoadError, Sheet, SkeletonRows } from '@/components/ui';
import { MeetupCodeEntry } from '@/components/MeetupCode';
import { TransactionRow } from '@/components/TransactionRow';
import { transactionsApi } from '@/lib/api';
import type { Transaction } from '@/lib/types';

interface SellerVerificationModalProps {
  visible: boolean;
  onClose: () => void;
  buyerId: string | undefined;
  onReload?: () => void;
}

export function SellerVerificationModal({ visible, onClose, buyerId, onReload }: SellerVerificationModalProps) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [actionLoading, setActionLoading] = useState<Record<string, boolean>>({});
  const [codes, setCodes] = useState<Record<string, string>>({});
  const loadGen = useRef(0);

  const fetchTransactions = useCallback(async () => {
    if (!visible) return;
    const gen = ++loadGen.current;
    if (!buyerId) {
      setTransactions([]);
      setFailed(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await transactionsApi.activeAsSeller();
      if (gen !== loadGen.current) return;
      // Filter only transactions with this specific buyer
      const filtered = data.filter((t) => t.buyerId === buyerId);
      setTransactions(filtered);
      setFailed(false);
    } catch (e) {
      if (gen !== loadGen.current) return;
      console.warn('Failed to fetch seller transactions', e);
      setFailed(true);
    } finally {
      if (gen === loadGen.current) setLoading(false);
    }
  }, [visible, buyerId]);

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions]);

  const handleMarkAsSold = async (id: string) => {
    setActionLoading((prev) => ({ ...prev, [id]: true }));
    try {
      await transactionsApi.markAsSold(id);
      await fetchTransactions(); // Refresh
    } catch (e) {
      Alert.alert('Could not mark as sold', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setActionLoading((prev) => ({ ...prev, [id]: false }));
    }
  };

  const handleVerifyCode = async (id: string) => {
    const code = codes[id];
    if (!code || code.length !== 6) return;
    setActionLoading((prev) => ({ ...prev, [id]: true }));
    try {
      await transactionsApi.verifyMeetupCode(id, code);
      await fetchTransactions(); // Refresh
    } catch (e) {
      Alert.alert('Could not verify code', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setActionLoading((prev) => ({ ...prev, [id]: false }));
    }
  };

  const handleStartMeetup = async (listingId: string, buyerId: string, transactionId: string) => {
    setActionLoading((prev) => ({ ...prev, [transactionId]: true }));
    try {
      await transactionsApi.startMeetup(listingId, buyerId);
      await fetchTransactions();
    } catch (e) {
      Alert.alert('Could not start meetup', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setActionLoading((prev) => ({ ...prev, [transactionId]: false }));
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Meetups" detail="Active deals with this buyer.">
      {loading ? (
        <SkeletonRows count={2} />
      ) : failed ? (
        <LoadError
          what="Meetups"
          onRetry={() => {
            onReload?.();
            void fetchTransactions();
          }}
        />
      ) : transactions.length === 0 ? (
        <EmptyState title="No active meetups" body="When this buyer reserves an item, you run the meetup from here." />
      ) : (
        <FlatList
          data={transactions}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          automaticallyAdjustKeyboardInsets
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          renderItem={({ item }) => (
            <View>
              <TransactionRow transaction={item} linked={false} />
              {item.paymentMethod === 'DIRECT' && item.orderStatus !== 'COMPLETED_BY_SELLER' ? (
                <Button
                  label="Mark as sold"
                  onPress={() => handleMarkAsSold(item.id)}
                  loading={actionLoading[item.id]}
                  style={styles.action}
                />
              ) : null}
              {item.paymentMethod === 'STRIPE' &&
              (item.orderStatus === 'PENDING_MEETUP' || item.orderStatus === 'PAID_PENDING_MEETUP') ? (
                <Button
                  label="Start meetup"
                  onPress={() => handleStartMeetup(item.listingId, item.buyerId, item.id)}
                  loading={actionLoading[item.id]}
                  style={styles.action}
                />
              ) : null}
              {item.paymentMethod === 'STRIPE' && item.orderStatus === 'MEETING_STARTED' ? (
                <MeetupCodeEntry
                  value={codes[item.id] ?? ''}
                  onChange={(text) => setCodes((prev) => ({ ...prev, [item.id]: text }))}
                  onVerify={() => handleVerifyCode(item.id)}
                  loading={actionLoading[item.id]}
                />
              ) : null}
            </View>
          )}
        />
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.md, paddingBottom: spacing.xxl },
  separator: { height: 1, backgroundColor: palette.border },
  action: { marginBottom: spacing.base },
});
