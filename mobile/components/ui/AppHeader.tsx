import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { palette, spacing, type } from '@/theme';
import { IconButton } from './IconButton';

interface Props {
  title?: string;
  back?: boolean;
  onBack?: () => void;
  trailing?: React.ReactNode;
  centerNode?: React.ReactNode;
  borderless?: boolean;
}

/** Navigation bar for pushed screens. */
export function AppHeader({ title, back, onBack, trailing, centerNode, borderless }: Props) {
  const router = useRouter();
  const goBack = () => {
    if (onBack) onBack();
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  return (
    <View style={[styles.bar, !borderless && styles.border]}>
      <View style={styles.side}>
        {back ? (
          <IconButton label="Go back" onPress={goBack}>
            <ChevronLeft color={palette.foreground} size={24} strokeWidth={1.6} />
          </IconButton>
        ) : null}
      </View>
      <View style={styles.center}>
        {centerNode ??
          (title ? (
            <Text accessibilityRole="header" numberOfLines={1} style={[type.titleMd, { color: palette.foreground }]}>
              {title}
            </Text>
          ) : null)}
      </View>
      <View style={[styles.side, styles.trailing]}>{trailing}</View>
    </View>
  );
}

/** Large title for the top of a tab. */
export function ScreenTitle({ title, trailing }: { title: string; trailing?: React.ReactNode }) {
  return (
    <View style={styles.titleRow}>
      <Text accessibilityRole="header" style={[type.displayLg, { color: palette.foreground, flex: 1 }]}>
        {title}
      </Text>
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.xxs,
    backgroundColor: palette.background,
  },
  border: { borderBottomWidth: 1, borderBottomColor: palette.border },
  side: { minWidth: 88, flexDirection: 'row' },
  trailing: { justifyContent: 'flex-end' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  titleRow: {
    minHeight: 60,
    paddingHorizontal: spacing.base,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
});
