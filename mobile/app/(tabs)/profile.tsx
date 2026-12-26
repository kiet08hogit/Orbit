import React, { useCallback, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  BadgeCheck,
  Bell,
  Check,
  Clock,
  Heart,
  LogOut,
  Settings,
  Shield,
  Tag,
  User as UserIcon,
  Wallet,
} from 'lucide-react-native';
import { useAuth } from '@/lib/auth-context';
import { palette, radius, spacing, type } from '@/theme';
import { Screen, Avatar, Button, Input, ListGroup, ListRow, LoadError, Skeleton } from '@/components/ui';
import { ProfileStats } from '@/components/ProfileStats';
import { useTabBarSpace } from '@/components/TabBar';
import { ListingCard } from '@/components/ListingCard';
import { listingsApi, paymentsApi, reviewsApi, usersApi, getImageUrl } from '@/lib/api';
import { completeStripeConnectOnboarding } from '@/lib/stripeConnect';
import { disconnectSocket } from '@/lib/socket';
import { unregisterPushNotifications } from '@/lib/push';
import type { Listing, ReviewsResponse, User } from '@/lib/types';

const ICON = { color: palette.body, size: 20, strokeWidth: 1.6 };

export default function ProfileTab() {
  const tabBarSpace = useTabBarSpace();
  const router = useRouter();
  const { signOut, isLoaded } = useAuth();
  const [me, setMe] = useState<User | null>(null);
  const [failed, setFailed] = useState(false);
  const [listingsFailed, setListingsFailed] = useState(false);
  const [myListings, setMyListings] = useState<Listing[] | null>(null);
  const [reviews, setReviews] = useState<ReviewsResponse | null>(null);
  const [reviewsFailed, setReviewsFailed] = useState(false);
  const [stripeLinked, setStripeLinked] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [eduCode, setEduCode] = useState('');
  const [eduSent, setEduSent] = useState(false);
  const [eduBusy, setEduBusy] = useState(false);
  const loadGen = useRef(0);

  const load = useCallback(() => {
    if (!isLoaded) return;
    const gen = ++loadGen.current;
    const current = () => gen === loadGen.current;
    usersApi
      .me()
      .then((user) => {
        if (!current()) return;
        setMe(user);
        setFailed(false);
        if (user.id) {
          reviewsApi
            .forUser(user.id)
            .then((next) => {
              if (!current()) return;
              setReviews(next);
              setReviewsFailed(false);
            })
            .catch(() => {
              if (!current()) return;
              setReviewsFailed(true);
            });
        }
      })
      .catch((e: any) => {
        if (!current()) return;
        setFailed(true);
        if (e?.response?.status === 409) {
          const message = e.response?.data?.message;
          Alert.alert(
            'Account unavailable',
            typeof message === 'string' ? message : 'This email is already associated with an existing Orbit account.',
          );
        }
      });
    listingsApi
      .myListings()
      .then((items) => {
        if (!current()) return;
        setMyListings(items);
        setListingsFailed(false);
      })
      .catch(() => {
        if (!current()) return;
        setListingsFailed(true);
      });
    paymentsApi
      .connectStatus()
      .then((s) => {
        if (!current()) return;
        setStripeLinked(s.linked);
      })
      .catch(() => {});
  }, [isLoaded]);

  useFocusEffect(load);

  const sendEduCode = async () => {
    setEduBusy(true);
    try {
      await usersApi.sendEduCode();
      setEduSent(true);
      Alert.alert('Code sent', 'Check your .edu inbox for a six-digit code.');
    } catch (e) {
      Alert.alert('Could not send code', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setEduBusy(false);
    }
  };

  const verifyEduCode = async () => {
    setEduBusy(true);
    try {
      await usersApi.verifyEduCode(eduCode.trim());
      setMe((prev) => (prev ? { ...prev, isEduVerified: true } : prev));
      setEduSent(false);
      setEduCode('');
    } catch (e) {
      Alert.alert('Could not verify', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setEduBusy(false);
    }
  };

  const startStripeConnect = async () => {
    setConnecting(true);
    try {
      const status = await completeStripeConnectOnboarding();
      setStripeLinked(status.linked);
      if (!status.linked) {
        Alert.alert(
          'Stripe setup unfinished',
          'Finish payout onboarding to accept protected payments.',
        );
      }
    } catch (e) {
      Alert.alert('Could not open Stripe', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setConnecting(false);
    }
  };

  const listings = myListings ?? [];
  const soldCount = listings.filter((l) => l.status === 'SOLD').length;
  const displayName = me?.name ?? me?.username ?? 'You';

  const go = (path: string) => () => router.push(path as any);
  const hasReviews = !!reviews && reviews.totalCount > 0;

  return (
    <Screen scroll padded={false} contentStyle={{ paddingBottom: tabBarSpace + spacing.xl, gap: spacing.xl }}>
      {me ? (
        <View style={styles.identity}>
          <Avatar name={displayName} uri={getImageUrl(me?.avatarUrl) || undefined} size={76} />
          <View style={styles.nameRow}>
            <Text accessibilityRole="header" style={[type.displayLg, styles.name]}>
              {displayName}
            </Text>
            {me?.isEduVerified ? (
              <BadgeCheck color={palette.foreground} size={22} strokeWidth={1.7} accessibilityLabel="Verified student" />
            ) : null}
          </View>
          <Text style={[type.body, { color: palette.body }]}>
            {[me?.username ? `@${me.username}` : me?.email, me?.university].filter(Boolean).join(' · ')}
          </Text>
          {myListings ? (
            <View style={styles.stats}>
              <ProfileStats
                items={[
                  { label: 'listed', value: listings.length },
                  { label: 'sold', value: soldCount },
                  ...(reviews
                    ? [
                        hasReviews
                          ? { label: 'rating', value: reviews.averageRating.toFixed(1) }
                          : { label: 'reviews', value: 0 },
                      ]
                    : []),
                ]}
              />
            </View>
          ) : null}
          {reviewsFailed ? <LoadError what="Reviews" onRetry={load} /> : null}
        </View>
      ) : failed ? (
        <LoadError what="Your profile" onRetry={load} />
      ) : (
        <View accessibilityLabel="Loading profile" style={[styles.identity, { gap: spacing.sm }]}>
          <Skeleton style={{ width: 76, height: 76, borderRadius: 38 }} />
          <Skeleton style={{ width: '55%', height: 30 }} />
          <Skeleton style={{ width: '80%', height: 14 }} />
        </View>
      )}

      {me && !me.isEduVerified ? (
        <View style={styles.verify}>
          <Text style={[type.titleMd, { color: palette.foreground }]}>Verify your .edu email</Text>
          <Text style={[type.body, { color: palette.body, marginTop: spacing.xxs }]}>
            Orbit sends a six-digit code to the university email on this account.
          </Text>
          {eduSent ? (
            <Input
              label="Code"
              placeholder="123456"
              value={eduCode}
              onChangeText={setEduCode}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              maxLength={6}
              containerStyle={{ marginTop: spacing.base }}
            />
          ) : null}
          <Button
            label={eduSent ? 'Verify code' : 'Send code'}
            loading={eduBusy}
            onPress={eduSent ? verifyEduCode : sendEduCode}
            disabled={eduSent && eduCode.trim().length !== 6}
            style={{ marginTop: spacing.base }}
          />
        </View>
      ) : null}

      {listingsFailed ? (
        <LoadError what="Your listings" onRetry={load} />
      ) : listings.length > 0 ? (
        <View>
          <Text accessibilityRole="header" style={[type.displaySm, styles.railTitle]}>
            Your listings
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
            {listings.map((l) => (
              <ListingCard key={l.id} listing={l} own style={{ width: 148 }} />
            ))}
          </ScrollView>
        </View>
      ) : null}

      <View style={styles.groups}>
        <ListGroup title="Activity">
          <ListRow icon={<Heart {...ICON} />} label="Wishlist" onPress={go('/wishlist')} />
          <ListRow icon={<Tag {...ICON} />} label="Offers" onPress={go('/offers')} />
          <ListRow icon={<Clock {...ICON} />} label="Purchase history" onPress={go('/purchase-history')} />
          <ListRow icon={<Bell {...ICON} />} label="Notifications" onPress={go('/notifications')} />
        </ListGroup>

        <ListGroup title="Payments">
          {stripeLinked ? (
            <ListRow
              icon={<Check {...ICON} />}
              label="Stripe connected"
              detail="You can accept protected payments."
            />
          ) : (
            <ListRow
              icon={<Wallet {...ICON} />}
              label={connecting ? 'Opening Stripe' : 'Set up payouts'}
              detail="Connect Stripe to accept protected payments. Funds release when you enter the buyer's code."
              onPress={connecting ? undefined : startStripeConnect}
            />
          )}
        </ListGroup>

        <ListGroup title="Account">
          {me?.clerkUserId ? (
            <ListRow
              icon={<UserIcon {...ICON} />}
              label="View public profile"
              onPress={go(`/profile/${me.clerkUserId}`)}
            />
          ) : null}
          <ListRow icon={<Settings {...ICON} />} label="Preferences" onPress={go('/settings')} />
          {me?.role === 'ADMIN' ? (
            <ListRow icon={<Shield {...ICON} />} label="Admin dashboard" onPress={go('/admin')} />
          ) : null}
          <ListRow
            icon={<LogOut {...ICON} color={palette.error} />}
            label="Sign out"
            destructive
            onPress={async () => {
              try {
                await unregisterPushNotifications();
                disconnectSocket();
                await signOut();
              } catch {}
              router.replace('/');
            }}
          />
        </ListGroup>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { paddingHorizontal: spacing.base, paddingTop: spacing.lg },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.base },
  name: { color: palette.foreground, flexShrink: 1 },
  stats: { marginTop: spacing.lg },
  verify: {
    marginHorizontal: spacing.base,
    padding: spacing.md,
    borderRadius: radius.xl,
    backgroundColor: palette.card,
  },
  railTitle: { color: palette.foreground, paddingHorizontal: spacing.base, marginBottom: spacing.base },
  rail: { paddingHorizontal: spacing.base, gap: spacing.sm },
  groups: { paddingHorizontal: spacing.base, gap: spacing.xl },
});
