import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/lib/auth-context';
import { listingsApi } from '@/lib/api';

/** Ids in the signed-in user's wishlist, refreshed whenever the screen is focused. */
export function useSavedListings(): { ids: Set<string>; failed: boolean; reload: () => void } {
  const { isSignedIn } = useAuth();
  const [ids, setIds] = useState<Set<string>>(() => new Set());
  const [failed, setFailed] = useState(false);

  const reload = useCallback(() => {
    if (!isSignedIn) {
      setIds(new Set());
      setFailed(false);
      return;
    }
    listingsApi
      .wishlist()
      .then((items) => {
        setIds(new Set(items.map((l) => l.id)));
        setFailed(false);
      })
      .catch(() => {
        setIds(new Set());
        setFailed(true);
      });
  }, [isSignedIn]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  return { ids, failed, reload };
}
