import React, { useCallback, useRef, useState } from 'react';
import { Alert, FlatList, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '@/lib/auth-context';
import { palette, spacing, type } from '@/theme';
import { Screen, AppHeader, EmptyState, LoadError, Button, Segmented, SkeletonRows } from '@/components/ui';
import { ListingPhoto } from '@/components/ListingCard';
import { MeetupCode, MeetupCodeEntry } from '@/components/MeetupCode';
import { TransactionRow } from '@/components/TransactionRow';
import { offersApi, transactionsApi } from '@/lib/api';
import { formatPrice } from '@/lib/format';
import type { Offer, Transaction } from '@/lib/types';

type TabKey = 'buying' | 'selling';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'buying', label: 'Buying' },
  { key: 'selling', label: 'Selling' },
];

export default function PurchaseHistoryScreen() {
  const router = useRouter();
  const { isLoaded } = useAuth();
  const [tab, setTab] = useState<TabKey>('buying');
  const [data, setData] = useState<{ buying: Transaction[]; selling: Transaction[] } | null>(null);
  const [offers, setOffers] = useState<{ sent: Offer[]; received: Offer[] }>({ sent: [], received: [] });
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [offersFailed, setOffersFailed] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);
  const [codes, setCodes] = useState<Record<string, string | null>>({});
  const [verifyCodes, setVerifyCodes] = useState<Record<string, string>>({});
  const loadGen = useRef(0);

  const load = useCallback(() => {
    if (!isLoaded) return;
    const gen = ++loadGen.current;
    const current = () => gen === loadGen.current;
    setLoading(true);
    const historyLoad = transactionsApi
      .history()
      .then(async (history) => {
        if (!current()) return;
        setData(history);
        setFailed(false);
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
              nextCodes[transaction.id] = 'failed';
            }
          }),
        );
        if (!current()) return;
        setCodes(nextCodes);
      })
      .catch(() => {
        if (!current()) return;
        setData({ buying: [], selling: [] });
        setFailed(true);
      });

    const offersLoad = Promise.all([offersApi.mySentOffers(), offersApi.myReceivedOffers()])
      .then(([sent, received]) => {
        if (!current()) return;
        setOffers({ sent, received });
        setOffersFailed(false);
      })
      .catch(() => {
        if (!current()) return;
        setOffersFailed(true);
      });

    Promise.all([historyLoad, offersLoad]).finally(() => {
      if (current()) setLoading(false);
    });
  }, [isLoaded]);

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
        <Segmented options={TABS} value={tab} onChange={setTab} />
      </View>

      {!isLoaded || loading ? (
        <SkeletonRows />
      ) : failed ? (
        <LoadError what="Purchase history" onRetry={load} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(t) => t.id}
          contentContainerStyle={styles.list}
          automaticallyAdjustKeyboardInsets
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            offersFailed || visibleOffers.length > 0 ? (
              <View style={styles.offers}>
                {offersFailed ? (
                  <LoadError what="Offers" onRetry={load} />
                ) : (
                  <>
                    <Text accessibilityRole="header" style={[type.titleMd, { color: palette.foreground }]}>
                      Open offers
                    </Text>
                    {visibleOffers.map((offer, i) => (
                      <View key={offer.id} style={i > 0 && styles.divided}>
                        <OfferRow
                          offer={offer}
                          selling={tab === 'selling'}
                          busy={actingId === offer.id}
                          onAct={(action) => actOnOffer(offer.id, action)}
                        />
                      </View>
                    ))}
                    {items.length > 0 ? (
                      <Text
                        accessibilityRole="header"
                        style={[type.titleMd, { color: palette.foreground, marginTop: spacing.xl }]}
                      >
                        {tab === 'buying' ? 'Purchases' : 'Sales'}
                      </Text>
                    ) : null}
                  </>
                )}
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            visibleOffers.length === 0 && !offersFailed ? (
              tab === 'buying' ? (
                <EmptyState
                  title="Nothing bought yet"
                  body="Items you reserve show up here, with the code for your meetup."
                  actionLabel="Browse listings"
                  onAction={() => router.push('/listings' as any)}
                />
              ) : (
                <EmptyState
                  title="Nothing sold yet"
                  body="When a student reserves your item, you run the meetup from here."
                  actionLabel="Sell an item"
                  onAction={() => router.push('/add-product')}
                />
              )
            ) : undefined
          }
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          renderItem={({ item }) => (
            <View>
              <TransactionRow
                transaction={item}
                counterpartyLabel={
                  tab === 'buying'
                    ? `From ${item.seller?.name ?? item.seller?.username ?? 'the seller'}`
                    : `To ${item.buyer?.name ?? item.buyer?.username ?? 'the buyer'}`
                }
              />
              {tab === 'selling' &&
              item.paymentMethod === 'STRIPE' &&
              (item.orderStatus === 'PENDING_MEETUP' || item.orderStatus === 'PAID_PENDING_MEETUP') ? (
                <Button
                  label="Start meetup"
                  onPress={() => startMeetup(item)}
                  loading={actingId === item.id}
                  style={{ marginBottom: spacing.sm }}
                />
              ) : null}
              {tab === 'selling' && item.paymentMethod === 'STRIPE' && item.orderStatus === 'MEETING_STARTED' ? (
                <MeetupCodeEntry
                  value={verifyCodes[item.id] ?? ''}
                  onChange={(text) => setVerifyCodes((prev) => ({ ...prev, [item.id]: text }))}
                  onVerify={() => verifyMeetup(item)}
                  loading={actingId === item.id}
                />
              ) : null}
              {tab === 'buying' && item.paymentMethod === 'STRIPE' && item.orderStatus === 'MEETING_STARTED' ? (
                <MeetupCode code={codes[item.id]} onRetry={load} />
              ) : null}
            </View>
          )}
        />
      )}
    </Screen>
  );
}

