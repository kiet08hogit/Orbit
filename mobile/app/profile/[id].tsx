import React, { useCallback, useRef, useState } from 'react';
import { Alert, FlatList, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useUser } from '@/lib/auth-context';
import { BadgeCheck } from 'lucide-react-native';
import { palette, spacing, type } from '@/theme';
import { AppHeader, Avatar, Button, EmptyState, LoadError, Screen, Skeleton } from '@/components/ui';
import { ProfileStats } from '@/components/ProfileStats';
import { ListingCard } from '@/components/ListingCard';
import { useSavedListings } from '@/hooks/useSavedListings';
import { usersApi, reviewsApi, chatApi, getImageUrl } from '@/lib/api';
import type { ReviewsResponse, User } from '@/lib/types';

export default function PublicProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user: clerkUser, isLoaded } = useUser();
  const saved = useSavedListings();
  const { width } = useWindowDimensions();
  const cardWidth = (width - spacing.base * 2 - spacing.sm) / 2;
  const [profile, setProfile] = useState<User | null>(null);
  const [reviews, setReviews] = useState<ReviewsResponse | null>(null);
  const [reviewsFailed, setReviewsFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [following, setFollowing] = useState(false);
  const [busy, setBusy] = useState(false);
  const loadGen = useRef(0);
  const idRef = useRef(id);
  idRef.current = id;

  const load = useCallback(() => {
    if (!id || !isLoaded) return;
    const gen = ++loadGen.current;
    const requestedId = id;
    const current = () => gen === loadGen.current && requestedId === idRef.current;
    setReviewsFailed(false);
    usersApi
      .get(id)
      .then((u) => {
        if (!current()) return;
        setProfile(u);
        setFollowing(!!u.isFollowing);
        if (u.id) {
          reviewsApi
            .forUser(u.id)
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
      .catch((e) => {
        if (!current()) return;
        setProfile(null);
        setMissing(e?.response?.status === 404);
      })
      .finally(() => {
        if (current()) setLoading(false);
      });
  }, [id, isLoaded]);

  useFocusEffect(load);

  if (!isLoaded || loading) {
    return (
      <Screen padded={false}>
        <AppHeader back borderless />
        <View accessibilityLabel="Loading profile" style={{ padding: spacing.base, gap: spacing.base }}>
          <Skeleton style={{ width: 84, height: 84, borderRadius: 42 }} />
          <Skeleton style={{ width: '55%', height: 30 }} />
          <Skeleton style={{ width: '80%', height: 14 }} />
        </View>
      </Screen>
    );
  }

  if (!profile) {
    return (
      <Screen padded={false}>
        <AppHeader back borderless />
        {missing ? (
          <EmptyState title="Profile not found" body="This student may have left Orbit." />
        ) : (
          <LoadError what="This profile" onRetry={load} />
        )}
      </Screen>
    );
  }

  const isMe = profile.clerkUserId === clerkUser?.id;
  const listings = profile.listings ?? [];
  const displayName = profile.name ?? profile.username ?? 'Student';

  const toggleFollow = async () => {
    setBusy(true);
    try {
      const res = await usersApi.toggleFollow(profile.clerkUserId);
      setFollowing(res.following);
    } catch (e) {
      Alert.alert('Could not update follow', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const message = async () => {
    setBusy(true);
    try {
      const conversation = await chatApi.startConversation(profile.clerkUserId);
      router.push(`/chat/${conversation.id}` as any);
    } catch (e) {
      Alert.alert('Could not start chat', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const hasReviews = !!reviews && reviews.totalCount > 0;

  return (
    <Screen padded={false}>
      <AppHeader back borderless />
      <FlatList
        data={listings}
        keyExtractor={(l) => l.id}
        numColumns={2}
        columnWrapperStyle={{ gap: spacing.sm }}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View>
            <Avatar name={displayName} uri={getImageUrl(profile.avatarUrl) || undefined} size={84} />
            <View style={styles.nameRow}>
              <Text accessibilityRole="header" style={[type.displayLg, styles.name]}>
                {displayName}
              </Text>
              {profile.isEduVerified ? (
                <BadgeCheck color={palette.foreground} size={22} strokeWidth={1.7} accessibilityLabel="Verified student" />
              ) : null}
            </View>
            <Text style={[type.body, { color: palette.body }]}>
              {[profile.major, profile.classYear, profile.university].filter(Boolean).join(' · ') || 'Student'}
            </Text>
            {profile.bio ? (
              <Text style={[type.bodyLg, { color: palette.foreground, marginTop: spacing.base }]}>{profile.bio}</Text>
            ) : null}
            <View style={{ marginTop: spacing.lg }}>
              <ProfileStats
                items={[
                  { label: 'followers', value: profile._count?.followers ?? 0 },
                  { label: 'following', value: profile._count?.following ?? 0 },
                  ...(reviews
                    ? [
                        hasReviews
                          ? {
                              label: `from ${reviews.totalCount} ${reviews.totalCount === 1 ? 'review' : 'reviews'}`,
                              value: reviews.averageRating.toFixed(1),
                            }
                          : { label: 'reviews', value: 0 },
                      ]
                    : []),
                ]}
              />
            </View>
            {reviewsFailed ? <LoadError what="Reviews" onRetry={load} /> : null}
            {!isMe ? (
              <View style={styles.actions}>
                <Button
                  label={following ? 'Following' : 'Follow'}
                  variant={following ? 'secondary' : 'primary'}
                  disabled={busy}
                  onPress={toggleFollow}
                  style={{ flex: 1 }}
                />
                <Button label="Message" variant="outline" disabled={busy} onPress={message} style={{ flex: 1 }} />
              </View>
            ) : null}
            <Text accessibilityRole="header" style={[type.displaySm, styles.listingsTitle]}>
              Listings
            </Text>
            {saved.failed ? <LoadError what="Saved listings" onRetry={saved.reload} /> : null}
          </View>
        }
        ListEmptyComponent={
          <Text style={[type.body, { color: palette.body }]}>
            {isMe ? 'You have nothing listed right now.' : `${displayName} has nothing listed right now.`}
          </Text>
        }
        extraData={[saved.ids, saved.failed]}
        renderItem={({ item }) => <ListingCard listing={item} initialSaved={saved.ids.has(item.id)} savedUnknown={saved.failed} own={isMe} style={{ width: cardWidth }} />}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { padding: spacing.base, paddingBottom: spacing.section, gap: spacing.lg },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.base },
  name: { color: palette.foreground, flexShrink: 1 },
  actions: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.lg },
  listingsTitle: { color: palette.foreground, marginTop: spacing.xxl },
});
