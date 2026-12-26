import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  type FlatListInstance,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useUser } from '@/lib/auth-context';
import { ArrowUp, ChevronLeft, ImagePlus, Images } from 'lucide-react-native';
import { fontFamily, palette, radius, spacing, type } from '@/theme';
import { Avatar, EmptyState, LoadError, IconButton, Press, SkeletonRows } from '@/components/ui';
import { ListingPhoto } from '@/components/ListingCard';
import { ImageViewerModal } from '@/components/ImageViewerModal';
import { chatApi, listingsApi, getImageUrl } from '@/lib/api';
import { formatPrice, formatRelative } from '@/lib/format';
import { getSocket, isSocketReady, subscribeSocketReady } from '@/lib/socket';
import type { Listing, Message, User } from '@/lib/types';
import { LinkPreview } from '@/components/LinkPreview';
import { SharedMediaModal } from '@/components/SharedMediaModal';
import { SellerVerificationModal } from '@/components/SellerVerificationModal';
import { BuyerPurchasesModal } from '@/components/BuyerPurchasesModal';

export default function Thread() {
  const { conversationId, listingId } = useLocalSearchParams<{ conversationId: string; listingId?: string | string[] }>();
  const id = conversationId || '';
  const listingIdFromRoute = Array.isArray(listingId) ? listingId[0] : listingId;
  const { user, isLoaded } = useUser();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const loadGen = useRef(0);
  const listingGen = useRef(0);
  const idRef = useRef(id);
  const listingIdRef = useRef<string | undefined>(undefined);
  idRef.current = id;
  const [keyboardUp, setKeyboardUp] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [other, setOther] = useState<User | undefined>();
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [showSharedMedia, setShowSharedMedia] = useState(false);
  const [showSellerModal, setShowSellerModal] = useState(false);
  const [showBuyerModal, setShowBuyerModal] = useState(false);
  const [enlargedImage, setEnlargedImage] = useState<string | null>(null);
  const [contextListing, setContextListing] = useState<Listing | null>(null);
  const [listingFailed, setListingFailed] = useState(false);
  
  useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', () => setKeyboardUp(true));
    // Keep the latest message in view above the keyboard.
    const shown = Keyboard.addListener('keyboardDidShow', () => listRef.current?.scrollToEnd({ animated: true }));
    const hide = Keyboard.addListener('keyboardWillHide', () => setKeyboardUp(false));
    return () => {
      show.remove();
      shown.remove();
      hide.remove();
    };
  }, []);

  const listRef = useRef<FlatListInstance>(null);

  const load = useCallback(async () => {
    if (!isLoaded) return;
    const gen = ++loadGen.current;
    const requestedId = id;
    const current = () => gen === loadGen.current && requestedId === idRef.current;
    try {
      const [data, inbox] = await Promise.all([
        chatApi.messages(id),
        chatApi.inbox().catch(() => []),
      ]);
      if (!current()) return;
      setMessages((prev) => mergeThread(prev, data));
      setFailed(false);
      const conversation = inbox.find((c) => c.id === requestedId);
      const member = user?.id
        ? conversation?.members?.find((m) => m.user.clerkUserId !== user.id)?.user
        : undefined;
      if (member) setOther(member);
      else if (user?.id) {
        const someoneElse = data.find((m) => m.sender && m.sender.clerkUserId !== user.id)?.sender;
        if (someoneElse) setOther(someoneElse);
      }
    } catch {
      if (!current()) return;
      setFailed(true);
    } finally {
      if (current()) setLoading(false);
    }
  }, [id, user?.id, isLoaded]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let detach = () => {};
    const attach = () => {
      detach();
      const socket = getSocket();
      if (!socket || !isSocketReady()) {
        detach = () => {};
        return;
      }
      const onMessage = (msg: Message) => {
        if (msg.conversationId !== id) return;
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        socket.emit('mark_read', { conversationId: id });
      };
      const onImages = (msg: Message) => {
        if (msg.conversationId !== id) return;
        setMessages((prev) => {
          const idx = prev.findIndex((m) => m.id === msg.id);
          if (idx === -1) return [...prev, msg];
          const next = [...prev];
          next[idx] = msg;
          return next;
        });
      };
      socket.on('receive_message', onMessage);
      socket.on('message_images_uploaded', onImages);
      socket.emit('mark_read', { conversationId: id });
      load();
      detach = () => {
        socket.off('receive_message', onMessage);
        socket.off('message_images_uploaded', onImages);
      };
    };
    const unsubscribe = subscribeSocketReady(attach);
    return () => {
      unsubscribe();
      detach();
    };
  }, [id, load]);

  const send = () => {
    const content = draft.trim();
    if (!content) return;
    const socket = getSocket();
    if (!socket || !isSocketReady()) return;
    setDraft('');
    const attachListingId =
      listingIdFromRoute && !messages.some((m) => m.listingId === listingIdFromRoute)
        ? listingIdFromRoute
        : undefined;
    socket.emit('send_message', { conversationId: id, content, listingId: attachListingId }, (saved: Message) => {
      if (!saved?.id) return;
      setMessages((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]));
    });
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
  };

  const pickAndSendImage = async () => {
    if (busy) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      selectionLimit: 4,
      quality: 0.8,
    });
    if (res.canceled) return;
    
    setBusy(true);
    try {
      const form = new FormData();
      res.assets.forEach((a, i) => {
        form.append('images', {
          uri: a.uri,
          name: `chat-${i}.jpg`,
          type: 'image/jpeg',
        } as unknown as Blob);
      });
      const msg = await chatApi.sendImages(id, form);
      setMessages((prev) => mergeThread(prev, [msg]));
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
    } catch {
      // ignore
    } finally {
      setBusy(false);
    }
  };

  const activeListingMessage = [...messages].reverse().find((m) => m.listingId);
  const activeListingId = listingIdFromRoute || activeListingMessage?.listingId;
  listingIdRef.current = activeListingId || undefined;
  const sellerClerkId =
    contextListing?.seller?.clerkUserId ||
    activeListingMessage?.listing?.seller?.clerkUserId;
  const isSeller = !!sellerClerkId && sellerClerkId === user?.id;
  const isBuyer = !!sellerClerkId && !!user?.id && sellerClerkId !== user?.id;

  const loadListing = useCallback(() => {
    if (!activeListingId) {
      listingGen.current += 1;
      setContextListing(null);
      setListingFailed(false);
      return;
    }
    const gen = ++listingGen.current;
    const requestedListingId = activeListingId;
    listingsApi
      .get(activeListingId)
      .then((next) => {
        if (gen !== listingGen.current || requestedListingId !== listingIdRef.current) return;
        setContextListing(next);
        setListingFailed(false);
      })
      .catch(() => {
        if (gen !== listingGen.current || requestedListingId !== listingIdRef.current) return;
        setContextListing(null);
        setListingFailed(true);
      });
  }, [activeListingId]);

  useEffect(() => {
    loadListing();
  }, [loadListing]);

  const listing = contextListing ?? activeListingMessage?.listing;
  const listingSeller = listing?.seller;
  const messageOther = user?.id
    ? messages.find((m) => m.sender && m.sender.clerkUserId !== user.id)?.sender
    : undefined;
  const counterparty =
    other ??
    messageOther ??
    (user?.id && listingSeller && listingSeller.clerkUserId !== user.id ? listingSeller : undefined);
  const counterpartyId =
    counterparty?.id ?? (isBuyer ? listingSeller?.id ?? listing?.sellerId : undefined);
  const name = counterparty?.name ?? counterparty?.username ?? 'Conversation';
  const reloadDeals = () => {
    void load();
    loadListing();
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: palette.background }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <IconButton
            label="Go back"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/chat'))}
          >
            <ChevronLeft color={palette.foreground} size={24} strokeWidth={1.6} />
          </IconButton>
          <Pressable
            onPress={() => counterparty && router.push(`/profile/${counterparty.clerkUserId}` as any)}
            accessibilityRole="button"
            accessibilityLabel={`${name}. View profile`}
            style={styles.person}
          >
            <Avatar name={name} uri={getImageUrl(counterparty?.avatarUrl) || undefined} size={32} />
            <Text numberOfLines={1} style={[type.titleMd, { color: palette.foreground, flexShrink: 1 }]}>
              {name}
            </Text>
          </Pressable>
          <IconButton label="Shared photos and links" onPress={() => setShowSharedMedia(true)}>
            <Images color={palette.foreground} size={21} strokeWidth={1.6} />
          </IconButton>
        </View>

        {listing || isSeller || isBuyer || listingFailed ? (
          <View style={styles.context}>
            {listing ? (
              <Pressable
                onPress={() => router.push(`/listings/${listing.id}` as any)}
                accessibilityRole="button"
                accessibilityLabel={`About ${listing.title}. View listing`}
                style={styles.contextListing}
              >
                <ListingPhoto url={listing.images?.[0]?.url} style={styles.contextPhoto} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={[type.label, { color: palette.foreground }]}>
                    {listing.title}
                  </Text>
                  <Text style={[type.bodySm, { color: palette.body }]}>{formatPrice(listing.price)}</Text>
                </View>
              </Pressable>
            ) : listingFailed ? (
              <Press
                onPress={loadListing}
                accessibilityLabel="Listing did not load. Try again"
                style={styles.contextListing}
              >
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={[type.label, { color: palette.foreground }]}>
                    Listing did not load
                  </Text>
                  <Text style={[type.bodySm, { color: palette.body }]}>Try again</Text>
                </View>
              </Press>
            ) : (
              <View style={{ flex: 1 }} />
            )}
            {listingFailed && listing ? (
              <Press
                onPress={loadListing}
                hitSlop={{ top: 4, bottom: 4 }}
                accessibilityLabel="Listing did not load. Try again"
                style={styles.contextAction}
              >
                <Text style={[type.label, { color: palette.foreground }]}>Try again</Text>
              </Press>
            ) : null}
            {isSeller ? (
              <Press
                onPress={() => setShowSellerModal(true)}
                hitSlop={{ top: 4, bottom: 4 }}
                style={styles.contextAction}
              >
                <Text style={[type.label, { color: palette.foreground }]}>Meetups</Text>
              </Press>
            ) : null}
            {isBuyer ? (
              <Press
                onPress={() => setShowBuyerModal(true)}
                hitSlop={{ top: 4, bottom: 4 }}
                style={styles.contextAction}
              >
                <Text style={[type.label, { color: palette.foreground }]}>Purchases</Text>
              </Press>
            ) : null}
          </View>
        ) : null}

        {!isLoaded || loading ? (
          <View style={{ flex: 1 }}>
            <SkeletonRows count={4} round />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(m) => m.id}
            contentContainerStyle={styles.list}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              failed ? (
                <LoadError what="This chat" onRetry={load} />
              ) : (
                <EmptyState title="Start the conversation" body="Ask about the item, or suggest a spot on campus to meet." />
              )
            }
            renderItem={({ item, index }) => (
              <Bubble
                message={item}
                next={messages[index + 1]}
                myClerkId={user?.id}
                onImagePress={setEnlargedImage}
              />
            )}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          />
        )}

        <View style={[styles.composer, { paddingBottom: keyboardUp ? spacing.xs : Math.max(insets.bottom, spacing.xs) }]}>
          <IconButton label="Send a photo" onPress={pickAndSendImage}>
            {busy ? (
              <ActivityIndicator size="small" color={palette.body} />
            ) : (
              <ImagePlus color={palette.body} size={22} strokeWidth={1.6} />
            )}
          </IconButton>
          <View style={styles.field}>
            <TextInput
              keyboardAppearance="dark"
              selectionColor={palette.foreground}
              placeholder="Message"
              placeholderTextColor={palette.mutedForeground}
              accessibilityLabel="Message"
              value={draft}
              onChangeText={setDraft}
              returnKeyType="send"
              onSubmitEditing={send}
              blurOnSubmit={false}
              style={styles.input}
            />
          </View>
          <Press
            onPress={send}
            disabled={!draft.trim()}
            scaleTo={0.9}
            accessibilityLabel="Send"
            style={styles.sendTarget}
          >
            <View style={[styles.send, !draft.trim() && { backgroundColor: palette.border }]}>
              <ArrowUp color={draft.trim() ? palette.onAccent : palette.mutedForeground} size={20} strokeWidth={2.2} />
            </View>
          </Press>
        </View>
      </KeyboardAvoidingView>

      <SharedMediaModal 
        visible={showSharedMedia} 
        onClose={() => setShowSharedMedia(false)} 
        messages={messages} 
      />
      <SellerVerificationModal
        visible={showSellerModal}
        onClose={() => setShowSellerModal(false)}
        buyerId={counterpartyId}
        onReload={reloadDeals}
      />
      <BuyerPurchasesModal
        visible={showBuyerModal}
        onClose={() => setShowBuyerModal(false)}
        sellerId={counterpartyId}
        onReload={reloadDeals}
      />
      <ImageViewerModal
        visible={!!enlargedImage}
        onClose={() => setEnlargedImage(null)}
        imageUrl={enlargedImage ? getImageUrl(enlargedImage) : null}
      />
    </SafeAreaView>
  );
}

