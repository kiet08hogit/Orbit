import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '@/lib/auth-context';
import { Check, SlidersHorizontal } from 'lucide-react-native';
import { palette, spacing, type, radius } from '@/theme';
import { AppHeader, Button, CountBadge, EmptyState, ListGroup, ListRow, LoadError, Press, Screen, SkeletonGrid } from '@/components/ui';
import { CATEGORIES, CategoryChips } from '@/components/CategoryChips';
import { ListingCard } from '@/components/ListingCard';
import { SearchField } from '@/components/SearchField';
import { useSavedListings } from '@/hooks/useSavedListings';
import { listingsApi, usersApi } from '@/lib/api';
import type { Listing, ListingCategory } from '@/lib/types';

const PRICE_FILTERS = [
  { id: 'all', label: 'Any price' },
  { id: '0-50', label: '$0 to $50' },
  { id: '50-100', label: '$50 to $100' },
  { id: '100-300', label: '$100 to $300' },
  { id: '300+', label: '$300+' },
] as const;

type PriceFilter = (typeof PRICE_FILTERS)[number]['id'];
type CampusFilter = 'all' | 'campus';

function parseCategory(raw?: string): ListingCategory | undefined {
  if (!raw) return undefined;
  return CATEGORIES.includes(raw as ListingCategory) ? (raw as ListingCategory) : undefined;
}

function matchesPrice(price: number, filter: PriceFilter) {
  if (filter === '0-50') return price <= 50;
  if (filter === '50-100') return price >= 50 && price <= 100;
  if (filter === '100-300') return price >= 100 && price <= 300;
  if (filter === '300+') return price >= 300;
  return true;
}

const CATEGORY_COPY: Record<string, { title: string; description: string }> = {
  DORM: { title: 'Dorm essentials', description: 'Move in and settle with all the essentials.' },
  SUBLEASE: { title: 'Subleases', description: 'Find a spot or sublet yours.' },
  CLOTHES: { title: 'Clothing and apparel', description: 'Refresh your wardrobe with great finds on campus.' },
  SCHOOL: { title: 'School supplies', description: 'Everything you need for your classes, for less.' },
  LEISURE: { title: 'Leisure and hobbies', description: 'Find gear and tickets for your weekend adventures.' },
  ACCESSORIES: { title: 'Accessories', description: 'Complete your look with the perfect accessories.' },
  SERVICES: { title: 'Services', description: 'Find tutoring, moving help, and more.' },
  OTHER: { title: 'Other', description: 'Everything else students are passing along.' },
  ALL: { title: 'All listings', description: 'Everything students are passing on right now.' },
};

