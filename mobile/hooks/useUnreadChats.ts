import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'expo-router';
import { useAuth } from '@/lib/auth-context';
import { chatApi } from '@/lib/api';
import { getSocket } from '@/lib/socket';

/** Unread conversation count, refreshed on navigation and on incoming messages. */
export function useUnreadChats() {
  const pathname = usePathname();
  const { isLoaded, isSignedIn } = useAuth();
  const [count, setCount] = useState(0);
  const loadGen = useRef(0);

  const refresh = useCallback(() => {
    if (!isLoaded || !isSignedIn) return;
    const gen = ++loadGen.current;
    chatApi
      .unreadCount()
      .then((r) => {
        if (gen !== loadGen.current) return;
        setCount(r.count);
      })
      .catch(() => {});
  }, [isLoaded, isSignedIn]);

  useEffect(() => {
    refresh();
    const socket = getSocket();
    socket?.on('receive_message', refresh);
    return () => {
      socket?.off('receive_message', refresh);
    };
  }, [refresh, pathname]);

  return count;
}
