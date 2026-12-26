import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { palette, spacing, type } from '@/theme';
import { Screen, AppHeader, Avatar, EmptyState, LoadError, Pill, SkeletonRows } from '@/components/ui';
import { notificationsApi, getImageUrl } from '@/lib/api';
import { getSocket } from '@/lib/socket';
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
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState('ALL');

  const load = useCallback(() => {
    notificationsApi
      .list(filter)
      .then((next) => {
        setItems(next);
        setFailed(false);
      })
      .catch(() => {
        setItems([]);
        setFailed(true);
      })
      .finally(() => setLoading(false));
  }, [filter]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const onNew = () => load();
    socket.on('new_notification', onNew);
    return () => {
      socket.off('new_notification', onNew);
    };
  }, [load]);

  const markAll = async () => {
    try {
      await notificationsApi.markAllRead();
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      // ignore
    }
  };

  const open = async (n: AppNotification) => {
    if (!n.isRead) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
      notificationsApi.markRead(n.id).catch(() => {});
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
          <Pill key={f.key} label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
        ))}
      </ScrollView>

      {loading ? (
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
