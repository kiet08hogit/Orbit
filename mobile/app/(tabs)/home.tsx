import React, { useCallback, useRef, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import { palette, radius, spacing, type } from '@/theme';
import { Button, EmptyState, LoadError, Press, Screen, Skeleton } from '@/components/ui';
import { CategoryChips } from '@/components/CategoryChips';
import { GlobalHeader } from '@/components/GlobalHeader';
import { ListingCard } from '@/components/ListingCard';
import { SearchField } from '@/components/SearchField';
import { useTabBarSpace } from '@/components/TabBar';
import { useSavedListings } from '@/hooks/useSavedListings';
import { useAuth } from '@/lib/auth-context';
import { listingsApi } from '@/lib/api';
import type { Listing, ListingCategory } from '@/lib/types';

interface Sections {
  recommended: Listing[];
  hot: Listing[];
  viewed: Listing[];
  latest: Listing[];
}

export default function HomeTab() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const tabBarSpace = useTabBarSpace();
  const { isLoaded } = useAuth();
  const saved = useSavedListings();
  const [sections, setSections] = useState<Sections | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const loadGen = useRef(0);

  const load = useCallback(async () => {
    if (!isLoaded) return;
    const gen = ++loadGen.current;
    let failures = 0;
    const orEmpty = () => {
      failures += 1;
      return [] as Listing[];
    };
    const [recommended, hot, viewed, latest] = await Promise.all([
      listingsApi.recommended().catch(orEmpty),
      listingsApi.hot().catch(orEmpty),
      listingsApi.viewed().catch(orEmpty),
      listingsApi.all().catch(orEmpty),
    ]);
    if (gen !== loadGen.current) return;
    setFailed(failures > 0);
    setSections({ recommended, hot, viewed, latest });
  }, [isLoaded]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    saved.reload();
    await load();
    setRefreshing(false);
  };

  const browse = (category?: ListingCategory, q?: string) => {
    const params: Record<string, string> = {};
    if (category) params.category = category;
    if (q?.trim()) params.q = q.trim();
    router.push({ pathname: '/listings', params } as any);
  };

  const latest = [...(sections?.latest ?? [])].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  const forYou = sections?.recommended ?? [];
  const isEmpty =
    !!sections && !forYou.length && !sections.hot.length && !sections.viewed.length && !latest.length;
  const featureWidth = Math.min(width * 0.72, 320);
  const gridWidth = (width - spacing.base * 2 - spacing.sm) / 2;

  return (
    <Screen padded={false}>
      <GlobalHeader />
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: tabBarSpace + spacing.xl }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.foreground} />
        }
      >
        <View style={styles.intro}>
          <Text accessibilityRole="header" style={[type.displayLg, styles.headline]}>
            What are you looking for?
          </Text>
          <SearchField
            value={query}
            onChangeText={setQuery}
            onSubmit={() => browse(undefined, query)}
            onClear={() => setQuery('')}
          />
        </View>
        <CategoryChips onChange={(c) => browse(c)} />

        {!sections ? (
          <HomeSkeleton width={featureWidth} />
        ) : failed && isEmpty ? (
          <EmptyState
            title="Listings did not load"
            body="Check your connection, then try again."
            actionLabel="Try again"
            onAction={load}
          />
        ) : isEmpty ? (
          <>
            {saved.failed ? <LoadError what="Saved listings" onRetry={saved.reload} /> : null}
            <EmptyState
              title="No listings on campus yet"
              body="Be the first to pass something on."
              actionLabel="Sell an item"
              onAction={() => router.push('/add-product')}
            />
          </>
        ) : (
          <>
            {failed ? <LoadError what="Listings" onRetry={load} /> : null}
            {saved.failed ? <LoadError what="Saved listings" onRetry={saved.reload} /> : null}
            {forYou.length > 0 ? (
              <Section title="For you" onSeeAll={() => browse()}>
                <Rail snap={featureWidth + spacing.base}>
                  {forYou.map((l) => (
                    <ListingCard key={l.id} listing={l} initialSaved={saved.ids.has(l.id)} savedUnknown={saved.failed} variant="feature" style={{ width: featureWidth }} />
                  ))}
                </Rail>
              </Section>
            ) : null}

            {sections.hot.length > 0 ? (
              <Section title="Hot at UIC" onSeeAll={() => browse()}>
                <Rail>
                  {sections.hot.map((l) => (
                    <ListingCard key={l.id} listing={l} initialSaved={saved.ids.has(l.id)} savedUnknown={saved.failed} style={{ width: 156 }} />
                  ))}
                </Rail>
              </Section>
            ) : null}

            <SellPanel onPress={() => router.push('/add-product')} />

            {sections.viewed.length > 0 ? (
              <Section title="You viewed">
                <Rail>
                  {sections.viewed.map((l) => (
                    <ListingCard key={l.id} listing={l} initialSaved={saved.ids.has(l.id)} savedUnknown={saved.failed} style={{ width: 156 }} />
                  ))}
                </Rail>
              </Section>
            ) : null}

            {latest.length > 0 ? (
              <Section title="New listings">
                <View style={styles.grid}>
                  {latest.slice(0, 6).map((l) => (
                    <ListingCard key={l.id} listing={l} initialSaved={saved.ids.has(l.id)} savedUnknown={saved.failed} style={{ width: gridWidth }} />
                  ))}
                </View>
                <Button
                  label="See all listings"
                  variant="outline"
                  onPress={() => browse()}
                  style={styles.seeAllButton}
                />
              </Section>
            ) : null}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function Section({
  title,
  onSeeAll,
  children,
}: {
  title: string;
  onSeeAll?: () => void;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text accessibilityRole="header" style={[type.displayMd, { color: palette.foreground }]}>
          {title}
        </Text>
        {onSeeAll ? (
          <Press onPress={onSeeAll} accessibilityLabel={`See all, ${title}`} style={styles.seeAll}>
            <Text style={[type.label, { color: palette.body }]}>See all</Text>
            <ArrowRight size={15} color={palette.body} strokeWidth={1.8} />
          </Press>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function Rail({ snap, children }: { snap?: number; children: React.ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={snap}
      decelerationRate={snap ? 'fast' : 'normal'}
      contentContainerStyle={styles.rail}
    >
      {children}
    </ScrollView>
  );
}

function SellPanel({ onPress }: { onPress: () => void }) {
  return (
    <View style={[styles.section, styles.sell]}>
      <Image
        source={require('@/assets/images/landing/goods.jpg')}
        style={styles.sellPhoto}
        contentFit="cover"
        accessible={false}
      />
      <Text style={[type.displayMd, styles.sellTitle]}>Trying to pass down your items?</Text>
      <Text style={[type.body, styles.sellBody]}>Sell them to other students on campus.</Text>
      <Button label="Sell now" onPress={onPress} style={styles.sellButton} />
    </View>
  );
}

function HomeSkeleton({ width }: { width: number }) {
  return (
    <View accessibilityLabel="Loading listings" style={[styles.section, { paddingHorizontal: spacing.base }]}>
      <Skeleton style={{ width: 120, height: 26, marginBottom: spacing.md }} />
      <View style={{ flexDirection: 'row', gap: spacing.base }}>
        {[0, 1].map((i) => (
          <View key={i} style={{ width, gap: spacing.xs }}>
            <Skeleton style={{ aspectRatio: 0.92, borderRadius: radius.xl }} />
            <Skeleton style={{ width: 72, height: 20, marginTop: spacing.xxs }} />
            <Skeleton style={{ width: '70%', height: 14 }} />
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  intro: { paddingHorizontal: spacing.base, paddingTop: spacing.xl, paddingBottom: spacing.sm },
  headline: { color: palette.foreground, marginBottom: spacing.md },
  section: { marginTop: spacing.xxl },
  sectionHead: {
    minHeight: 44,
    paddingHorizontal: spacing.base,
    marginBottom: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  seeAll: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  rail: { paddingHorizontal: spacing.base, gap: spacing.base },
  grid: {
    paddingHorizontal: spacing.base,
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.sm,
    rowGap: spacing.lg,
  },
  seeAllButton: { marginHorizontal: spacing.base, marginTop: spacing.xl },
  sell: { paddingHorizontal: spacing.base },
  sellPhoto: { width: '100%', aspectRatio: 1.6, borderRadius: radius.xl },
  sellTitle: { color: palette.foreground, marginTop: spacing.md },
  sellBody: { color: palette.body, marginTop: spacing.xs },
  sellButton: { marginTop: spacing.md, alignSelf: 'flex-start' },
});
