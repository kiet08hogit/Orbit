import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Image as RNImage,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import { useUser } from '@/lib/auth-context';
import * as Haptics from 'expo-haptics';
import { ArrowUp, Heart, ImagePlus, MessageCircle, Trash2, X } from 'lucide-react-native';
import { palette, radius, spacing, type } from '@/theme';
import {
  Avatar,
  Button,
  EmptyState, LoadError,
  IconButton,
  Input,
  ListGroup,
  Pill,
  Press,
  Screen,
  ScreenTitle,
  Sheet,
  SkeletonRows,
  ToggleRow,
} from '@/components/ui';
import { useTabBarSpace } from '@/components/TabBar';
import { postsApi, getImageUrl } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { formatRelative } from '@/lib/format';
import type { Post, PostComment, PostType } from '@/lib/types';

const POST_TYPES: { key: PostType | 'ALL'; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'DISCUSSION', label: 'Discussion' },
  { key: 'EVENT', label: 'Event' },
  { key: 'CHECK_IN', label: 'Check-in' },
  { key: 'LOOKING_FOR', label: 'Looking for' },
];

export default function CommunityTab() {
  const { user, isLoaded } = useUser();
  const tabBarSpace = useTabBarSpace();
  const [composing, setComposing] = useState(false);
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<PostType | 'ALL'>('ALL');
  const filterRef = useRef(filter);
  const loadGen = useRef(0);
  filterRef.current = filter;

  const load = useCallback(async () => {
    if (!isLoaded) return;
    const gen = ++loadGen.current;
    const requested = filter;
    const current = () => gen === loadGen.current && requested === filterRef.current;
    try {
      const data = await postsApi.list(requested === 'ALL' ? undefined : requested);
      if (!current()) return;
      setPosts(data);
      setFailed(false);
    } catch {
      if (!current()) return;
      setPosts([]);
      setFailed(true);
    } finally {
      if (!current()) return;
      setLoading(false);
    }
  }, [filter, isLoaded]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const onLike = ({ postId, likeCount }: { postId: string; likeCount: number }) => {
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, _count: { ...p._count, likes: likeCount } } : p)),
      );
    };
    const onComment = ({ postId, commentCount }: { postId: string; commentCount: number }) => {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, _count: { ...p._count, comments: commentCount } } : p,
        ),
      );
    };
    socket.on('post_like_update', onLike);
    socket.on('post_comment_added', onComment);
    return () => {
      socket.off('post_like_update', onLike);
      socket.off('post_comment_added', onComment);
    };
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  return (
    <Screen padded={false}>
      <ScreenTitle
        title="Community"
        trailing={
          <Press
            onPress={() => setComposing(true)}
            accessibilityLabel="Write a post"
            hitSlop={{ top: 4, bottom: 4 }}
            style={styles.newPost}
          >
            <Text style={[type.label, { color: palette.onAccent }]}>Post</Text>
          </Press>
        }
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
        style={{ flexGrow: 0, flexShrink: 0 }}
      >
        {POST_TYPES.map((t) => (
          <Pill
            key={t.key}
            label={t.label}
            selected={filter === t.key}
            onPress={() => {
              if (t.key === filter) return;
              setLoading(true);
              setFilter(t.key);
            }}
          />
        ))}
      </ScrollView>

      {!isLoaded || loading ? (
        <SkeletonRows count={5} round />
      ) : failed ? (
        <LoadError what="Posts" onRetry={load} />
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(p) => p.id}
          contentContainerStyle={{ flexGrow: 1, paddingBottom: tabBarSpace + spacing.base }}
          automaticallyAdjustKeyboardInsets
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.foreground} />
          }
          ListEmptyComponent={
            <EmptyState
              title={filter === 'ALL' ? 'No posts yet' : 'Nothing here yet'}
              body="Ask a question, plan an event or say where you are."
              actionLabel="Write a post"
              onAction={() => setComposing(true)}
            />
          }
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          renderItem={({ item }) => <PostCard post={item} myClerkId={user?.id} onChanged={load} />}
        />
      )}
      <Composer visible={composing} onClose={() => setComposing(false)} onPosted={load} />
    </Screen>
  );
}

