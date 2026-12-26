import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { palette, spacing, type } from '@/theme';
import { AppHeader, Button } from '@/components/ui';
import { useAuth } from '@/lib/auth-context';
import { paymentsApi } from '@/lib/api';
import { completeStripeConnectOnboarding } from '@/lib/stripeConnect';

export default function StripeConnectReturn() {
  const router = useRouter();
  const { status } = useLocalSearchParams<{ status?: string }>();
  const { isLoaded } = useAuth();
  const [message, setMessage] = useState('Checking your Stripe account…');
  const [busy, setBusy] = useState(true);
  const loadGen = useRef(0);

  useEffect(() => {
    if (!isLoaded) return;
    const gen = ++loadGen.current;

    (async () => {
      try {
        if (status === 'refresh') {
          const result = await completeStripeConnectOnboarding();
          if (gen !== loadGen.current) return;
          setMessage(
            result.linked
              ? 'Stripe is connected. You can accept protected payments.'
              : 'Stripe still needs a few details before payouts can turn on.',
          );
          return;
        }

        const result = await paymentsApi.connectStatus();
        if (gen !== loadGen.current) return;
        setMessage(
          result.linked
            ? 'Stripe is connected. You can accept protected payments.'
            : 'Stripe onboarding is not finished yet. You can resume it from your profile.',
        );
      } catch (e) {
        if (gen !== loadGen.current) return;
        setMessage(e instanceof Error ? e.message : 'Could not confirm Stripe setup.');
      } finally {
        if (gen === loadGen.current) setBusy(false);
      }
    })();
  }, [status, isLoaded]);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: palette.background }}>
      <AppHeader back title="Stripe" />
      <View style={{ flex: 1, padding: spacing.base, justifyContent: 'center' }}>
        {busy ? <ActivityIndicator color={palette.foreground} /> : null}
        <Text style={[type.body, { color: palette.foreground, textAlign: 'center', marginTop: spacing.base }]}>
          {message}
        </Text>
        {!busy ? (
          <Button
            label="Back to profile"
            onPress={() => router.replace('/(tabs)/profile')}
            style={{ marginTop: spacing.xl }}
          />
        ) : null}
      </View>
    </SafeAreaView>
  );
}
