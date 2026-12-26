import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { routeForNotificationLink } from '@/lib/notification-link';
import { syncNotificationBadge } from '@/lib/push';
import { palette, spacing, type } from '@/theme';
import { Screen, AppHeader, Avatar, EmptyState, Pill } from '@/components/ui';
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
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('ALL');
  const filterRef = useRef(filter);
  filterRef.current = filter;

  const load = useCallback(() => {
    const requested = filter;
    notificationsApi
      .list(requested)
      .then((data) => {
        if (requested !== filterRef.current) return;
        setItems((prev) => mergeNotifications(prev, data, requested));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [filter]);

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
          <Pressable onPress={markAll} hitSlop={8}>
            <Text style={[type.caption, { color: palette.accent }]}>Read all</Text>
          </Pressable>
        }
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
        style={{ flexGrow: 0 }}
      >
        {FILTERS.map((f) => (
          <Pill key={f.key} label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
        ))}
      </ScrollView>

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={palette.foreground} />
        </View>
      ) : items.length === 0 ? (
        <EmptyState
          eyebrow="ALL CAUGHT UP"
          title="No notifications"
          body="Follows, likes, comments, and offers show up here."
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
              style={({ pressed }) => [
                styles.row,
                !item.isRead && styles.rowUnread,
                pressed && { backgroundColor: palette.card },
              ]}
            >
              <Avatar
                name={item.actor?.name ?? 'Orbit'}
                uri={getImageUrl(item.actor?.avatarUrl) || undefined}
                size={40}
              />
              <View style={{ flex: 1, marginLeft: spacing.sm }}>
                <Text style={[type.bodyStrong, { color: palette.foreground }]}>{item.title}</Text>
                {item.content ? (
                  <Text style={[type.bodySm, { color: palette.body, marginTop: 2 }]} numberOfLines={2}>
                    {item.content}
                  </Text>
                ) : null}
                <Text style={[type.monoSm, { color: palette.muted, marginTop: 4 }]}>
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
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  filterRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
  },
  separator: { height: 1, backgroundColor: palette.hairlineSoft },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.base,
  },
  rowUnread: { backgroundColor: `${palette.accent}0d` },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: palette.accent,
    marginTop: 6,
  },
});