function Composer({
  visible,
  onClose,
  onPosted,
}: {
  visible: boolean;
  onClose: () => void;
  onPosted: () => void;
}) {
  const [content, setContent] = useState('');
  const [postType, setPostType] = useState<PostType>('DISCUSSION');
  const [images, setImages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [isAnonymous, setIsAnonymous] = useState(false);

  const pickImages = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      selectionLimit: 4 - images.length,
      quality: 0.8,
    });
    if (!res.canceled) {
      setImages((prev) => [...prev, ...res.assets.map((a) => a.uri)].slice(0, 4));
    }
  };

  const submit = async () => {
    const text = content.trim();
    if (!text || busy) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append('content', text);
      form.append('postType', postType);
      form.append('isAnonymous', isAnonymous ? 'true' : 'false');
      images.forEach((uri, i) => {
        form.append('images', {
          uri,
          name: `post-${i}.jpg`,
          type: 'image/jpeg',
        } as unknown as Blob);
      });
      await postsApi.create(form);
      setContent('');
      setImages([]);
      setIsAnonymous(false);
      onClose();
      onPosted();
    } catch (e) {
      // The draft stays in the sheet.
      Alert.alert('Could not post', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="New post"
      action={<Button label="Post" onPress={submit} loading={busy} disabled={!content.trim()} style={{ minHeight: 44 }} />}
    >
      <ScrollView
        contentContainerStyle={styles.composer}
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
      >
        <Input
          placeholder="What's happening on campus?"
          accessibilityLabel="Post"
          value={content}
          onChangeText={setContent}
          multiline
          autoFocus
          maxLength={1000}
        />
        <View style={styles.photoRow}>
          {images.map((uri) => (
            <View key={uri}>
              <Image source={{ uri }} style={styles.composerImage} contentFit="cover" />
              <Pressable
                onPress={() => setImages((prev) => prev.filter((u) => u !== uri))}
                accessibilityRole="button"
                accessibilityLabel="Remove photo"
                hitSlop={10}
                style={styles.composerImageRemove}
              >
                <X color={palette.foreground} size={14} strokeWidth={2} />
              </Pressable>
            </View>
          ))}
          {images.length < 4 ? (
            <Press onPress={pickImages} accessibilityLabel="Add photos" style={styles.addPhoto}>
              <ImagePlus color={palette.body} size={22} strokeWidth={1.6} />
            </Press>
          ) : null}
        </View>
        <View>
          <Text style={[type.label, { color: palette.body, marginBottom: spacing.xs }]}>Type</Text>
          <View style={styles.typeRow}>
            {POST_TYPES.filter((t) => t.key !== 'ALL').map((t) => (
              <Pill
                key={t.key}
                label={t.label}
                selected={postType === t.key}
                onPress={() => setPostType(t.key as PostType)}
              />
            ))}
          </View>
        </View>
        <ListGroup>
          <ToggleRow
            title="Post anonymously"
            body="Your name and photo are hidden."
            value={isAnonymous}
            onChange={setIsAnonymous}
          />
        </ListGroup>
      </ScrollView>
    </Sheet>
  );
}

