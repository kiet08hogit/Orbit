import React, { useCallback, useRef, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useUser } from '@/lib/auth-context';
import * as Haptics from 'expo-haptics';
import { BadgeCheck, ChevronRight, Flag, Heart, HandCoins, MessageCircle, ShieldCheck } from 'lucide-react-native';
import { categoryLabels, palette, radius, spacing, type } from '@/theme';
import { AppHeader, Avatar, Button, EmptyState, LoadError, IconButton, Press, Screen, Skeleton } from '@/components/ui';
import { BottomBar } from '@/components/BottomBar';
import { ListingPhoto } from '@/components/ListingCard';
import CampusMap from '@/components/CampusMap';
import { listingsApi, chatApi, transactionsApi, reportsApi, offersApi, getImageUrl } from '@/lib/api';
import { formatPrice, formatRelative } from '@/lib/format';
import type { Listing, Offer } from '@/lib/types';
import { ImageViewerModal } from '@/components/ImageViewerModal';

export default function ListingDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user, isLoaded } = useUser();
  const { width } = useWindowDimensions();
  const loadGen = useRef(0);
  const idRef = useRef(id);
  idRef.current = id;

  const [data, setData] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [savedFailed, setSavedFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [existingOffer, setExistingOffer] = useState<Offer | null>(null);
  const [offersFailed, setOffersFailed] = useState(false);
  const [offersSettled, setOffersSettled] = useState(false);
  const [page, setPage] = useState(0);
  const [enlargedImage, setEnlargedImage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id || !isLoaded) return;
    const gen = ++loadGen.current;
    const requestedId = id;
    const current = () => gen === loadGen.current && requestedId === idRef.current;
    try {
      const listing = await listingsApi.get(id);
      if (!current()) return;
      setData(listing);
      listingsApi.view(id).catch(() => {});
      if (user) {
        listingsApi
          .wishlist()
          .then((items) => {
            if (!current()) return;
            setSaved(items.some((l) => l.id === requestedId));
            setSavedFailed(false);
          })
          .catch(() => {
            if (!current()) return;
            setSavedFailed(true);
          });
      } else {
        setSaved(false);
        setSavedFailed(false);
      }

      const isOwner = listing.seller?.clerkUserId === user?.id;
      if (user && !isOwner) {
        setOffersSettled(false);
        setOffersFailed(false);
        offersApi
          .mySentOffers()
          .then((offers) => {
             if (!current()) return;
             const offer = offers.find(o => o.listingId === requestedId && o.status !== 'CANCELLED');
             setExistingOffer(offer || null);
             setOffersFailed(false);
          })
          .catch(() => {
            if (!current()) return;
            setOffersFailed(true);
          })
          .finally(() => {
            if (!current()) return;
            setOffersSettled(true);
          });
      } else {
        setExistingOffer(null);
        setOffersFailed(false);
        setOffersSettled(true);
      }
    } catch (e: any) {
      if (!current()) return;
      setData(null);
      setMissing(e?.response?.status === 404);
    } finally {
      if (current()) setLoading(false);
    }
  }, [id, user, isLoaded]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!isLoaded || loading || !data) {
    return (
      <Screen padded={false}>
        <AppHeader back borderless />
        {!isLoaded || loading ? (
          <View accessibilityLabel="Loading listing">
            <Skeleton style={{ width, height: width, borderRadius: 0 }} />
            <View style={{ padding: spacing.base, gap: spacing.sm }}>
              <Skeleton style={{ width: '70%', height: 26 }} />
              <Skeleton style={{ width: 80, height: 22 }} />
            </View>
          </View>
        ) : !missing ? (
          <LoadError what="This listing" onRetry={load} />
        ) : (
          <EmptyState
            title="Listing not found"
            body="It may have been removed by the seller."
            actionLabel="Browse listings"
            onAction={() => router.replace('/listings' as any)}
          />
        )}
      </Screen>
    );
  }

  const isMine = data.seller?.clerkUserId === user?.id;
  const images = data.images ?? [];

  const toggleSave = async () => {
    if (isMine) return;
    const next = savedFailed && !saved ? true : !saved;
    setSaved(next);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      // LIKE both saves to wishlist and re-LIKE toggles off server-side interaction
      await listingsApi.swipe(data.id, next ? 'LIKE' : 'SKIP');
    } catch {
      setSaved(!next);
    }
  };

  const messageSeller = async () => {
    if (!data.seller?.clerkUserId) return;
    setBusy(true);
    try {
      const conversation = await chatApi.startConversation(data.seller.clerkUserId);
      router.push(`/chat/${conversation.id}?listingId=${data.id}` as any);
    } catch (e) {
      Alert.alert('Could not start chat', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const buy = () => {
    if (data.acceptsProtectedPayment) {
      router.push(`/checkout/${data.id}` as any);
      return;
    }
    Alert.alert(
      'Reserve this item',
      'This seller takes direct payment (cash, Venmo and so on). Reserve it and arrange the meetup in chat.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reserve',
          onPress: async () => {
            try {
              await transactionsApi.directReservation(data.id);
              Alert.alert('Reserved', 'The item is held for you. Message the seller to arrange pickup.');
            } catch (e) {
              Alert.alert('Could not reserve', e instanceof Error ? e.message : 'Try again.');
            }
          },
        },
      ],
    );
  };

  const report = () => {
    const send = async (reason: string) => {
      try {
        await reportsApi.create({ listingId: data.id, reason });
        Alert.alert('Thanks', 'Our team will take a look.');
      } catch {
        Alert.alert('Could not send report', 'Try again later.');
      }
    };
    if (Platform.OS === 'ios') {
      Alert.prompt('Report listing', 'Tell us what is wrong with this listing.', (reason) => {
        if (reason?.trim()) send(reason.trim());
      });
    } else {
      Alert.alert('Report listing', 'Report this listing to the Orbit team?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Report', style: 'destructive', onPress: () => send('Reported from mobile') },
      ]);
    }
  };

  const handleMakeOffer = () => {
    if (Platform.OS === 'ios') {
      Alert.prompt(
        'Make an offer',
        'Enter your offer amount (USD)',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Submit',
            onPress: async (amountStr) => {
              if (!amountStr) return;
              const amount = Number(amountStr);
              if (isNaN(amount) || amount <= 0) {
                Alert.alert('Invalid amount', 'Please enter a valid number.');
                return;
              }
              if (amount >= data.price) {
                Alert.alert('Offer too high', 'Your offer must be less than the asking price.');
                return;
              }
              try {
                const newOffer = await offersApi.create({ listingId: data.id, price: amount });
                setExistingOffer(newOffer);
                Alert.alert('Offer sent', 'The seller will be notified.');
              } catch (e: any) {
                Alert.alert('Could not send offer', e.response?.data?.message || 'Try again.');
              }
            },
          },
        ],
        'plain-text',
        '',
        'number-pad'
      );
    } else {
      // Android fallback could go here, for now just show not supported
      Alert.alert('Not Supported', 'Making offers is currently only supported on iOS in this demo.');
    }
  };

  const handleCancelOffer = () => {
    if (!existingOffer) return;
    Alert.alert('Cancel this offer?', 'The seller will no longer see it.', [
      { text: 'Keep offer', style: 'cancel' },
      {
        text: 'Cancel offer',
        style: 'destructive',
        onPress: async () => {
          try {
            await offersApi.cancel(existingOffer.id);
            setExistingOffer(null);
            Alert.alert('Cancelled', 'Your offer has been cancelled.');
          } catch (e: any) {
            Alert.alert('Could not cancel offer', 'Try again.');
          }
        },
      }
    ]);
  };

  const specs = [
    ['Category', categoryLabels[data.category] ?? data.category],
    ['Brand', data.brand],
    ['Size', data.size],
    ['Material', data.material],
    ['Color', data.colors],
  ].filter((spec): spec is [string, string] => !!spec[1]);
  const sellerName = data.seller?.name ?? data.seller?.username ?? 'Student';

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <AppHeader
        back
        borderless
        trailing={
          isMine ? null : (
            <>
              <IconButton label="Report listing" onPress={report}>
                <Flag color={palette.body} size={20} strokeWidth={1.6} />
              </IconButton>
              <IconButton
                label={
                  savedFailed && !saved
                    ? 'Saved state unavailable'
                    : saved
                      ? 'Remove from wishlist'
                      : 'Save to wishlist'
                }
                onPress={toggleSave}
              >
                <Heart
                  color={savedFailed && !saved ? palette.mutedForeground : palette.foreground}
                  fill={
                    saved
                      ? palette.foreground
                      : savedFailed
                        ? palette.mutedForeground
                        : 'transparent'
                  }
                  size={21}
                  strokeWidth={1.7}
                />
              </IconButton>
            </>
          )
        }
      />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: spacing.xxl }}>
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={32}
          onScroll={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
        >
          {images.length > 0 ? (
            images.map((img, i) => (
              <Pressable
                key={img.id ?? i}
                onPress={() => setEnlargedImage(img.url)}
                accessibilityRole="imagebutton"
                accessibilityLabel={`Photo ${i + 1} of ${images.length}. View larger`}
              >
                <ListingPhoto url={img.url} style={{ width, height: width, borderRadius: 0 }} />
              </Pressable>
            ))
          ) : (
            <ListingPhoto style={{ width, height: width * 0.6, borderRadius: 0 }} />
          )}
        </ScrollView>
        {images.length > 1 ? (
          <View style={styles.dots} accessible={false}>
            {images.map((img, i) => (
              <View key={img.id ?? i} style={[styles.dot, i === page && styles.dotOn]} />
            ))}
          </View>
        ) : null}

        {savedFailed && !isMine ? <LoadError what="Saved listings" onRetry={load} /> : null}
        {offersFailed && !isMine ? <LoadError what="Your offer" onRetry={load} /> : null}

        <View style={styles.head}>
          <Text accessibilityRole="header" style={[type.displayMd, styles.ink]}>
            {data.title}
          </Text>
          <Text style={[type.displaySm, styles.ink, { marginTop: spacing.xs }]}>{formatPrice(data.price)}</Text>
          <Text style={[type.body, styles.quiet, { marginTop: spacing.xs }]}>
            {data.status !== 'ACTIVE' ? `${STATUS_COPY[data.status] ?? data.status} · ` : ''}
            Listed {formatRelative(data.createdAt)}
          </Text>
        </View>

        {existingOffer ? (
          <View style={styles.offer}>
            <View style={{ flex: 1 }}>
              <Text style={[type.titleSm, styles.ink]}>
                Your offer of {formatPrice(existingOffer.price)}
                {existingOffer.status === 'ACCEPTED'
                  ? ' was accepted'
                  : existingOffer.status === 'REJECTED'
                    ? ' was declined'
                    : ''}
              </Text>
              <Text style={[type.bodySm, styles.quiet, { marginTop: 2 }]}>
                {existingOffer.status === 'PENDING'
                  ? 'Waiting for the seller to respond.'
                  : existingOffer.status === 'ACCEPTED'
                    ? 'Reserve now to pay this price.'
                    : 'You can still reserve at the asking price.'}
              </Text>
            </View>
            {existingOffer.status === 'PENDING' ? (
              <Press onPress={handleCancelOffer} style={styles.offerCancel}>
                <Text style={[type.label, styles.ink]}>Cancel offer</Text>
              </Press>
            ) : null}
          </View>
        ) : null}

        {data.description ? (
          <Text style={[type.bodyLg, styles.quiet, styles.description]}>{data.description}</Text>
        ) : null}

        {data.seller ? (
          <Press
            scaleTo={0.99}
            style={styles.seller}
            accessibilityLabel={`${sellerName}, seller. View profile`}
            onPress={() => router.push(`/profile/${data.seller!.clerkUserId}` as any)}
          >
            <Avatar name={sellerName} uri={getImageUrl(data.seller.avatarUrl) || undefined} size={48} />
            <View style={{ flex: 1 }}>
              <View style={styles.inline}>
                <Text style={[type.titleSm, styles.ink]}>{sellerName}</Text>
                {data.seller.isEduVerified ? (
                  <BadgeCheck size={16} color={palette.foreground} strokeWidth={1.8} accessibilityLabel="Verified student" />
                ) : null}
              </View>
              <Text numberOfLines={1} style={[type.bodySm, styles.quiet, { marginTop: 2 }]}>
                {data.seller.university ?? data.seller.major ?? 'Student'}
              </Text>
            </View>
            <ChevronRight color={palette.mutedForeground} size={18} strokeWidth={1.6} />
          </Press>
        ) : null}

        <View style={styles.block}>
          <Text accessibilityRole="header" style={[type.titleMd, styles.ink]}>
            Details
          </Text>
          <View style={{ marginTop: spacing.xs }}>
            {specs.map(([label, value], i) => (
              <View key={label} style={[styles.spec, i > 0 && styles.specDivider]}>
                <Text style={[type.body, styles.quiet]}>{label}</Text>
                <Text style={[type.body, styles.ink, styles.specValue]}>{value}</Text>
              </View>
            ))}
          </View>
        </View>

        {data.acceptsProtectedPayment || data.acceptsDirectPayment ? (
          <View style={styles.block}>
            <Text accessibilityRole="header" style={[type.titleMd, styles.ink, { marginBottom: spacing.sm }]}>
              Payment
            </Text>
            {data.acceptsProtectedPayment ? (
              <View style={styles.pay}>
                <ShieldCheck color={palette.foreground} size={20} strokeWidth={1.6} />
                <Text style={[type.body, styles.quiet, { flex: 1 }]}>
                  Protected payment. Stripe holds it until the seller enters your code at the meetup.
                </Text>
              </View>
            ) : null}
            {data.acceptsDirectPayment ? (
              <View style={styles.pay}>
                <HandCoins color={palette.foreground} size={20} strokeWidth={1.6} />
                <Text style={[type.body, styles.quiet, { flex: 1 }]}>
                  Direct payment. Cash, Venmo or whatever you two arrange.
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {data.location ? (
          <View style={styles.block}>
            <Text accessibilityRole="header" style={[type.titleMd, styles.ink]}>
              Meetup spot
            </Text>
            <Text style={[type.body, styles.quiet, { marginTop: 2, marginBottom: spacing.sm }]}>{data.location}</Text>
            <CampusMap locationName={data.location} />
          </View>
        ) : null}
      </ScrollView>

      <BottomBar>
        {isMine ? (
          <Button
            label="Edit listing"
            onPress={() => router.push(`/listings/${data.id}/edit` as any)}
            style={{ flex: 1 }}
          />
        ) : (
          <>
            <Press
              onPress={messageSeller}
              disabled={busy}
              accessibilityLabel="Message seller"
              accessibilityState={{ busy }}
              style={styles.message}
            >
              <MessageCircle
                color={busy ? palette.mutedForeground : palette.foreground}
                size={20}
                strokeWidth={1.7}
              />
            </Press>
            {(!user || (offersSettled && !offersFailed)) && !existingOffer ? (
              <Button label="Make offer" variant="outline" onPress={handleMakeOffer} style={{ flex: 1 }} />
            ) : null}
            <Button label="Reserve" onPress={buy} disabled={data.status !== 'ACTIVE'} style={{ flex: 1 }} />
          </>
        )}
      </BottomBar>

      <ImageViewerModal
        visible={!!enlargedImage}
        onClose={() => setEnlargedImage(null)}
        imageUrl={enlargedImage ? getImageUrl(enlargedImage) : null}
      />
    </SafeAreaView>
  );
}

const STATUS_COPY: Record<string, string> = {
  SOLD: 'Sold',
  RESERVED: 'Reserved',
  PENDING_PAYMENT: 'Payment pending',
  REMOVED: 'Removed',
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.background },
  ink: { color: palette.foreground },
  quiet: { color: palette.body },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, paddingTop: spacing.sm },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: palette.hairlineStrong },
  dotOn: { backgroundColor: palette.foreground },
  head: { paddingHorizontal: spacing.base, paddingTop: spacing.lg },
  offer: {
    marginHorizontal: spacing.base,
    marginTop: spacing.lg,
    padding: spacing.base,
    borderRadius: radius.lg,
    backgroundColor: palette.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  offerCancel: { minHeight: 44, justifyContent: 'center' },
  description: { paddingHorizontal: spacing.base, marginTop: spacing.lg },
  seller: {
    marginTop: spacing.xl,
    marginHorizontal: spacing.base,
    paddingVertical: spacing.base,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: palette.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  block: { paddingHorizontal: spacing.base, marginTop: spacing.xl },
  spec: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.base },
  specDivider: { borderTopWidth: 1, borderTopColor: palette.hairlineSoft },
  specValue: { flex: 1, textAlign: 'right' },
  pay: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, paddingVertical: spacing.xs },
  message: {
    width: 48,
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
