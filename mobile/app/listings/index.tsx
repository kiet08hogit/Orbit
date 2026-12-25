import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '@/lib/auth-context';
import { Check, Filter, Search } from 'lucide-react-native';
import { palette, spacing, type, categoryLabels, radius } from '@/theme';
import { Screen, EmptyState, AppHeader, Input } from '@/components/ui';
import { ListingCard } from '@/components/ListingCard';
import { listingsApi, usersApi } from '@/lib/api';
import type { Listing, ListingCategory } from '@/lib/types';

const CATEGORIES: ListingCategory[] = [
  'DORM',
  'SUBLEASE',
  'CLOTHES',
  'SCHOOL',
  'LEISURE',
  'ACCESSORIES',
  'OTHER',
  'SERVICES',
];

const PRICE_FILTERS = [
  { id: 'all', label: 'All' },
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
  ALL: { title: 'All products', description: 'Sell your items quickly and safely to other students on campus.' },
};

export default function BrowseListings() {
  const params = useLocalSearchParams<{ category?: string; q?: string }>();
  const category = parseCategory(params.category);
  const submittedQuery = params.q ?? '';
  const { isSignedIn } = useAuth();
  const [query, setQuery] = useState(submittedQuery);
  const [data, setData] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [priceFilter, setPriceFilter] = useState<PriceFilter>('all');
  const [campusFilter, setCampusFilter] = useState<CampusFilter>('all');
  const [campusName, setCampusName] = useState<string | undefined>();

  const router = useRouter();

  useEffect(() => {
    setQuery(params.q ?? '');
  }, [params.q]);

  useEffect(() => {
    if (!isSignedIn) {
      setCampusName(undefined);
      setCampusFilter('all');
      return;
    }
    usersApi
      .me()
      .then((user) => setCampusName(user.university ?? undefined))
      .catch((e: any) => {
        if (e?.response?.status === 409) {
          const message = e.response?.data?.message;
          Alert.alert(
            'Account unavailable',
            typeof message === 'string' ? message : 'This email is already associated with an existing Orbit account.',
          );
        }
        setCampusName(undefined);
      });
  }, [isSignedIn]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = submittedQuery.trim()
        ? await listingsApi.recommendations(submittedQuery.trim(), category)
        : await listingsApi.all({ category });
      setData(result);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reach Orbit');
    } finally {
      setLoading(false);
    }
  }, [category, submittedQuery]);

  useEffect(() => {
    load();
  }, [load]);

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
  const filtersActive = priceFilter !== 'all' || campusFilter === 'campus';

  const submitSearch = () => {
    router.setParams({ q: query.trim() });
  };

  return (
    <Screen padded={false}>
      <AppHeader back />
      <View style={styles.searchWrap}>
        <Input
          variant="pill"
          placeholder="Search products…"
          value={query}
          onChangeText={setQuery}
          returnKeyType="search"
          onSubmitEditing={submitSearch}
          accessibilityLabel="Search products"
          leadingIcon={<Search color={palette.mutedForeground} size={16} strokeWidth={1.6} />}
        />
      </View>
      <Pressable
        onPress={() => setShowFilters((open) => !open)}
        style={styles.filterBar}
        accessibilityRole="button"
        accessibilityState={{ expanded: showFilters }}
      >
        <View style={styles.filterLabel}>
          <Filter color={palette.foreground} size={16} strokeWidth={2} />
          <Text style={styles.filterText}>Filters</Text>
        </View>
        <Text style={styles.filterState}>{showFilters ? 'Hide' : filtersActive ? 'On' : 'Show'}</Text>
      </Pressable>

      {showFilters ? (
        <ScrollView
          style={styles.filtersScroll}
          contentContainerStyle={styles.filters}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.legend}>CAMPUS</Text>
          <FilterRow
            label="All"
            checked={campusFilter === 'all'}
            onPress={() => setCampusFilter('all')}
          />
          <FilterRow
            label={campusName ? `@ ${campusName}` : 'Sign in to filter by campus'}
            checked={campusFilter === 'campus'}
            disabled={!campusName}
            onPress={() => setCampusFilter('campus')}
          />
          <Text style={[styles.legend, { marginTop: spacing.lg }]}>PRICES</Text>
          {PRICE_FILTERS.map((price) => (
            <FilterRow
              key={price.id}
              label={price.label}
              checked={priceFilter === price.id}
              onPress={() => setPriceFilter(price.id)}
            />
          ))}
          <Text style={[styles.legend, { marginTop: spacing.lg }]}>CATEGORIES</Text>
          <FilterRow
            label="All products"
            checked={!category}
            onPress={() => router.setParams({ category: '' })}
          />
          {CATEGORIES.map((cat) => (
            <FilterRow
              key={cat}
              label={cat === 'CLOTHES' ? 'Clothes' : categoryLabels[cat] || cat}
              checked={category === cat}
              onPress={() => router.setParams({ category: cat })}
            />
          ))}
        </ScrollView>
      ) : null}

      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={palette.foreground} />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          numColumns={1}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <View style={styles.pageHead}>
              <Text style={styles.pageTitle}>{submittedQuery ? 'Search results' : copy.title}</Text>
              <Text style={styles.pageBody}>
                {submittedQuery
                  ? `${filtered.length} ${filtered.length === 1 ? 'listing' : 'listings'} matching “${submittedQuery}”`
                  : copy.description}
              </Text>
              {!submittedQuery ? (
                <Text style={styles.pageCount}>
                  {filtered.length} {filtered.length === 1 ? 'listing' : 'listings'}
                </Text>
              ) : null}
              {submittedQuery ? (
                <Pressable
                  onPress={() => router.setParams({ q: '' })}
                  style={styles.clearBtn}
                >
                  <Text style={styles.clearLabel}>Clear search</Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => router.push('/add-product')}
                  style={({ pressed }) => [styles.sellBtn, pressed && { opacity: 0.9 }]}
                >
                  <Text style={styles.sellBtnLabel}>Sell now</Text>
                </Pressable>
              )}
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              eyebrow="QUIET ORBIT"
              title="No listings found"
              body={
                error
                  ? `Couldn't reach Orbit (${error}). Pull to retry.`
                  : filtersActive
                    ? 'Nothing matches these filters. Clear one to see more listings.'
                    : 'There are currently no items available in this category.'
              }
              actionLabel="Clear filters"
              onAction={() => {
                setQuery('');
                setPriceFilter('all');
                setCampusFilter('all');
                router.setParams({ category: '', q: '' });
              }}
            />
          }
          renderItem={({ item }) => <ListingCard listing={item} variant="listing" />}
        />
      )}
    </Screen>
  );
}