function PostCard({
  post,
  myClerkId,
  onChanged,
}: {
  post: Post;
  myClerkId?: string;
  onChanged: () => void;
}) {
  const router = useRouter();
  const [liked, setLiked] = useState(
    (post.likes ?? []).length > 0,
  );
  const [likeCount, setLikeCount] = useState(post._count.likes);
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [commentsFailed, setCommentsFailed] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentCount, setCommentCount] = useState(post._count.comments);
  const commentsGen = useRef(0);

  useEffect(() => {
    setLikeCount(post._count.likes);
    setCommentCount(post._count.comments);
  }, [post]);

  const mine = post.author?.clerkUserId === myClerkId;
  const typeMeta = POST_TYPES.find((t) => t.key === post.postType);

  const toggleLike = async () => {
    // optimistic
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setLiked((v) => !v);
    setLikeCount((n) => (liked ? n - 1 : n + 1));
    try {
      const res = await postsApi.toggleLike(post.id);
      setLiked(res.liked);
      setLikeCount(res.likeCount);
    } catch {
      setLiked((v) => !v);
      setLikeCount(post._count.likes);
    }
  };

  const fetchComments = async () => {
    const gen = ++commentsGen.current;
    try {
      const next = await postsApi.comments(post.id);
      if (gen !== commentsGen.current) return;
      setComments(next);
      setCommentsFailed(false);
    } catch {
      if (gen !== commentsGen.current) return;
      setComments([]);
      setCommentsFailed(true);
    }
  };

  const loadComments = async () => {
    if (!showComments) await fetchComments();
    setShowComments((v) => !v);
  };

  const addComment = async () => {
    const text = commentDraft.trim();
    if (!text) return;
    setCommentDraft('');
    try {
      const res = await postsApi.addComment(post.id, text);
      setComments((prev) => [...prev, res.comment]);
      setCommentCount(res.commentCount);
    } catch {
      setCommentDraft(text);
    }
  };

  const remove = () => {
    Alert.alert('Delete this post?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await postsApi.delete(post.id);
            onChanged();
          } catch (e) {
            Alert.alert('Could not delete', e instanceof Error ? e.message : 'Try again.');
          }
        },
      },
    ]);
  };

  const author = post.author?.name ?? 'Anonymous';

  return (
    <View style={styles.post}>
      <View style={styles.postHeader}>
        <Pressable
          style={styles.postAuthor}
          accessibilityRole="button"
          accessibilityLabel={`${author}. View profile`}
          disabled={!post.author?.clerkUserId}
          onPress={() => router.push(`/profile/${post.author.clerkUserId}` as any)}
        >
          <Avatar name={author} uri={getImageUrl(post.author?.avatarUrl) || undefined} size={40} />
          <View style={{ flex: 1 }}>
            <Text style={[type.titleSm, { color: palette.foreground }]}>{author}</Text>
            <Text style={[type.bodySm, { color: palette.mutedForeground }]}>
              {typeMeta?.label ?? post.postType} · {formatRelative(post.createdAt)}
            </Text>
          </View>
        </Pressable>
        {mine ? (
          <IconButton label="Delete post" onPress={remove}>
            <Trash2 color={palette.mutedForeground} size={18} strokeWidth={1.6} />
          </IconButton>
        ) : null}
      </View>

      <Text style={[type.bodyLg, styles.postText]}>{post.content}</Text>

      {post.imageUrls && post.imageUrls.length > 0 ? (
        post.imageUrls.length === 1 ? (
          <RNImage
            source={{ uri: getImageUrl(post.imageUrls[0]), cache: 'reload' }}
            style={[styles.postImage, styles.postImageSingle]}
            resizeMode="cover"
          />
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.postImages}
            contentContainerStyle={{ gap: spacing.xs, paddingHorizontal: spacing.base }}
          >
            {post.imageUrls.map((url) => (
              <RNImage
                key={url}
                source={{ uri: getImageUrl(url), cache: 'reload' }}
                style={[styles.postImage, styles.postImageMany]}
                resizeMode="cover"
              />
            ))}
          </ScrollView>
        )
      ) : null}

      <View style={styles.postActions}>
        <Press
          onPress={toggleLike}
          scaleTo={0.92}
          accessibilityLabel={`${liked ? 'Unlike' : 'Like'}, ${likeCount}`}
          accessibilityState={{ selected: liked }}
          style={styles.postAction}
        >
          <Heart
            color={liked ? palette.foreground : palette.body}
            fill={liked ? palette.foreground : 'transparent'}
            size={20}
            strokeWidth={1.6}
          />
          <Text style={[type.label, { color: liked ? palette.foreground : palette.body }]}>{likeCount}</Text>
        </Press>
        <Press
          onPress={loadComments}
          scaleTo={0.92}
          accessibilityLabel={`${showComments ? 'Hide' : 'Show'} comments, ${commentCount}`}
          accessibilityState={{ expanded: showComments }}
          style={styles.postAction}
        >
          <MessageCircle color={showComments ? palette.foreground : palette.body} size={20} strokeWidth={1.6} />
          <Text style={[type.label, { color: showComments ? palette.foreground : palette.body }]}>
            {commentCount}
          </Text>
        </Press>
      </View>

      {showComments ? (
        <View style={styles.comments}>
          {commentsFailed ? (
            <LoadError what="Comments" onRetry={fetchComments} />
          ) : comments.map((c) => (
            <View key={c.id} style={styles.comment}>
              <Avatar name={c.author?.name ?? '?'} uri={getImageUrl(c.author?.avatarUrl) || undefined} size={28} />
              <View style={{ flex: 1 }}>
                <Text style={[type.bodySm, { color: palette.mutedForeground }]}>
                  {c.author?.name ?? 'Anonymous'} · {formatRelative(c.createdAt)}
                </Text>
                <Text style={[type.body, { color: palette.foreground, marginTop: 1 }]}>{c.content}</Text>
              </View>
            </View>
          ))}
          <Input
            placeholder="Add a comment"
            accessibilityLabel="Add a comment"
            value={commentDraft}
            onChangeText={setCommentDraft}
            variant="pill"
            returnKeyType="send"
            onSubmitEditing={addComment}
            trailingIcon={
              <Pressable
                onPress={addComment}
                disabled={!commentDraft.trim()}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Send comment"
                style={[styles.sendComment, !commentDraft.trim() && { backgroundColor: palette.border }]}
              >
                <ArrowUp
                  color={commentDraft.trim() ? palette.onAccent : palette.mutedForeground}
                  size={17}
                  strokeWidth={2.2}
                />
              </Pressable>
            }
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  newPost: {
    minHeight: 36,
    paddingHorizontal: spacing.base,
    borderRadius: radius.md,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: { gap: spacing.xs, paddingHorizontal: spacing.base, paddingTop: 4, paddingBottom: spacing.sm },
  separator: { height: 1, backgroundColor: palette.border },
  composer: { paddingHorizontal: spacing.md, paddingBottom: spacing.xxl, gap: spacing.lg },
  photoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  composerImage: { width: 76, height: 76, borderRadius: radius.lg, backgroundColor: palette.secondary },
  composerImageRemove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.scrimStrong,
  },
  addPhoto: {
    width: 76,
    height: 76,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  post: { paddingHorizontal: spacing.base, paddingTop: spacing.md, paddingBottom: spacing.xs },
  postHeader: { flexDirection: 'row', alignItems: 'center' },
  postAuthor: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  postText: { color: palette.foreground, marginTop: spacing.sm },
  postImages: { marginTop: spacing.base, marginHorizontal: -spacing.base },
  postImage: { borderRadius: radius.xl, backgroundColor: palette.card },
  postImageSingle: { width: '100%', aspectRatio: 1.25, marginTop: spacing.base },
  postImageMany: { width: 220, height: 220 },
  postActions: { flexDirection: 'row', gap: spacing.lg, marginTop: spacing.xxs },
  postAction: { minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', gap: 7 },
  comments: { gap: spacing.base, paddingTop: spacing.xs, paddingBottom: spacing.base },
  comment: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  sendComment: {
    width: 32,
    height: 32,
    marginRight: -spacing.xs,
    borderRadius: 16,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
