import 'react-native-gesture-handler';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts as useInter, Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { useFonts as useMono, JetBrainsMono_400Regular, JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono';
import { useFonts as useSerif } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StripeProvider } from '@stripe/stripe-react-native';
import * as Linking from 'expo-linking';
import { palette, spacing, type } from '@/theme';
import { stripePublishableKey } from '@/lib/auth';
import { AuthProvider, useAuth } from '@/lib/auth-context';
import { isSupabaseConfigured } from '@/lib/supabase';
import { registerTokenGetter, usersApi } from '@/lib/api';
import { connectSocket, disconnectSocket } from '@/lib/socket';
import * as Notifications from 'expo-notifications';
import {
  clearHandledNotificationResponse,
  readLaunchNotificationRoute,
  registerForPushNotifications,
  resetHandledNotificationResponses,
  syncNotificationBadge,
  takeNotificationRoute,
} from '@/lib/push';
import { WelcomeMoment } from '@/components/WelcomeMoment';

SplashScreen.preventAutoHideAsync().catch(() => {});

const PROTECTED_ROOTS = [
  '(tabs)',
  'add-product',
  'checkout',
  'chat',
  'wishlist',
  'offers',
  'purchase-history',
  'settings',
  'notifications',
  'onboarding',
  'admin',
  'stripe-connect',
];

function AuthBridge({ children }: { children: React.ReactNode }) {
  const { getToken, isSignedIn, isLoaded } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const [onboarded, setOnboarded] = useState<boolean | null>(null);
  const [launchCheckDone, setLaunchCheckDone] = useState(false);
  const checkedRef = useRef(false);
  const launchRouteRef = useRef<string | null>(null);
  const landingRef = useRef(true);
  const launchCheckDoneRef = useRef(false);
  const launchNavKeyRef = useRef<string | undefined>(undefined);
  landingRef.current = !segments[0];

  const openSignedInLaunch = (route: string | null) => {
    const key = route ?? '';
    if (launchNavKeyRef.current === key) return;
    launchNavKeyRef.current = key;
    if (route) {
      router.replace('/(tabs)/home' as never);
      router.push(route as never);
    } else {
      router.replace('/(tabs)/home' as never);
    }
  };

  useEffect(() => {
    registerTokenGetter(async () => {
      try {
        return await getToken();
      } catch {
        return null;
      }
    });
  }, [getToken]);

  useEffect(() => {
    if (!isLoaded) return;
    (async () => {
      if (isSignedIn) {
        const token = await getToken();
        connectSocket(token);
        await registerForPushNotifications();
      } else {
        disconnectSocket();
      }
    })();
  }, [isLoaded, isSignedIn, getToken]);

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      launchRouteRef.current = null;
      launchCheckDoneRef.current = false;
      launchNavKeyRef.current = undefined;
      resetHandledNotificationResponses();
      setLaunchCheckDone(false);
      return;
    }

    let cancelled = false;
    const openFromResponse = (response: Notifications.NotificationResponse | null) => {
      const route = takeNotificationRoute(response);
      if (route) {
        if (landingRef.current) {
          launchRouteRef.current = route;
          if (launchCheckDoneRef.current) {
            openSignedInLaunch(route);
          }
        } else {
          router.push(route as never);
        }
      }
      if (response) clearHandledNotificationResponse().catch(() => {});
    };

    readLaunchNotificationRoute()
      .then((route) => {
        if (cancelled) return;
        if (route) launchRouteRef.current = route;
      })
      .finally(() => {
        if (!cancelled) {
          launchCheckDoneRef.current = true;
          setLaunchCheckDone(true);
        }
      });

    const received = Notifications.addNotificationReceivedListener(() => {
      syncNotificationBadge().catch(() => {});
    });
    const tapped = Notifications.addNotificationResponseReceivedListener((response) => {
      openFromResponse(response);
    });

    return () => {
      cancelled = true;
      received.remove();
      tapped.remove();
    };
  }, [isLoaded, isSignedIn, router]);

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      checkedRef.current = false;
      setOnboarded(null);
      return;
    }
    if (checkedRef.current) return;
    checkedRef.current = true;
    usersApi
      .me()
      .then((me) => {
        setOnboarded(me.onboardingComplete !== false);
        registerForPushNotifications()
          .then((token) => (token ? token : registerForPushNotifications()))
          .catch(() => {});
      })
      .catch((e: any) => {
        if (e?.response?.status === 409) {
          const message = e.response?.data?.message;
          Alert.alert(
            'Account unavailable',
            typeof message === 'string' ? message : 'This email is already associated with an existing Orbit account.',
          );
          return;
        }
        setOnboarded(true);
      });
  }, [isLoaded, isSignedIn]);

  useEffect(() => {
    if (!isLoaded) return;
    const root = segments[0] as string | undefined;
    const inAuthGroup = root === 'sign-in' || root === 'sign-up';
    const isLanding = !root;

    if (!isSignedIn) {
      if (root && PROTECTED_ROOTS.includes(root)) {
        router.replace('/sign-in');
      }
      return;
    }

    if (inAuthGroup || isLanding) {
      if (!launchCheckDone) return;
      openSignedInLaunch(launchRouteRef.current);
      return;
    }

    launchNavKeyRef.current = undefined;
    launchRouteRef.current = null;

    if (onboarded === false && root !== 'onboarding' && root !== 'privacy') {
      // They may have just finished it, so ask again before sending them back.
      let stale = false;
      usersApi
        .me()
        .then((me) => {
          if (stale) return;
          if (me.onboardingComplete === false) router.replace('/onboarding');
          else setOnboarded(true);
        })
        .catch(() => {
          if (!stale) setOnboarded(true);
        });
      return () => {
        stale = true;
      };
    }
  }, [isLoaded, isSignedIn, onboarded, segments, router, launchCheckDone]);

  return (
    <>
      {children}
      <WelcomeMoment isLoaded={isLoaded} isSignedIn={!!isSignedIn} />
    </>
  );
}

