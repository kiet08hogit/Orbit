import React, { useCallback, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { palette, spacing } from '@/theme';
import { Screen, AppHeader, EmptyState, LoadError, SkeletonRows } from '@/components/ui';
import { ListingCard } from '@/components/ListingCard';
import { listingsApi } from '@/lib/api';
import type { Listing } from '@/lib/types';

export default function WishlistScreen() {
  const router = useRouter();
  const [data, setData] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    listingsApi
      .wishlist()
      .then((result) => {
        setData(result);
        setFailed(false);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);

  useFocusEffect(load);

  return (
    <Screen padded={false}>
      <AppHeader back title="Wishlist" />
      {loading ? (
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
