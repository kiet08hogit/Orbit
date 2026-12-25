import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { palette, spacing, type } from '@/theme';
import { Screen, AppHeader, EmptyState, Button, Card } from '@/components/ui';
import { TransactionRow } from '@/components/TransactionRow';
import { offersApi, transactionsApi } from '@/lib/api';
import type { Offer, Transaction } from '@/lib/types';

type TabKey = 'buying' | 'selling';

export default function PurchaseHistoryScreen() {
  const [tab, setTab] = useState<TabKey>('buying');
  const [data, setData] = useState<{ buying: Transaction[]; selling: Transaction[] } | null>(null);
  const [offers, setOffers] = useState<{ sent: Offer[]; received: Offer[] }>({ sent: [], received: [] });
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      transactionsApi.history(),
      offersApi.mySentOffers(),
      offersApi.myReceivedOffers(),
    ])
      .then(([history, sent, received]) => {
        setData(history);
        setOffers({ sent, received });
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const items = tab === 'buying' ? data?.buying ?? [] : data?.selling ?? [];
  const visibleOffers = (tab === 'buying' ? offers.sent : offers.received).filter(
    (offer) => offer.status === 'PENDING' || offer.status === 'ACCEPTED',
  );

  const actOnOffer = async (offerId: string, action: 'accept' | 'reject' | 'cancel') => {
    setActingId(offerId);
    try {
      if (action === 'cancel') await offersApi.cancel(offerId);
      else if (action === 'accept') await offersApi.accept(offerId);
      else await offersApi.reject(offerId);
      load();
    } catch (e) {
      Alert.alert('Could not update offer', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setActingId(null);
    }
  };

  return (
    <Screen padded={false}>
      <AppHeader back title="Purchase history" />
      <View style={styles.tabs}>
        {(['buying', 'selling'] as TabKey[]).map((t) => (
          <Pressable
            key={t}
            onPress={() => setTab(t)}
            style={[styles.tab, tab === t && styles.tabActive]}
          >
            <Text style={[type.button, { color: tab === t ? palette.background : palette.body }]}>
              {t === 'buying' ? 'Buying' : 'Selling'}
            </Text>
          </Pressable>
        ))}
      </View>

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={palette.foreground} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(t) => t.id}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            visibleOffers.length > 0 ? (
              <View style={{ marginBottom: spacing.base, gap: spacing.sm }}>
                <Text style={[type.captionUpper, { color: palette.muted }]}>OFFERS</Text>
                {visibleOffers.map((offer) => (
                  <Card key={offer.id} padded>
                    <Text style={[type.bodyStrong, { color: palette.foreground }]}>
                      {offer.listing?.title ?? 'Listing'}
                    </Text>
                    <Text style={[type.bodySm, { color: palette.body, marginTop: 2 }]}>
                      ${offer.price} · {offer.status}
                      {tab === 'selling'
                        ? ` · ${offer.buyer?.name ?? offer.buyer?.username ?? 'Buyer'}`
                        : ` · ${offer.seller?.name ?? offer.seller?.username ?? 'Seller'}`}
                    </Text>
                    {offer.status === 'PENDING' && tab === 'selling' ? (
                      <View style={styles.offerActions}>
                        <Button
                          label="Reject"
                          variant="secondary"
                          onPress={() => actOnOffer(offer.id, 'reject')}
                          loading={actingId === offer.id}
                          style={{ flex: 1 }}
                        />
                        <Button
                          label="Accept"
                          onPress={() => actOnOffer(offer.id, 'accept')}
                          loading={actingId === offer.id}
                          style={{ flex: 1 }}
                        />
                      </View>
                    ) : null}
                    {offer.status === 'PENDING' && tab === 'buying' ? (
                      <Button
                        label="Cancel offer"
                        variant="secondary"
                        onPress={() => actOnOffer(offer.id, 'cancel')}
                        loading={actingId === offer.id}
                        style={{ marginTop: spacing.sm }}
                      />
                    ) : null}
                    {offer.status === 'ACCEPTED' && tab === 'buying' ? (
                      <Text style={[type.bodySm, { color: palette.body, marginTop: spacing.sm }]}>
                        Offer accepted. Reserve the listing to pay this price.
                      </Text>
                    ) : null}
                  </Card>
                ))}
              </View>
            ) : null
          }
          ListEmptyComponent={
            visibleOffers.length === 0 ? (
              <EmptyState
                eyebrow="NO HISTORY"
                title={tab === 'buying' ? 'Nothing bought yet' : 'Nothing sold yet'}
                body="Completed and past transactions live here."
              />
            ) : null
          }
          ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
          renderItem={({ item }) => (
            <TransactionRow
              transaction={item}
              counterpartyLabel={
                tab === 'buying'
                  ? `Seller: ${item.seller?.name ?? item.seller?.username ?? '-'}`
                  : `Buyer: ${item.buyer?.name ?? item.buyer?.username ?? '-'}`
              }
            />
          )}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tabs: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: palette.hairline,
  },
  tab: {
    paddingHorizontal: spacing.base,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.hairlineStrong,
  },
  tabActive: {
    backgroundColor: palette.foreground,
    borderColor: palette.foreground,
  },
  list: { padding: spacing.base, paddingBottom: spacing.xxl },
  offerActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
});
