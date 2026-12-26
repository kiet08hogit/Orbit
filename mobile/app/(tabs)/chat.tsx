import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useUser } from '@/lib/auth-context';
import { palette, spacing, type } from '@/theme';
import { Screen, ScreenTitle, Avatar, EmptyState, LoadError, SkeletonRows } from '@/components/ui';
import { useTabBarSpace } from '@/components/TabBar';
import { chatApi, getImageUrl } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { formatRelative } from '@/lib/format';
import type { Conversation, Message, User } from '@/lib/types';

export default function ChatTab() {
  const router = useRouter();
  const { user, isLoaded } = useUser();
  const tabBarSpace = useTabBarSpace();
  const [data, setData] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const loadGen = useRef(0);

  const load = useCallback(() => {
    if (!isLoaded) return;
    const gen = ++loadGen.current;
    chatApi
      .inbox()
      .then((next) => {
        if (gen !== loadGen.current) return;
        setData(next);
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

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const onMessage = () => load();
    socket.on('receive_message', onMessage);
    return () => {
      socket.off('receive_message', onMessage);
    };
  }, [load]);

  const myClerkId = user?.id;

  return (
    <Screen padded={false}>
      <ScreenTitle title="Messages" />

      {!isLoaded || loading ? (
        <SkeletonRows round />
      ) : failed && data.length === 0 ? (
        <LoadError what="Messages" onRetry={load} />
      ) : data.length === 0 ? (
        <EmptyState
          title="No messages yet"
          body="Message a seller from any listing to start a chat."
          actionLabel="Browse listings"
          onAction={() => router.push('/listings' as any)}
        />
      ) : (
        <FlatList
          data={data}
          keyExtractor={(c) => c.id}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          contentContainerStyle={{ paddingBottom: tabBarSpace + spacing.base }}
          renderItem={({ item }) => (
            <ConversationRow
              conversation={item}
              myClerkId={myClerkId}
              onPress={() => router.push(`/chat/${item.id}` as any)}
            />
          )}
        />
      )}
    </Screen>
  );
}

function otherMember(conversation: Conversation, myClerkId?: string): User | undefined {
  if (!myClerkId) return undefined;
  const members = conversation.members ?? [];
  const other = members.find((m) => m.user.clerkUserId !== myClerkId);
  return (other ?? members[0])?.user;
}

function ConversationRow({
  conversation,
  myClerkId,
  onPress,
}: {
  conversation: Conversation;
  myClerkId?: string;
  onPress: () => void;
}) {
  const other = otherMember(conversation, myClerkId);
  const last: Message | undefined = conversation.messages?.[0];
  const unread = !!last && !last.isRead && last.sender?.clerkUserId !== myClerkId;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${unread ? 'Unread. ' : ''}${other?.name ?? other?.username ?? 'Unknown'}`}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: palette.card }]}
    >
      <Avatar
        name={other?.name ?? other?.username ?? '?'}
        uri={getImageUrl(other?.avatarUrl) || undefined}
        size={52}
      />
      <View style={styles.rowBody}>
        <View style={styles.rowTop}>
          <Text style={[type.titleSm, { color: palette.foreground, flex: 1 }]} numberOfLines={1}>
            {other?.name ?? other?.username ?? 'Unknown'}
          </Text>
          <Text style={[type.bodySm, { color: unread ? palette.foreground : palette.mutedForeground }]}>
            {formatRelative(conversation.updatedAt)}
          </Text>
        </View>
        <View style={styles.rowBottom}>
          <Text
            style={[
              type.body,
              { color: unread ? palette.foreground : palette.body, flex: 1 },
            ]}
            numberOfLines={1}
          >
            {last?.content || (last?.imageUrls?.length ? 'Sent a photo' : 'No messages yet')}
          </Text>
          {unread ? <View style={styles.dot} /> : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.base,
    alignItems: 'center',
  },
  rowBody: { flex: 1, marginLeft: spacing.sm },
  rowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: spacing.xs,
  },
  rowBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
    gap: spacing.xs,
  },
  separator: {
    height: 1,
    backgroundColor: palette.border,
    marginLeft: spacing.base + 52 + spacing.sm,
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: palette.foreground },
});
