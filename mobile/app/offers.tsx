import React, { useCallback, useRef, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/lib/auth-context';
import { palette, spacing } from '@/theme';
import { Screen, AppHeader, EmptyState, LoadError, Segmented, SkeletonRows } from '@/components/ui';
import { TransactionRow } from '@/components/TransactionRow';
import { transactionsApi } from '@/lib/api';
import type { Transaction } from '@/lib/types';

type TabKey = 'sent' | 'received' | 'meetups';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'sent', label: 'Sent' },
  { key: 'received', label: 'Received' },
  { key: 'meetups', label: 'Meetups' },
];

const EMPTY: Record<TabKey, { title: string; body: string }> = {
  sent: { title: 'Nothing reserved', body: 'Items you reserve show up here. Price offers are in Purchase history.' },
  received: { title: 'No reservations yet', body: 'When someone reserves one of your listings, it shows up here.' },
  meetups: { title: 'No meetups yet', body: 'A meetup appears here once an item is reserved.' },
};

function counterpartyLabel(tab: TabKey, item: Transaction, myOffers: Transaction[]): string {
  if (tab === 'received') {
    return `From ${item.buyer?.name ?? item.buyer?.username ?? 'a buyer'}`;
  }
  const buying = tab === 'sent' || myOffers.some((row) => row.id === item.id);
  if (buying) {
    return `From ${item.seller?.name ?? item.seller?.username ?? 'the seller'}`;
  }
  return `To ${item.buyer?.name ?? item.buyer?.username ?? 'the buyer'}`;
}

export default function OffersScreen() {
  const { isLoaded } = useAuth();
  const [tab, setTab] = useState<TabKey>('sent');
  const [data, setData] = useState<{
    my_offers: Transaction[];
    received_offers: Transaction[];
    meetups: Transaction[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const loadGen = useRef(0);

  const load = useCallback(() => {
    if (!isLoaded) return;
    const gen = ++loadGen.current;
    transactionsApi
      .offers()
      .then((result) => {
        if (gen !== loadGen.current) return;
        setData(result);
        setFailed(false);
      })
      .catch(() => {
        if (gen !== loadGen.current) return;
        setFailed(true);
      })
      .finally(() => {
        if (gen !== loadGen.current) return;
        setLoading(false);
      });
  }, [isLoaded]);

  useFocusEffect(load);

  const items =
    tab === 'sent'
      ? data?.my_offers ?? []
      : tab === 'received'
        ? data?.received_offers ?? []
        : data?.meetups ?? [];

  return (
    <Screen padded={false}>
      <AppHeader back title="Offers" />
      <View style={styles.tabs}>
        <Segmented options={TABS} value={tab} onChange={setTab} />
      </View>

      {!isLoaded || loading ? (
        <SkeletonRows />
      ) : failed ? (
        <LoadError what="Reservations" onRetry={load} />
      ) : items.length === 0 ? (
        <EmptyState title={EMPTY[tab].title} body={EMPTY[tab].body} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(t) => t.id}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          renderItem={({ item }) => (
            <TransactionRow
              transaction={item}
              counterpartyLabel={counterpartyLabel(tab, item, data?.my_offers ?? [])}
            />
          )}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: { padding: spacing.base },
  list: { paddingHorizontal: spacing.base, paddingBottom: spacing.xxl },
  separator: { height: 1, backgroundColor: palette.border },
});
