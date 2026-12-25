import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/lib/auth-context';
import { listingsApi } from '@/lib/api';

/** Ids in the signed-in user's wishlist, refreshed whenever the screen is focused. */
export function useSavedListings(): Set<string> {
  const { isSignedIn } = useAuth();
  const [ids, setIds] = useState<Set<string>>(() => new Set());

  useFocusEffect(
    useCallback(() => {
      if (!isSignedIn) {
        setIds(new Set());
        return;
      }
      listingsApi
        .wishlist()
        .then((items) => setIds(new Set(items.map((l) => l.id))))
        .catch(() => {});
    }, [isSignedIn]),
  );

  return ids;
}
