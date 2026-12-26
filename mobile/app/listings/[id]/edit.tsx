import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { categoryLabels, palette, spacing, type } from '@/theme';
import { AppHeader, Input, Button, LoadError, Pill, Skeleton } from '@/components/ui';
import { BottomBar } from '@/components/BottomBar';
import { useAuth } from '@/lib/auth-context';
import { listingsApi } from '@/lib/api';
import type { Listing, ListingCategory, ListingStatus } from '@/lib/types';

const CATEGORIES: ListingCategory[] = [
  'DORM',
  'SUBLEASE',
  'CLOTHES',
  'SCHOOL',
  'LEISURE',
  'ACCESSORIES',
  'SERVICES',
  'OTHER',
];

const STATUSES: { key: ListingStatus; label: string }[] = [
  { key: 'ACTIVE', label: 'Active' },
  { key: 'SOLD', label: 'Sold' },
  { key: 'RESERVED', label: 'Reserved' },
  { key: 'REMOVED', label: 'Removed' },
];

export default function EditListing() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { isLoaded: authLoaded } = useAuth();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState<ListingCategory>('OTHER');
  const [status, setStatus] = useState<ListingStatus>('ACTIVE');
  const loadGen = useRef(0);
  const idRef = useRef(id);
  idRef.current = id;

  const load = useCallback(() => {
    if (!id || !authLoaded) return;
    const gen = ++loadGen.current;
    const requestedId = id;
    const current = () => gen === loadGen.current && requestedId === idRef.current;
    setLoading(true);
    setFailed(false);
    listingsApi
      .get(id)
      .then((l: Listing) => {
        if (!current()) return;
        setTitle(l.title);
        setDescription(l.description);
        setPrice(String(l.price));
        setCategory(l.category);
        setStatus(l.status);
        setLoaded(true);
      })
      .catch(() => {
        if (!current()) return;
        setLoaded(false);
        setFailed(true);
      })
      .finally(() => {
        if (current()) setLoading(false);
      });
  }, [id, authLoaded]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    if (!id || !loaded) return;
    if (!title.trim() || !price.trim()) {
      Alert.alert('Almost there', 'Title and price are required.');
      return;
    }
    setSaving(true);
    try {
      await listingsApi.update(id, {
        title: title.trim(),
        description: description.trim(),
        price: parseFloat(price),
        category,
        status,
      });
      router.back();
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    Alert.alert('Delete listing', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await listingsApi.delete(id!);
            router.replace('/(tabs)/home');
          } catch (e) {
            Alert.alert('Could not delete', e instanceof Error ? e.message : 'Try again.');
          }
        },
      },
    ]);
  };

  if (!authLoaded || loading) {
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: palette.background }}>
        <AppHeader back title="Edit listing" />
        <View accessibilityLabel="Loading listing" style={[styles.scroll, { gap: spacing.lg }]}>
          {[48, 48, 112].map((height, i) => (
            <Skeleton key={i} style={{ height }} />
          ))}
        </View>
      </SafeAreaView>
    );
  }

  if (failed || !loaded) {
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: palette.background }}>
        <AppHeader back title="Edit listing" />
        <LoadError what="This listing" onRetry={load} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: palette.background }}>
      <AppHeader back title="Edit listing" />
      <ScrollView contentContainerStyle={styles.scroll} automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled">
        <Input label="Title" value={title} onChangeText={setTitle} maxLength={80} />
        <Input
          label="Price"
          value={price}
          onChangeText={setPrice}
          keyboardType="numeric"
          containerStyle={{ marginTop: spacing.lg }}
          leadingIcon={<Text style={[type.bodyLg, { color: palette.body }]}>$</Text>}
        />
        <Input
          label="Description"
          value={description}
          onChangeText={setDescription}
          multiline
          containerStyle={{ marginTop: spacing.lg }}
        />

        <Text style={[type.label, styles.label, { marginTop: spacing.lg }]}>Category</Text>
        <View style={styles.pillRow}>
          {CATEGORIES.map((c) => (
            <Pill
              key={c}
              label={categoryLabels[c]}
              selected={category === c}
              onPress={() => setCategory(c)}
            />
          ))}
        </View>

        <Text style={[type.label, styles.label, { marginTop: spacing.lg }]}>Status</Text>
        <View style={styles.pillRow}>
          {STATUSES.map((s) => (
            <Pill key={s.key} label={s.label} selected={status === s.key} onPress={() => setStatus(s.key)} />
          ))}
        </View>

        <Pressable onPress={remove} accessibilityRole="button" style={styles.delete}>
          <Text style={[type.button, { color: palette.error }]}>Delete listing</Text>
        </Pressable>
      </ScrollView>
      <BottomBar>
        <Button label="Save changes" loading={saving} onPress={save} style={{ flex: 1 }} />
      </BottomBar>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: spacing.base, paddingTop: spacing.lg, paddingBottom: spacing.xxl },
  label: { color: palette.foreground, marginBottom: spacing.xs },
  delete: { minHeight: 48, marginTop: spacing.xl, justifyContent: 'center', alignSelf: 'flex-start' },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