function OfferRow({
  offer,
  selling,
  busy,
  onAct,
}: {
  offer: Offer;
  selling: boolean;
  busy: boolean;
  onAct: (action: 'accept' | 'reject' | 'cancel') => void;
}) {
  const seller = offer.listing?.seller ?? offer.seller;
  const person = selling
    ? offer.buyer?.name ?? offer.buyer?.username ?? 'Buyer'
    : seller?.name ?? seller?.username;
  const pending = offer.status === 'PENDING';
  return (
    <View style={styles.offer}>
      <View style={styles.offerTop}>
        <ListingPhoto url={offer.listing?.images?.[0]?.url} style={styles.offerPhoto} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={[type.titleSm, { color: palette.foreground }]}>
            {offer.listing?.title ?? 'Listing'}
          </Text>
          <Text style={[type.body, { color: palette.body, marginTop: 2 }]}>
            {[person, pending ? 'Waiting' : 'Accepted'].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <Text style={[type.titleMd, { color: palette.foreground }]}>{formatPrice(offer.price)}</Text>
      </View>
      {pending && selling ? (
        <View style={styles.offerActions}>
          <Button label="Decline" variant="secondary" onPress={() => onAct('reject')} disabled={busy} style={{ flex: 1 }} />
          <Button label="Accept" onPress={() => onAct('accept')} loading={busy} style={{ flex: 1 }} />
        </View>
      ) : null}
      {pending && !selling ? (
        <Button label="Cancel offer" variant="secondary" onPress={() => onAct('cancel')} loading={busy} />
      ) : null}
      {!pending && !selling ? (
        <Text style={[type.body, { color: palette.body }]}>
          Offer accepted. Reserve the listing to pay this price.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { padding: spacing.base },
  list: { flexGrow: 1, paddingHorizontal: spacing.base, paddingBottom: spacing.xxl },
  separator: { height: 1, backgroundColor: palette.border },
  offers: { paddingTop: spacing.xs },
  divided: { borderTopWidth: 1, borderTopColor: palette.border },
  offer: { paddingVertical: spacing.base, gap: spacing.sm },
  offerTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  offerPhoto: { width: 52, height: 52 },
  offerActions: { flexDirection: 'row', gap: spacing.xs },
});
