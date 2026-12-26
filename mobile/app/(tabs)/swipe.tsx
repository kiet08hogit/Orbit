import React, { forwardRef, useCallback, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '@/lib/auth-context';
import * as Haptics from 'expo-haptics';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Heart, X } from 'lucide-react-native';
import { categoryLabels, fontFamily, palette, radius, spacing, type } from '@/theme';
import { EmptyState, LoadError, Press, Screen, ScreenTitle, Skeleton } from '@/components/ui';
import { ListingPhoto } from '@/components/ListingCard';
import { useTabBarSpace } from '@/components/TabBar';
import { listingsApi } from '@/lib/api';
import { formatPrice } from '@/lib/format';
import type { Listing } from '@/lib/types';

const SWIPE_THRESHOLD = 120;
const SETTLE = { damping: 26, stiffness: 240, mass: 0.9 };

type Direction = 'left' | 'right';
interface CardHandle {
  fling: (dir: Direction) => void;
}

export default function SwipeTab() {
  const router = useRouter();
  const { isLoaded } = useAuth();
  const tabBarSpace = useTabBarSpace();
  const [data, setData] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const top = useRef<CardHandle>(null);
  const loadGen = useRef(0);

  const load = useCallback(() => {
    if (!isLoaded) return;
    const gen = ++loadGen.current;
    setLoading(true);
    listingsApi
      .feed()
      .then((listings) => {
        if (gen !== loadGen.current) return;
        setData(listings);
        setIndex(0);
        setFailed(false);
      })
      .catch(() => {
        if (gen !== loadGen.current) return;
        setData([]);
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

  const current = data[index];
  const next = data[index + 1];

  const commitSwipe = (listing: Listing, dir: Direction) => {
    listingsApi.swipe(listing.id, dir === 'right' ? 'LIKE' : 'SKIP').catch(() => {});
    setIndex((i) => i + 1);
  };

  return (
    <Screen padded={false}>
      <ScreenTitle title="Match your needs" />
      <View style={[styles.body, { paddingBottom: tabBarSpace + spacing.base }]}>
        {!isLoaded || loading ? (
          <Skeleton style={styles.loading} />
        ) : failed ? (
          <LoadError what="Listings" onRetry={load} />
        ) : !current ? (
          <EmptyState
            title="That's all for now"
            body="You have seen every new listing. Saved ones are in your wishlist."
            actionLabel="Check again"
            onAction={load}
          />
        ) : (
          <>
            <View style={styles.deck}>
              {next ? (
                <View style={[styles.card, styles.cardBack]} accessibilityElementsHidden>
                  <CardFace listing={next} />
                </View>
              ) : null}
              <SwipeCard
                key={current.id}
                ref={top}
                listing={current}
                onOpen={() => router.push(`/listings/${current.id}` as any)}
                onSwiped={(dir) => commitSwipe(current, dir)}
              />
            </View>
            <View style={styles.controls}>
              <Press
                onPress={() => top.current?.fling('left')}
                scaleTo={0.92}
                accessibilityLabel="Skip"
                style={[styles.round, styles.roundQuiet]}
              >
                <X color={palette.foreground} size={24} strokeWidth={1.8} />
              </Press>
              <Press
                onPress={() => top.current?.fling('right')}
                scaleTo={0.92}
                accessibilityLabel="Save to wishlist"
                style={styles.round}
              >
                <Heart color={palette.onAccent} fill={palette.onAccent} size={24} strokeWidth={1.8} />
              </Press>
            </View>
          </>
        )}
      </View>
    </Screen>
  );
}

const SwipeCard = forwardRef<
  CardHandle,
  { listing: Listing; onOpen: () => void; onSwiped: (dir: Direction) => void }
>(function SwipeCard({ listing, onOpen, onSwiped }, ref) {
  const { width } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const opacity = useSharedValue(1);
  const leaving = useRef(false);

  const fling = (dir: Direction, velocity = 0) => {
    if (leaving.current) return;
    leaving.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const done = (finished?: boolean) => {
      'worklet';
      if (finished) runOnJS(onSwiped)(dir);
    };
    if (reduceMotion) {
      opacity.value = withTiming(0, { duration: 160 }, done);
      return;
    }
    // A harder throw leaves sooner, so the card keeps the speed of the finger.
    const target = (dir === 'right' ? 1 : -1) * width * 1.3;
    const duration = Math.max(140, Math.min(260, (Math.abs(target) / Math.max(Math.abs(velocity), 1)) * 1000));
    x.value = withTiming(target, { duration }, done);
  };

  useImperativeHandle(ref, () => ({ fling }));

  const pan = Gesture.Pan()
    .activeOffsetX([-10, 10])
    .onChange((e) => {
      x.value = e.translationX;
      y.value = e.translationY * 0.4;
    })
    .onEnd((e) => {
      const projected = x.value + e.velocityX * 0.15;
      if (Math.abs(projected) > SWIPE_THRESHOLD) {
        runOnJS(fling)(projected > 0 ? 'right' : 'left', e.velocityX);
        return;
      }
      x.value = withSpring(0, { ...SETTLE, velocity: e.velocityX });
      y.value = withSpring(0, SETTLE);
    });

  const tap = Gesture.Tap().onEnd(() => {
    runOnJS(onOpen)();
  });

  const cardStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateX: x.value }, { translateY: y.value }, { rotate: `${x.value / 26}deg` }],
  }));
  const saveStyle = useAnimatedStyle(() => ({
    opacity: interpolate(x.value, [20, SWIPE_THRESHOLD], [0, 1], Extrapolation.CLAMP),
  }));
  const skipStyle = useAnimatedStyle(() => ({
    opacity: interpolate(-x.value, [20, SWIPE_THRESHOLD], [0, 1], Extrapolation.CLAMP),
  }));

  return (
    <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
      <Animated.View
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${listing.title}, ${formatPrice(listing.price)}. Open listing`}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={onOpen}
        style={[styles.card, cardStyle]}
      >
        <CardFace listing={listing} />
        <Animated.View style={[styles.verdict, styles.save, saveStyle]}>
          <Text style={styles.verdictSave}>Save</Text>
        </Animated.View>
        <Animated.View style={[styles.verdict, styles.skip, skipStyle]}>
          <Text style={styles.verdictSkip}>Skip</Text>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
});

function CardFace({ listing }: { listing: Listing }) {
  return (
    <>
      <ListingPhoto url={listing.images?.[0]?.url} style={styles.photo} />
      <View style={styles.copy}>
        <View style={styles.titleRow}>
          <Text style={[type.displaySm, styles.title]} numberOfLines={2}>
            {listing.title}
          </Text>
          <Text style={[type.displaySm, { color: palette.foreground }]}>{formatPrice(listing.price)}</Text>
        </View>
        <Text style={[type.body, { color: palette.body }]} numberOfLines={2}>
          {listing.description || categoryLabels[listing.category]}
        </Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, paddingHorizontal: spacing.base },
  loading: { flex: 1, borderRadius: radius.xxl },
  deck: { flex: 1 },
  card: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
    borderRadius: radius.xxl,
    backgroundColor: palette.card,
  },
  cardBack: { transform: [{ scale: 0.96 }], opacity: 0.5 },
  photo: { flex: 1, borderRadius: 0 },
  copy: { minHeight: 108, padding: spacing.md, gap: spacing.xxs },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  title: { flex: 1, color: palette.foreground },
  verdict: {
    position: 'absolute',
    top: spacing.md,
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    justifyContent: 'center',
  },
  save: { left: spacing.md, backgroundColor: palette.primary },
  skip: { right: spacing.md, backgroundColor: palette.scrimStrong },
  verdictSave: { fontFamily: fontFamily.bodyMedium, fontSize: 16, color: palette.onAccent },
  verdictSkip: { fontFamily: fontFamily.bodyMedium, fontSize: 16, color: palette.foreground },
  controls: { flexDirection: 'row', justifyContent: 'center', gap: spacing.lg, paddingTop: spacing.base },
  round: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundQuiet: { backgroundColor: palette.secondary },
});
