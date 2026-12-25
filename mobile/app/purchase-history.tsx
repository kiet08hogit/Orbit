import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { palette, radius, spacing, type } from '@/theme';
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
  const [codes, setCodes] = useState<Record<string, string | null>>({});
  const [verifyCodes, setVerifyCodes] = useState<Record<string, string>>({});

  const load = useCallback(() => {
    setLoading(true);
    transactionsApi
      .history()
      .then(async (history) => {
        setData(history);
        const nextCodes: Record<string, string | null> = {};
        await Promise.all(
          history.buying.map(async (transaction) => {
            if (transaction.paymentMethod !== 'STRIPE' || transaction.orderStatus !== 'MEETING_STARTED') {
              return;
            }
            try {
              const codeRes = await transactionsApi.activeMeetupCode(transaction.listingId, transaction.sellerId);
              nextCodes[transaction.id] = codeRes.activeCode?.code ?? null;
            } catch {
              nextCodes[transaction.id] = null;
            }
          }),
        );
        setCodes(nextCodes);
      })
      .catch(() => setData({ buying: [], selling: [] }))
      .finally(() => setLoading(false));

    Promise.all([offersApi.mySentOffers(), offersApi.myReceivedOffers()])
      .then(([sent, received]) => setOffers({ sent, received }))
      .catch((e) => {
        setOffers({ sent: [], received: [] });
        Alert.alert('Could not load offers', e instanceof Error ? e.message : 'Try again.');
      });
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

  const startMeetup = async (transaction: Transaction) => {
    setActingId(transaction.id);
    try {
      await transactionsApi.startMeetup(transaction.listingId, transaction.buyerId);
      load();
    } catch (e) {
      Alert.alert('Could not start meetup', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setActingId(null);
    }
  };

  const verifyMeetup = async (transaction: Transaction) => {
    const code = verifyCodes[transaction.id];
    if (!code || code.length !== 6) return;
    setActingId(transaction.id);
    try {
      await transactionsApi.verifyMeetupCode(transaction.id, code);
      load();
    } catch (e) {
      Alert.alert('Could not verify code', e instanceof Error ? e.message : 'Try again.');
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
                {visibleOffers.map((offer) => {
                  const sellerName =
                    offer.listing?.seller?.name ??
                    offer.listing?.seller?.username ??
                    offer.seller?.name ??
                    offer.seller?.username;
                  return (
                  <Card key={offer.id} padded>
                    <Text style={[type.bodyStrong, { color: palette.foreground }]}>
                      {offer.listing?.title ?? 'Listing'}
                    </Text>
                    <Text style={[type.bodySm, { color: palette.body, marginTop: 2 }]}>
                      ${offer.price} · {offer.status}
                      {tab === 'selling'
                        ? ` · ${offer.buyer?.name ?? offer.buyer?.username ?? 'Buyer'}`
                        : sellerName
                          ? ` · ${sellerName}`
                          : ''}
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
                  );
                })}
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
            <View style={{ gap: spacing.sm }}>
              <TransactionRow
                transaction={item}
                counterpartyLabel={
                  tab === 'buying'
                    ? `Seller: ${item.seller?.name ?? item.seller?.username ?? '-'}`
                    : `Buyer: ${item.buyer?.name ?? item.buyer?.username ?? '-'}`
                }
              />
              {tab === 'selling' &&
              item.paymentMethod === 'STRIPE' &&
              (item.orderStatus === 'PENDING_MEETUP' || item.orderStatus === 'PAID_PENDING_MEETUP') ? (
                <Button
                  label="Start meetup"
                  onPress={() => startMeetup(item)}
                  loading={actingId === item.id}
                />
              ) : null}
              {tab === 'selling' && item.paymentMethod === 'STRIPE' && item.orderStatus === 'MEETING_STARTED' ? (
                <View style={styles.codeRow}>
                  <TextInput
                    style={styles.input}
                    placeholder="6-digit code"
                    placeholderTextColor={palette.muted}
                    keyboardType="number-pad"
                    maxLength={6}
                    value={verifyCodes[item.id] || ''}
                    onChangeText={(text) => setVerifyCodes((prev) => ({ ...prev, [item.id]: text }))}
                  />
                  <Button
                    label="Verify"
                    onPress={() => verifyMeetup(item)}
                    loading={actingId === item.id}
                    disabled={!verifyCodes[item.id] || verifyCodes[item.id].length !== 6}
                  />
                </View>
              ) : null}
              {tab === 'buying' && item.paymentMethod === 'STRIPE' && item.orderStatus === 'MEETING_STARTED' ? (
                <View style={styles.codeContainer}>
                  <Text style={[type.caption, { color: palette.muted, textAlign: 'center' }]}>
                    Show this 6-digit code to the seller:
                  </Text>
                  <Text style={styles.codeText}>{codes[item.id] || '------'}</Text>
                </View>
              ) : null}
            </View>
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
  codeRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  input: {
    flex: 1,
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.hairlineStrong,
    color: palette.foreground,
    paddingHorizontal: spacing.md,
    fontSize: 16,
  },
  codeContainer: {
    padding: spacing.sm,
    backgroundColor: palette.accent + '10',
    borderRadius: radius.md,
    alignItems: 'center',
  },
  codeText: {
    fontSize: 32,
    fontWeight: '900',
    color: palette.accent,
    letterSpacing: 8,
    marginTop: 4,
  },
});
