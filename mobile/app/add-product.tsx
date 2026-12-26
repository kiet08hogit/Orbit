import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { ImagePlus, Sparkles, X } from 'lucide-react-native';
import { categoryLabels, palette, radius, spacing, type } from '@/theme';
import { AppHeader, Input, Button, ListGroup, Pill, ToggleRow } from '@/components/ui';
import { BottomBar } from '@/components/BottomBar';
import { useAuth } from '@/lib/auth-context';
import { listingsApi, paymentsApi } from '@/lib/api';
import type { ListingCategory } from '@/lib/types';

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

export default function AddProductScreen() {
  const router = useRouter();
  const { isLoaded } = useAuth();
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [category, setCategory] = useState<ListingCategory>('OTHER');
  const [images, setImages] = useState<string[]>([]);
  const [acceptsDirect, setAcceptsDirect] = useState(true);
  const [acceptsProtected, setAcceptsProtected] = useState(false);
  const [stripeLinked, setStripeLinked] = useState<boolean | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const stripeGen = useRef(0);

  useEffect(() => {
    if (!isLoaded) return;
    const gen = ++stripeGen.current;
    paymentsApi
      .connectStatus()
      .then((s) => {
        if (gen !== stripeGen.current) return;
        setStripeLinked(s.linked);
      })
      .catch(() => {
        if (gen !== stripeGen.current) return;
        setStripeLinked(false);
      });
  }, [isLoaded]);

  const pickImages = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      selectionLimit: 6 - images.length,
      quality: 0.8,
    });
    if (!res.canceled) {
      setImages((prev) => [...prev, ...res.assets.map((a) => a.uri)].slice(0, 6));
    }
  };

  const removeImage = (uri: string) => {
    setImages((prev) => prev.filter((u) => u !== uri));
  };

  const aiAutofill = async () => {
    if (images.length === 0) {
      Alert.alert('Add a photo first', 'AI autofill reads your first photo to draft the listing.');
      return;
    }
    setSuggesting(true);
    try {
      const form = new FormData();
      form.append('image', {
        uri: images[0],
        name: 'ai-photo.jpg',
        type: 'image/jpeg',
      } as unknown as Blob);
      const s = await listingsApi.aiSuggest(form);
      if (s.title) setTitle(s.title);
      if (s.description) setDescription(s.description);
      if (s.price !== undefined) setPrice(String(s.price));
      if (s.category && CATEGORIES.includes(s.category)) setCategory(s.category);
    } catch (e) {
      Alert.alert('AI autofill failed', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSuggesting(false);
    }
  };

  const submit = async () => {
    if (!title.trim() || !price.trim()) {
      Alert.alert('Almost there', 'Add a title and price to publish.');
      return;
    }
    if (!acceptsDirect && !acceptsProtected) {
      Alert.alert('Pick a payment option', 'Enable direct payment, protected payment, or both.');
      return;
    }
    setSubmitting(true);
    try {
      const form = new FormData();
      form.append('title', title.trim());
      form.append('description', description.trim());
      form.append('price', price.trim());
      form.append('category', category);
      if (location.trim()) form.append('location', location.trim());
      form.append('acceptsDirectPayment', String(acceptsDirect));
      form.append('acceptsProtectedPayment', String(acceptsProtected));
      images.forEach((uri, i) => {
        form.append('images', {
          uri,
          name: `photo-${i}.jpg`,
          type: 'image/jpeg',
        } as unknown as Blob);
      });
      await listingsApi.create(form);
      router.replace('/(tabs)/home');
    } catch (e) {
      Alert.alert(
        'Could not publish',
        e instanceof Error ? e.message : 'Try again in a moment.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: palette.background }}>
      <AppHeader back title="New listing" />
      <ScrollView contentContainerStyle={styles.scroll} automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled">
        {/* Image grid */}
        <View style={styles.photoHead}>
          <Text style={[type.label, { color: palette.foreground }]}>Photos</Text>
          <Text style={[type.bodySm, { color: palette.body }]}>{images.length} of 6</Text>
        </View>
        <View style={styles.imageGrid}>
          {images.map((uri) => (
            <View key={uri} style={styles.imageCell}>
              <Image source={{ uri }} style={styles.image} contentFit="cover" />
              <Pressable
                onPress={() => removeImage(uri)}
                style={styles.removeBtn}
                accessibilityLabel="Remove photo"
                hitSlop={8}
              >
                <X color={palette.foreground} size={14} strokeWidth={2} />
              </Pressable>
            </View>
          ))}
          {images.length < 6 ? (
            <Pressable
              onPress={pickImages}
              style={[images.length === 0 ? styles.addFirst : styles.imageCell, styles.addCell]}
              accessibilityRole="button"
              accessibilityLabel="Add photo"
            >
              <ImagePlus color={palette.body} size={22} strokeWidth={1.6} />
              <Text style={[type.bodySm, { color: palette.body, marginTop: 6 }]}>
                {images.length === 0 ? 'Add photos' : 'Add more'}
              </Text>
            </Pressable>
          ) : null}
        </View>

        <Button
          label="Fill in details from photo"
          variant="outline"
          loading={suggesting}
          onPress={aiAutofill}
          fullWidth
          icon={<Sparkles color={palette.foreground} size={16} strokeWidth={1.8} />}
          style={{ marginTop: spacing.lg }}
        />

        {/* Form fields */}
        <Input
          label="Title"
          placeholder="What are you listing?"
          value={title}
          onChangeText={setTitle}
          maxLength={80}
          containerStyle={{ marginTop: spacing.xl }}
        />

        <View style={styles.row}>
          <Input
            label="Price"
            placeholder="0"
            value={price}
            onChangeText={setPrice}
            keyboardType="numeric"
            containerStyle={{ flex: 1 }}
            leadingIcon={<Text style={[type.bodyLg, { color: palette.body }]}>$</Text>}
          />
          <Input
            label="Meetup spot"
            placeholder="e.g. Student Center"
            value={location}
            onChangeText={setLocation}
            containerStyle={{ flex: 1.4 }}
          />
        </View>

        <Text style={[type.label, styles.label, { marginTop: spacing.lg }]}>Category</Text>
        <View style={styles.categoryRow}>
          {CATEGORIES.map((c) => (
            <Pill
              key={c}
              label={categoryLabels[c]}
              selected={category === c}
              onPress={() => setCategory(c)}
            />
          ))}
        </View>

        <Input
          label="Description"
          placeholder="Condition, age, why you're passing it on"
          value={description}
          onChangeText={setDescription}
          multiline
          numberOfLines={5}
          containerStyle={{ marginTop: spacing.lg }}
        />

        {/* Payments */}
        <View style={{ marginTop: spacing.xl }}>
          <ListGroup title="How you get paid">
            <ToggleRow
              title="Direct payment"
              body="Cash, Venmo or Zelle. You arrange it."
              value={acceptsDirect}
              onChange={setAcceptsDirect}
            />
            <ToggleRow
              title="Protected payment"
              body={
                stripeLinked === false
                  ? 'Connect Stripe from your profile to turn this on.'
                  : 'The buyer pays in Orbit. Funds release at the meetup.'
              }
              value={acceptsProtected}
              onChange={setAcceptsProtected}
              disabled={stripeLinked === false}
            />
          </ListGroup>
        </View>
      </ScrollView>
      <BottomBar>
        <Button label="Publish listing" loading={submitting} onPress={submit} style={{ flex: 1 }} />
      </BottomBar>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    padding: spacing.base,
    paddingBottom: spacing.xxl,
  },
  label: { color: palette.foreground, marginBottom: spacing.xs },
  photoHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.xs },
  imageGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  imageCell: {
    width: '31.5%',
    aspectRatio: 1,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: palette.card,
  },
  image: { width: '100%', height: '100%' },
  addCell: {
    borderWidth: 1,
    borderColor: palette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addFirst: { width: '100%', height: 150, borderRadius: radius.md, backgroundColor: palette.card },
  removeBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.scrimStrong,
  },
  row: { flexDirection: 'row', gap: spacing.base, marginTop: spacing.lg },
  categoryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
});