function FilterRow({
  label,
  checked,
  disabled,
  onPress,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      style={styles.filterRow}
      accessibilityRole="radio"
      accessibilityState={{ checked, disabled }}
    >
      <View style={[styles.check, checked && styles.checkOn, disabled && { opacity: 0.4 }]}>
        {checked ? <Check color={palette.background} size={12} strokeWidth={2.5} /> : null}
      </View>
      <Text style={[styles.filterOption, checked && styles.filterOptionOn, disabled && { opacity: 0.4 }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  filterBar: {
    marginHorizontal: spacing.base,
    marginTop: spacing.base,
    minHeight: 40,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.card,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  filterLabel: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  filterText: { ...type.body, color: palette.foreground, fontWeight: '500' },
  filterState: { ...type.bodySm, color: palette.mutedForeground },
  searchWrap: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
  },
  filtersScroll: {
    maxHeight: '42%',
    marginTop: spacing.base,
  },
  filters: {
    marginHorizontal: spacing.base,
    paddingBottom: spacing.sm,
  },
  legend: {
    ...type.captionUpper,
    color: palette.foreground,
    marginBottom: spacing.sm,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 36,
  },
  check: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: palette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: palette.foreground, borderColor: palette.foreground },
  filterOption: { ...type.bodySm, color: palette.mutedForeground },
  filterOptionOn: { color: palette.foreground },
  pageHead: {
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  pageTitle: {
    ...type.titleMd,
    fontSize: 28,
    lineHeight: 34,
    color: palette.foreground,
  },
  pageBody: {
    ...type.body,
    color: palette.mutedForeground,
  },
  pageCount: {
    ...type.bodySm,
    color: palette.mutedForeground,
    marginTop: spacing.xs,
  },
  sellBtn: {
    alignSelf: 'stretch',
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: palette.foreground,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    marginTop: spacing.sm,
  },
  sellBtnLabel: {
    ...type.button,
    color: palette.background,
    fontFamily: type.titleMd.fontFamily,
  },
  clearBtn: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.base,
  },
  clearLabel: {
    ...type.button,
    color: palette.foreground,
  },
  list: {
    padding: spacing.base,
    paddingBottom: spacing.xxl,
    gap: spacing.base,
  },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
