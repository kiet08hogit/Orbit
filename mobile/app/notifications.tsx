import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '@/lib/auth-context';
import { routeForNotificationLink } from '@/lib/notification-link';
import { syncNotificationBadge } from '@/lib/push';
import { palette, spacing, type } from '@/theme';
import { Screen, AppHeader, Avatar, EmptyState, LoadError, Pill, SkeletonRows } from '@/components/ui';
import { notificationsApi, getImageUrl } from '@/lib/api';
import { getSocket, isSocketReady, subscribeSocketReady } from '@/lib/socket';
import { formatRelative } from '@/lib/format';
import type { AppNotification } from '@/lib/types';

const FILTERS = [
  { key: 'ALL', label: 'All' },
  { key: 'FOLLOW', label: 'Follows' },
  { key: 'LIKE', label: 'Likes' },
  { key: 'COMMENT', label: 'Comments' },
  { key: 'PURCHASE', label: 'Purchases' },
  { key: 'OFFER', label: 'Offers' },
  { key: 'WARNING', label: 'Warnings' },
];

export default function NotificationsScreen() {
  const router = useRouter();
  const { isLoaded } = useAuth();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState('ALL');
  const filterRef = useRef(filter);
  const loadGen = useRef(0);
  filterRef.current = filter;

  const load = useCallback(() => {
    if (!isLoaded) return;
    const gen = ++loadGen.current;
    const requested = filter;
    const current = () => gen === loadGen.current && requested === filterRef.current;
    notificationsApi
      .list(requested)
      .then((data) => {
        if (!current()) return;
        setItems((prev) => mergeNotifications(prev, data, requested));
        setFailed(false);
      })
      .catch(() => {
        if (!current()) return;
        setItems([]);
        setFailed(true);
      })
      .finally(() => {
        if (!current()) return;
        setLoading(false);
      });
  }, [filter, isLoaded]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  useEffect(() => {
    let detach = () => {};
    const attach = () => {
      detach();
      const socket = getSocket();
      if (!socket || !isSocketReady()) {
        detach = () => {};
        return;
      }
      const onNew = () => load();
      socket.on('new_notification', onNew);
      load();
      detach = () => {
        socket.off('new_notification', onNew);
      };
    };
    const unsubscribe = subscribeSocketReady(attach);
    return () => {
      unsubscribe();
      detach();
    };
  }, [load]);

  const markAll = async () => {
    try {
      await notificationsApi.markAllRead();
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      syncNotificationBadge().catch(() => {});
    } catch {
      // ignore
    }
  };

  const open = async (n: AppNotification) => {
    const unread = !n.isRead;
    if (unread) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
    }
    router.push(routeForNotificationLink(n.linkUrl) as never);
    if (unread) {
      try {
        await notificationsApi.markRead(n.id);
        syncNotificationBadge().catch(() => {});
      } catch {
        // ignore
      }
    }
  };

  return (
    <Screen padded={false}>
      <AppHeader
        back
        title="Notifications"
        trailing={
          items.some((n) => !n.isRead) ? (
            <Pressable onPress={markAll} accessibilityRole="button" style={styles.readAll}>
              <Text style={[type.label, { color: palette.foreground }]}>Read all</Text>
            </Pressable>
          ) : null
        }
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
        style={{ flexGrow: 0, flexShrink: 0 }}
      >
        {FILTERS.map((f) => (
          <Pill
            key={f.key}
            label={f.label}
            selected={filter === f.key}
            onPress={() => {
              if (f.key === filter) return;
              setLoading(true);
              setFilter(f.key);
            }}
          />
        ))}
      </ScrollView>

      {!isLoaded || loading ? (
        <SkeletonRows round />
      ) : failed ? (
        <LoadError what="Notifications" onRetry={load} />
      ) : items.length === 0 ? (
        <EmptyState
          title={filter === 'ALL' ? "You're all caught up" : 'Nothing here'}
          body="Follows, likes, comments and offers show up here."
        />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(n) => n.id}
          contentContainerStyle={{ paddingBottom: spacing.xxl }}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => open(item)}
              accessibilityRole="button"
              accessibilityLabel={`${item.isRead ? '' : 'Unread. '}${item.title}`}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
            >
              <Avatar
                name={item.actor?.name ?? 'Orbit'}
                uri={getImageUrl(item.actor?.avatarUrl) || undefined}
                size={44}
              />
              <View style={{ flex: 1, marginLeft: spacing.sm }}>
                <Text style={[type.titleSm, { color: item.isRead ? palette.body : palette.foreground }]}>{item.title}</Text>
                {item.content ? (
                  <Text style={[type.body, { color: palette.body, marginTop: 2 }]} numberOfLines={2}>
                    {item.content}
                  </Text>
                ) : null}
                <Text style={[type.bodySm, { color: palette.mutedForeground, marginTop: 4 }]}>
                  {formatRelative(item.createdAt)}
                </Text>
              </View>
              {!item.isRead ? <View style={styles.dot} /> : null}
            </Pressable>
          )}
        />
      )}
    </Screen>
  );
}

function mergeNotifications(
  prev: AppNotification[],
  incoming: AppNotification[],
  filter: string,
): AppNotification[] {
  const byId = new Map(incoming.map((notification) => [notification.id, notification]));
  for (const notification of prev) {
    const incomingRow = byId.get(notification.id);
    if (incomingRow) {
      if (notification.isRead && !incomingRow.isRead) {
        byId.set(notification.id, { ...incomingRow, isRead: true });
      }
      continue;
    }
    if (filter !== 'ALL' && notification.type !== filter) continue;
    byId.set(notification.id, notification);
  }
  return [...byId.values()].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

const styles = StyleSheet.create({
  readAll: { minHeight: 44, paddingRight: spacing.sm, justifyContent: 'center' },
  filterRow: { gap: spacing.xs, paddingHorizontal: spacing.base, paddingVertical: spacing.sm },
  separator: { height: 1, marginLeft: spacing.base + 44 + spacing.sm, backgroundColor: palette.border },
  row: { flexDirection: 'row', alignItems: 'flex-start', padding: spacing.base },
  dot: {
    width: 8,
    height: 8,
    marginTop: 7,
    marginLeft: spacing.xs,
    borderRadius: 4,
    backgroundColor: palette.foreground,
  },
});
