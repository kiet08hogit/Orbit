import React from 'react';
import { ScrollView } from 'react-native';
import { categoryLabels, spacing } from '@/theme';
import { Pill } from '@/components/ui';
import type { ListingCategory } from '@/lib/types';

/** Same order as frontend/app/ClientNav.tsx. */
export const CATEGORIES: ListingCategory[] = [
  'DORM',
  'SUBLEASE',
  'CLOTHES',
  'SCHOOL',
  'LEISURE',
  'ACCESSORIES',
  'OTHER',
  'SERVICES',
];

interface Props {
  value?: ListingCategory;
  /** Adds an "All" chip that clears the category. */
  showAll?: boolean;
  onChange: (category?: ListingCategory) => void;
}

export function CategoryChips({ value, showAll, onChange }: Props) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ flexGrow: 0, flexShrink: 0 }}
      contentContainerStyle={{ gap: spacing.xs, paddingHorizontal: spacing.base, paddingVertical: 4 }}
    >
      {showAll ? <Pill label="All" selected={!value} onPress={() => onChange(undefined)} /> : null}
      {CATEGORIES.map((c) => (
        <Pill key={c} label={categoryLabels[c]} selected={value === c} onPress={() => onChange(c)} />
      ))}
    </ScrollView>
  );
}