function MissingKeyScreen() {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: palette.background,
        alignItems: 'center',
        justifyContent: 'center',
        padding: spacing.xl,
      }}
    >
      <Text style={[type.displaySm, { color: palette.foreground, marginTop: spacing.sm, textAlign: 'center' }]}>
        Supabase key missing
      </Text>
      <Text style={[type.body, { color: palette.body, marginTop: spacing.xs, textAlign: 'center' }]}>
        Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY in mobile/.env and restart the dev server.
      </Text>
    </View>
  );
}

export default function RootLayout() {
  const [interReady] = useInter({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
  });
  const [monoReady] = useMono({
    JetBrainsMono_400Regular,
    JetBrainsMono_500Medium,
  });
  const [serifReady] = useSerif({
    InstrumentSerifItalic: require('../assets/fonts/InstrumentSerif-Italic.ttf'),
  });

  useEffect(() => {
    if (interReady && monoReady && serifReady) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [interReady, monoReady, serifReady]);

  if (!interReady || !monoReady || !serifReady) return null;

  if (!isSupabaseConfigured()) {
    return (
      <SafeAreaProvider>
        <StatusBar style="light" />
        <MissingKeyScreen />
      </SafeAreaProvider>
    );
  }

  let inner = (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: palette.background }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: palette.background },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ gestureEnabled: false, animation: 'fade' }} />
          <Stack.Screen name="onboarding" options={{ gestureEnabled: false, animation: 'fade' }} />
        </Stack>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );

  if (stripePublishableKey) {
    inner = (
      <StripeProvider
        publishableKey={stripePublishableKey}
        merchantIdentifier="merchant.com.orbit.mobile"
        urlScheme={Linking.createURL('')}
      >
        {inner}
      </StripeProvider>
    );
  }

  return (
    <AuthProvider>
      <AuthBridge>{inner}</AuthBridge>
    </AuthProvider>
  );
}