function mergeThread(prev: Message[], incoming: Message[]): Message[] {
  const byId = new Map(incoming.map((message) => [message.id, message]));
  for (const message of prev) {
    const loaded = byId.get(message.id);
    if (!loaded) {
      byId.set(message.id, message);
      continue;
    }
    if ((message.imageUrls?.length ?? 0) > (loaded.imageUrls?.length ?? 0)) {
      byId.set(message.id, { ...loaded, ...message, imageUrls: message.imageUrls });
    }
  }
  return [...byId.values()].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
}

const GROUP_GAP_MS = 10 * 60 * 1000;

function Bubble({
  message,
  next,
  myClerkId,
  onImagePress,
}: {
  message: Message;
  next?: Message;
  myClerkId?: string;
  onImagePress: (url: string) => void;
}) {
  const mine = message.sender?.clerkUserId === myClerkId;
  // Messages sent close together read as one turn, so only the last one is dated.
  const endsTurn =
    !next ||
    next.sender?.clerkUserId !== message.sender?.clerkUserId ||
    new Date(next.createdAt).getTime() - new Date(message.createdAt).getTime() > GROUP_GAP_MS;
  const ink = mine ? palette.onAccent : palette.foreground;
  const link = message.content?.match(/https?:\/\/[^\s]+/)?.[0];

  return (
    <View style={[styles.turn, mine && styles.turnMine, { marginBottom: endsTurn ? spacing.base : 3 }]}>
      {message.imageUrls && message.imageUrls.length > 0 ? (
        <View style={[styles.photos, mine && { justifyContent: 'flex-end' }]}>
          {message.imageUrls.map((url) => (
            <Pressable
              key={url}
              onPress={() => onImagePress(url)}
              accessibilityRole="imagebutton"
              accessibilityLabel="View photo"
            >
              <Image source={{ uri: getImageUrl(url) }} style={styles.photo} contentFit="cover" />
            </Pressable>
          ))}
        </View>
      ) : null}
      {message.content ? (
        <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
          {message.replyTo ? (
            <Text numberOfLines={1} style={[type.bodySm, styles.reply, { color: ink }]}>
              Replying to “{message.replyTo.content}”
            </Text>
          ) : null}
          <Text style={[type.body, styles.message, { color: ink }]}>{message.content}</Text>
          {link ? <LinkPreview url={link} /> : null}
        </View>
      ) : null}
      {endsTurn ? <Text style={[type.bodySm, styles.time]}>{formatRelative(message.createdAt)}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.xxs,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  person: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  context: {
    minHeight: 60,
    paddingHorizontal: spacing.base,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  contextListing: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  contextPhoto: { width: 40, height: 40, borderRadius: radius.md },
  contextAction: {
    minHeight: 36,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.border,
    justifyContent: 'center',
  },
  list: { flexGrow: 1, paddingHorizontal: spacing.base, paddingTop: spacing.lg, paddingBottom: spacing.xs },
  turn: { alignItems: 'flex-start' },
  turnMine: { alignItems: 'flex-end' },
  bubble: { maxWidth: '80%', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20 },
  bubbleMine: { backgroundColor: palette.primary },
  bubbleTheirs: { backgroundColor: palette.secondary },
  message: { fontSize: 16 },
  reply: { opacity: 0.72, marginBottom: 3 },
  time: { color: palette.mutedForeground, marginTop: 4, marginHorizontal: 4 },
  photos: { maxWidth: '80%', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xxs, marginBottom: 3 },
  photo: { width: 136, height: 136, borderRadius: radius.xl, backgroundColor: palette.card },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.xxs,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: palette.border,
  },
  field: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: spacing.base,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.card,
    justifyContent: 'center',
  },
  input: { paddingVertical: 10, fontFamily: fontFamily.body, fontSize: 16, color: palette.foreground },
  sendTarget: { width: 48, height: 44, alignItems: 'center', justifyContent: 'center' },
  send: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