export default function BrowseListings() {
  const params = useLocalSearchParams<{ category?: string; q?: string }>();
  const category = parseCategory(params.category);
  const submittedQuery = params.q ?? '';
  const { isSignedIn, isLoaded } = useAuth();
  const saved = useSavedListings();
  const [query, setQuery] = useState(submittedQuery);
  const [data, setData] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [priceFilter, setPriceFilter] = useState<PriceFilter>('all');
  const [campusFilter, setCampusFilter] = useState<CampusFilter>('all');
  const [campusName, setCampusName] = useState<string | undefined>();
  const [campusLoaded, setCampusLoaded] = useState(false);
  const [campusFailed, setCampusFailed] = useState(false);

  const [refreshing, setRefreshing] = useState(false);
  const categoryRef = useRef(category);
  const queryRef = useRef(submittedQuery);
  const loadGen = useRef(0);
  const campusGen = useRef(0);
  categoryRef.current = category;
  queryRef.current = submittedQuery;

  const router = useRouter();
  const { width } = useWindowDimensions();
  const cardWidth = (width - spacing.base * 2 - spacing.sm) / 2;

  useEffect(() => {
    setQuery(params.q ?? '');
  }, [params.q]);

  const loadCampus = useCallback(() => {
    if (!isLoaded) return;
    const gen = ++campusGen.current;
    if (!isSignedIn) {
      setCampusName(undefined);
      setCampusFilter('all');
      setCampusLoaded(false);
      setCampusFailed(false);
      return;
    }
    setCampusLoaded(false);
    setCampusFailed(false);
    usersApi
      .me()
      .then((user) => {
        if (gen !== campusGen.current) return;
        setCampusName(user.university ?? undefined);
        setCampusLoaded(true);
      })
      .catch((e: any) => {
        if (gen !== campusGen.current) return;
        if (e?.response?.status === 409) {
          const message = e.response?.data?.message;
          Alert.alert(
            'Account unavailable',
            typeof message === 'string' ? message : 'This email is already associated with an existing Orbit account.',
          );
        }
        setCampusName(undefined);
        setCampusFailed(true);
      });
  }, [isLoaded, isSignedIn]);

  useEffect(() => {
    loadCampus();
  }, [loadCampus]);

  const load = useCallback(async () => {
    const gen = ++loadGen.current;
    const requestedCategory = category;
    const requestedQuery = submittedQuery;
    const stale = () =>
      gen !== loadGen.current ||
      requestedCategory !== categoryRef.current ||
      requestedQuery !== queryRef.current;
    try {
      const result = requestedQuery.trim()
        ? await listingsApi.recommendations(requestedQuery.trim(), requestedCategory)
        : await listingsApi.all({ category: requestedCategory });
      if (stale()) return;
      setData(result);
      setError(null);
    } catch (e) {
      if (stale()) return;
      setError(e instanceof Error ? e.message : 'Could not reach Orbit');
    } finally {
      if (!stale()) setLoading(false);
    }
  }, [category, submittedQuery]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    saved.reload();
    await load();
    setRefreshing(false);
  };

  const filtered = useMemo(
    () =>
      data.filter((listing) => {
        if (!matchesPrice(listing.price, priceFilter)) return false;
        if (campusFilter === 'campus') {
          return Boolean(campusName) && listing.seller?.university === campusName;
        }
        return true;
      }),
    [campusFilter, campusName, data, priceFilter],
  );

  const copy = CATEGORY_COPY[category ?? 'ALL'] ?? CATEGORY_COPY.ALL;
  const filterCount = Number(priceFilter !== 'all') + Number(campusFilter === 'campus');
  const countLabel = `${filtered.length} ${filtered.length === 1 ? 'listing' : 'listings'}`;

  const clearFilters = () => {
    setPriceFilter('all');
    setCampusFilter('all');
  };

  const submitSearch = () => {
    router.setParams({ q: query.trim() });
  };

  return (
    <Screen padded={false}>
      <AppHeader
        back
        borderless
        trailing={
          <Press
            onPress={() => router.push('/add-product')}
            accessibilityLabel="Sell an item"
            hitSlop={{ top: 4, bottom: 4 }}
            style={styles.sell}
          >
            <Text style={[type.label, { color: palette.onAccent }]}>Sell</Text>
          </Press>
        }
      />
      <View style={styles.searchRow}>
        <SearchField
          value={query}
          onChangeText={setQuery}
          onSubmit={submitSearch}
          onClear={() => {
            setQuery('');
            if (submittedQuery) router.setParams({ q: '' });
          }}
          style={{ flex: 1 }}
        />
        <Press
          onPress={() => setShowFilters(true)}
          accessibilityLabel={filterCount > 0 ? `Filters, ${filterCount} on` : 'Filters'}
          style={styles.filterButton}
        >
          <SlidersHorizontal color={palette.foreground} size={19} strokeWidth={1.7} />
          {filterCount > 0 ? <CountBadge count={filterCount} style={styles.filterBadge} /> : null}
        </Press>
      </View>
      <CategoryChips
        value={category}
        showAll
        onChange={(next) => router.setParams({ category: next ?? '' })}
      />

      <FlatList
        data={loading || error ? [] : filtered}
        extraData={[saved.ids, saved.failed]}
        keyExtractor={(item) => item.id}
        numColumns={2}
        columnWrapperStyle={{ gap: spacing.sm }}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.foreground} />
        }
        ListHeaderComponent={
          <View style={styles.pageHead}>
            <Text accessibilityRole="header" style={[type.displayMd, { color: palette.foreground }]}>
              {submittedQuery ? `Results for “${submittedQuery}”` : copy.title}
            </Text>
            <Text style={[type.body, { color: palette.body, marginTop: spacing.xxs }]}>
              {submittedQuery ? (loading || error ? ' ' : countLabel) : copy.description}
            </Text>
            {saved.failed ? <LoadError what="Saved listings" onRetry={saved.reload} /> : null}
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <View style={{ marginHorizontal: -spacing.base }}>
              <SkeletonGrid />
            </View>
          ) : error ? (
            <EmptyState
              title="Listings did not load"
              body="Check your connection, then try again."
              actionLabel="Try again"
              onAction={() => {
                setLoading(true);
                load();
              }}
            />
          ) : filterCount > 0 ? (
            <EmptyState
              title="Nothing matches these filters"
              body="Clear them to see more listings."
              actionLabel="Clear filters"
              onAction={clearFilters}
            />
          ) : submittedQuery ? (
            <EmptyState
              title="No matches"
              body="Try a shorter search or another category."
              actionLabel="Clear search"
              onAction={() => router.setParams({ category: '', q: '' })}
            />
          ) : (
            <EmptyState
              title="Nothing here yet"
              body="Have something that fits? List it for your campus."
              actionLabel="Sell an item"
              onAction={() => router.push('/add-product')}
            />
          )
        }
        renderItem={({ item }) => <ListingCard listing={item} initialSaved={saved.ids.has(item.id)} savedUnknown={saved.failed} style={{ width: cardWidth }} />}
      />

      <Modal
        visible={showFilters}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowFilters(false)}
      >
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <Text accessibilityRole="header" style={[type.displaySm, { color: palette.foreground }]}>
              Filters
            </Text>
            <Pressable
              onPress={clearFilters}
              disabled={filterCount === 0}
              accessibilityRole="button"
              style={styles.sheetClear}
            >
              <Text style={[type.label, { color: filterCount ? palette.foreground : palette.mutedForeground }]}>
                Clear
              </Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.sheetBody}>
            <ListGroup title="Campus">
              <FilterRow
                label="All campuses"
                checked={campusFilter === 'all'}
                onPress={() => setCampusFilter('all')}
              />
              {campusName ? (
                <FilterRow
                  label={campusName}
                  checked={campusFilter === 'campus'}
                  onPress={() => setCampusFilter('campus')}
                />
              ) : isLoaded && isSignedIn && campusFailed ? (
                <ListRow label="Your campus" detail="Try again" onPress={loadCampus} />
              ) : !isLoaded || (isSignedIn && !campusLoaded) ? (
                <ListRow label="Your campus" />
              ) : (
                <ListRow
                  label="Your campus"
                  detail={isSignedIn ? 'Your profile has no university yet.' : 'Sign in to filter by campus.'}
                />
              )}
            </ListGroup>
            <ListGroup title="Price">
              {PRICE_FILTERS.map((price) => (
                <FilterRow
                  key={price.id}
                  label={price.label}
                  checked={priceFilter === price.id}
                  onPress={() => setPriceFilter(price.id)}
                />
              ))}
            </ListGroup>
          </ScrollView>
          <View style={styles.sheetFoot}>
            <Button label={`Show ${countLabel}`} onPress={() => setShowFilters(false)} fullWidth />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function FilterRow({ label, checked, onPress }: { label: string; checked: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={styles.option}
      accessibilityRole="radio"
      accessibilityState={{ checked }}
    >
      <Text style={[type.titleSm, { flex: 1, color: checked ? palette.foreground : palette.body }]}>{label}</Text>
      {checked ? <Check color={palette.foreground} size={19} strokeWidth={2} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sell: {
    minHeight: 36,
    marginRight: spacing.sm,
    paddingHorizontal: spacing.base,
    borderRadius: radius.md,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingHorizontal: spacing.base,
    paddingBottom: spacing.xs,
  },
  filterButton: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBadge: { position: 'absolute', top: -6, right: -6 },
  list: {
    flexGrow: 1,
    paddingHorizontal: spacing.base,
    paddingBottom: spacing.section,
    gap: spacing.lg,
  },
  pageHead: { paddingTop: spacing.lg },
  sheet: { flex: 1, backgroundColor: palette.card, paddingTop: spacing.base },
  sheetHead: {
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetClear: { minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' },
  sheetBody: { padding: spacing.md, gap: spacing.xl },
  sheetFoot: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl, paddingTop: spacing.sm },
  option: { minHeight: 52, flexDirection: 'row', alignItems: 'center' },
});
