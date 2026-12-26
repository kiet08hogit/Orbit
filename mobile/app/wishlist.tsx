import React, { useCallback, useRef, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '@/lib/auth-context';
import { palette, spacing } from '@/theme';
import { Screen, AppHeader, EmptyState, LoadError, SkeletonRows } from '@/components/ui';
import { ListingCard } from '@/components/ListingCard';
import { listingsApi } from '@/lib/api';
import type { Listing } from '@/lib/types';

export default function WishlistScreen() {
  const router = useRouter();
  const { isLoaded } = useAuth();
  const [data, setData] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const loadGen = useRef(0);

  const load = useCallback(() => {
    if (!isLoaded) return;
    const gen = ++loadGen.current;
    listingsApi
      .wishlist()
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

  return (
    <Screen padded={false}>
      <AppHeader back title="Wishlist" />
      {!isLoaded || loading ? (
        <SkeletonRows />
      ) : failed && data.length === 0 ? (
        <LoadError what="Your wishlist" onRetry={load} />
      ) : data.length === 0 ? (
        <EmptyState
          title="Nothing saved yet"
          body="Tap the heart on a listing to keep it here."
          actionLabel="Browse listings"
          onAction={() => router.push('/listings' as any)}
        />
      ) : (
        <FlatList
          data={data}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          renderItem={({ item }) => <ListingCard listing={item} variant="row" initialSaved />}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingLeft: spacing.base, paddingRight: spacing.xs, paddingBottom: spacing.xxl },
  separator: { height: 1, backgroundColor: palette.border },
});
