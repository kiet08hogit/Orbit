import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'expo-router';
import { chatApi } from '@/lib/api';
import { getSocket } from '@/lib/socket';

/** Unread conversation count, refreshed on navigation and on incoming messages. */
export function useUnreadChats() {
  const pathname = usePathname();
  const [count, setCount] = useState(0);

  const refresh = useCallback(() => {
    chatApi
      .unreadCount()
      .then((r) => setCount(r.count))
      .catch(() => {});
  }, []);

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
