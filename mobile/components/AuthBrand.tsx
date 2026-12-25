import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { palette, spacing } from '@/theme';
import { IconButton } from '@/components/ui';

/** Back control and logo above the sign-in and sign-up forms. */
export function AuthBrand() {
  const router = useRouter();
  return (
    <>
      <View style={styles.bar}>
        <IconButton
          label="Go back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        >
          <ChevronLeft color={palette.foreground} size={24} strokeWidth={1.6} />
        </IconButton>
      </View>
      <Image
        source={require('@/assets/images/landing/orbit-logo-transparent.png')}
        style={styles.logo}
        contentFit="contain"
        accessibilityLabel="Orbit"
      />
    </>
  );
}

const styles = StyleSheet.create({
  bar: { minHeight: 52, marginLeft: -spacing.sm, justifyContent: 'center' },
  logo: { width: 72, height: 72, marginTop: spacing.lg, marginLeft: -14, marginBottom: spacing.xs },
});
