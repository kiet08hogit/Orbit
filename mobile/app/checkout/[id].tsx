import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { initStripe, useStripe } from '@stripe/stripe-react-native';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { ShieldCheck } from 'lucide-react-native';
import { palette, spacing, type } from '@/theme';
import { AppHeader, Button, LoadError, SkeletonRows } from '@/components/ui';
import { BottomBar } from '@/components/BottomBar';
import { ListingPhoto } from '@/components/ListingCard';
import { useAuth } from '@/lib/auth-context';
import { listingsApi, offersApi, paymentsApi } from '@/lib/api';
import { formatPrice } from '@/lib/format';
import { stripePublishableKey, stripeTestMode } from '@/lib/auth';
import type { Listing } from '@/lib/types';

export default function Checkout() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const { isLoaded } = useAuth();
  const [data, setData] = useState<Listing | null>(null);
  const [chargePrice, setChargePrice] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const loadGen = useRef(0);
  const idRef = useRef(id);
  idRef.current = id;

  const load = useCallback(() => {
    if (!id || !isLoaded) return;
    const gen = ++loadGen.current;
    const requestedId = id;
    const current = () => gen === loadGen.current && requestedId === idRef.current;
    setLoading(true);
    Promise.all([listingsApi.get(id), offersApi.mySentOffers()])
      .then(([listing, offers]) => {
        if (!current()) return;
        setData(listing);
        const accepted = offers.find((offer) => offer.listingId === requestedId && offer.status === 'ACCEPTED');
        setChargePrice(accepted?.price ?? listing.price);
      })
      .catch(() => {
        if (!current()) return;
        setData(null);
        setChargePrice(null);
      })
      .finally(() => {
        if (current()) setLoading(false);
      });
  }, [id, isLoaded]);

  useEffect(() => {
    load();
  }, [load]);

  if (!isLoaded || loading) {
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: palette.background }}>
        <AppHeader back title="Checkout" />
        <SkeletonRows count={1} />
      </SafeAreaView>
    );
  }
  if (!data) {
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: palette.background }}>
        <AppHeader back title="Checkout" />
        <LoadError what="Checkout" onRetry={load} />
      </SafeAreaView>
    );
  }
  const price = chargePrice ?? data.price;

  const pay = async () => {
    if (!stripePublishableKey) {
      Alert.alert(
        'Payments not configured',
        'Set EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY in mobile/.env to enable protected checkout.',
      );
      return;
    }
    if (!stripeTestMode) {
      Alert.alert('Test payments only', 'The iOS beta uses Stripe test keys only.');
      return;
    }
    if (Constants.appOwnership === 'expo') {
      Alert.alert(
        'Development build required',
        'Stripe Payment Sheet needs a development or TestFlight build. Expo Go cannot host native checkout.',
      );
      return;
    }
    setBusy(true);
    try {
      const { clientSecret, stripeAccountId } = await paymentsApi.createIntent(data.id);
      await initStripe({
        publishableKey: stripePublishableKey,
        ...(stripeAccountId ? { stripeAccountId } : {}),
        merchantIdentifier: 'merchant.com.orbit.mobile',
        urlScheme: Linking.createURL(''),
      });
      const init = await initPaymentSheet({
        paymentIntentClientSecret: clientSecret,
        merchantDisplayName: 'Orbit',
        returnURL: Linking.createURL('stripe-redirect'),
        defaultBillingDetails: {},
      });
      if (init.error) throw new Error(init.error.message);

      const result = await presentPaymentSheet();
      if (result.error) {
        if (result.error.code !== 'Canceled') {
          Alert.alert('Payment failed', result.error.message);
        }
        return;
      }
      Alert.alert(
        'Payment held',
        `${data.title} is reserved. The seller is paid after entering your six-digit code at the meetup.`,
        [{ text: 'Done', onPress: () => router.replace('/(tabs)/home') }],
      );
    } catch (e) {
      Alert.alert('Could not start checkout', e instanceof Error ? e.message : 'Try again later.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: palette.background }}>
      <AppHeader back title="Checkout" />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.item}>
          <ListingPhoto url={data.images?.[0]?.url} style={styles.photo} />
          <View style={{ flex: 1 }}>
            <Text style={[type.titleMd, { color: palette.foreground }]} numberOfLines={2}>
              {data.title}
            </Text>
            <Text style={[type.body, { color: palette.body, marginTop: 2 }]}>
              Sold by {data.seller?.name ?? data.seller?.username ?? 'a student'}
            </Text>
          </View>
        </View>

        <View style={styles.lines}>
          {price !== data.price ? (
            <>
              <Line label="Asking price" value={formatPrice(data.price)} />
              <Line label="Your accepted offer" value={formatPrice(price)} />
            </>
          ) : null}
          <Line label="Total" value={formatPrice(price)} strong />
        </View>

        <View style={styles.note}>
          <ShieldCheck color={palette.foreground} size={20} strokeWidth={1.6} />
          <Text style={[type.body, { color: palette.body, flex: 1 }]}>
            Stripe holds this payment. The seller is paid only after entering your six-digit code at the meetup.
          </Text>
        </View>
      </ScrollView>
      <BottomBar>
        <Button label={`Pay ${formatPrice(price)}`} onPress={pay} loading={busy} style={{ flex: 1 }} />
      </BottomBar>
    </SafeAreaView>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.line}>
      <Text style={[strong ? type.titleMd : type.body, { color: strong ? palette.foreground : palette.body }]}>
        {label}
      </Text>
      <Text style={[strong ? type.displaySm : type.body, styles.amount]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: spacing.base, paddingBottom: spacing.xxl },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.base, paddingVertical: spacing.xs },
  photo: { width: 88, height: 88 },
  lines: {
    marginTop: spacing.lg,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: palette.border,
  },
  line: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  amount: { color: palette.foreground, fontVariant: ['tabular-nums'] },
  note: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
});
