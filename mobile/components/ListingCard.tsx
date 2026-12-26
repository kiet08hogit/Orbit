import React, { useEffect, useState } from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { BadgeCheck, Heart, ImageOff } from 'lucide-react-native';
import { palette, radius, spacing, type } from '@/theme';
import { Press } from '@/components/ui';
import type { Listing, ListingStatus } from '@/lib/types';
import { formatPrice } from '@/lib/format';
import { getImageUrl, listingsApi } from '@/lib/api';

const STATUS: Record<ListingStatus, string> = {
  ACTIVE: 'Active',
  SOLD: 'Sold',
  RESERVED: 'Reserved',
  PENDING_PAYMENT: 'Payment pending',
  REMOVED: 'Removed',
};

interface Props {
  listing: Listing;
  /**
   * `grid` stacks the copy under a square photo, `feature` does the same at a
   * larger size, and `row` puts a thumbnail beside the copy.
   */
  variant?: 'grid' | 'feature' | 'row';
  initialSaved?: boolean;
  savedUnknown?: boolean;
  /** Your own listing: shows its status and has nothing to save. */
  own?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function ListingCard({ listing, variant = 'grid', initialSaved = false, savedUnknown, own, style }: Props) {
  const router = useRouter();
  const [saved, setSaved] = useState(initialSaved);
  useEffect(() => {
    if (!savedUnknown || initialSaved) setSaved(initialSaved);
  }, [initialSaved, savedUnknown]);
  const row = variant === 'row';
  const feature = variant === 'feature';
  const savedStateUnknown = !!savedUnknown && !saved;

  const toggleSave = async () => {
    const next = savedStateUnknown ? true : !saved;
    setSaved(next);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      await listingsApi.swipe(listing.id, next ? 'LIKE' : 'SKIP');
    } catch {
      setSaved(!next);
    }
  };

  const heart = (
    <Press
      onPress={toggleSave}
      scaleTo={0.88}
      accessibilityLabel={
        savedStateUnknown ? 'Saved state unavailable' : saved ? 'Remove from wishlist' : 'Save to wishlist'
      }
      accessibilityState={{ selected: savedStateUnknown ? undefined : saved }}
      style={[styles.heartTarget, !row && styles.heartOnPhoto]}
    >
      <View style={[styles.heart, row && styles.heartPlain]}>
        <Heart
          size={18}
          color={savedStateUnknown ? palette.mutedForeground : palette.foreground}
          fill={saved ? palette.foreground : savedStateUnknown ? palette.mutedForeground : 'transparent'}
          strokeWidth={1.8}
        />
      </View>
    </Press>
  );

  return (
    <View style={[row && styles.row, style]}>
      <Press
        onPress={() => router.push(`/listings/${listing.id}` as any)}
        scaleTo={0.98}
        accessibilityLabel={`${listing.title}, ${formatPrice(listing.price)}`}
        style={row && styles.rowPress}
      >
        <ListingPhoto
          url={listing.images?.[0]?.url}
          style={row ? styles.thumb : feature ? styles.featurePhoto : styles.photo}
        />
        <View style={row ? styles.rowCopy : styles.copy}>
          <Text style={[feature ? type.displaySm : type.titleSm, styles.price]}>{formatPrice(listing.price)}</Text>
          <Text numberOfLines={row ? 2 : 1} style={[type.body, styles.title, feature && styles.featureTitle]}>
            {listing.title}
          </Text>
          {own ? (
            <Text style={[type.bodySm, styles.university]}>{STATUS[listing.status]}</Text>
          ) : listing.seller?.university || listing.seller?.isEduVerified ? (
            <View style={styles.seller}>
              <Text numberOfLines={1} style={[type.bodySm, styles.university]}>
                {listing.seller?.university ?? 'Verified student'}
              </Text>
              {listing.seller?.isEduVerified ? (
                <BadgeCheck size={14} color={palette.body} strokeWidth={1.8} accessibilityLabel="Verified student" />
              ) : null}
            </View>
          ) : null}
        </View>
      </Press>
      {own ? null : heart}
    </View>
  );
}

/** Listing image with a quiet placeholder when there is no photo. */
export function ListingPhoto({ url, style }: { url?: string; style?: StyleProp<ViewStyle> }) {
  const uri = getImageUrl(url);
  return (
    <View style={[styles.photoBase, style]}>
      {uri ? (
        <Image source={{ uri }} style={styles.fill} contentFit="cover" transition={200} />
      ) : (
        <ImageOff color={palette.mutedForeground} size={24} strokeWidth={1.5} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
  photoBase: {
    overflow: 'hidden',
    borderRadius: radius.lg,
    backgroundColor: palette.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photo: { width: '100%', aspectRatio: 1 },
  featurePhoto: { width: '100%', aspectRatio: 0.92, borderRadius: radius.xl },
  thumb: { width: 88, height: 88 },
  copy: { paddingTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowPress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.base, paddingVertical: spacing.sm },
  rowCopy: { flex: 1 },
  price: { color: palette.foreground, fontVariant: ['tabular-nums'] },
  title: { color: palette.body, marginTop: 2 },
  featureTitle: { color: palette.foreground, fontSize: 16, marginTop: 4 },
  seller: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  university: { color: palette.mutedForeground, flexShrink: 1 },
  heartTarget: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  heartOnPhoto: { position: 'absolute', top: 4, right: 4 },
  heart: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heartPlain: { backgroundColor: 'transparent' },
});
