import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/lib/auth-context';
import { listingsApi } from '@/lib/api';

/** Ids in the signed-in user's wishlist, refreshed whenever the screen is focused. */
export function useSavedListings(): { ids: Set<string>; failed: boolean; reload: () => void } {
  const { isSignedIn, isLoaded } = useAuth();
  const [ids, setIds] = useState<Set<string>>(() => new Set());
  const [failed, setFailed] = useState(false);
  const loadGen = useRef(0);

  const reload = useCallback(() => {
    const gen = ++loadGen.current;
    if (!isLoaded) return;
    if (!isSignedIn) {
      setIds(new Set());
      setFailed(false);
      return;
    }
    listingsApi
      .wishlist()
      .then((items) => {
        if (gen !== loadGen.current) return;
        setIds(new Set(items.map((l) => l.id)));
        setFailed(false);
      })
      .catch(() => {
        if (gen !== loadGen.current) return;
        setFailed(true);
      });
  }, [isLoaded, isSignedIn]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  return { ids, failed, reload };
}
