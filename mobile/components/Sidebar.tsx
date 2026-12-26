import React, { useCallback, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import {
  Bell,
  Check,
  Clock,
  Heart,
  HelpCircle,
  Info,
  LogOut,
  Settings,
  Shield,
  Tag,
  Package,
  Wallet,
} from 'lucide-react-native';
import { useAuth } from '@/lib/auth-context';
import { palette, spacing } from '@/theme';
import { Avatar, ListGroup, ListRow, Sheet } from '@/components/ui';
import { paymentsApi, usersApi, getImageUrl } from '@/lib/api';
import { completeStripeConnectOnboarding } from '@/lib/stripeConnect';
import { disconnectSocket } from '@/lib/socket';
import { unregisterPushNotifications } from '@/lib/push';
import type { User } from '@/lib/types';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  wishlistCount?: number;
  unreadNotifications?: number;
}

const ICON = { color: palette.body, size: 20, strokeWidth: 1.6 };

export function Sidebar({ isOpen, onClose, wishlistCount = 0, unreadNotifications = 0 }: SidebarProps) {
  const router = useRouter();
  const { signOut, isLoaded } = useAuth();
  const [me, setMe] = useState<User | null>(null);
  const [stripeLinked, setStripeLinked] = useState(false);
  const loadGen = useRef(0);

  // Only fetch when the menu is opened.
  useFocusEffect(
    useCallback(() => {
      if (!isOpen || !isLoaded) return;
      const gen = ++loadGen.current;
      usersApi
        .me()
        .then((next) => {
          if (gen !== loadGen.current) return;
          setMe(next);
        })
        .catch((e: any) => {
          if (gen !== loadGen.current) return;
          if (e?.response?.status === 409) {
            const message = e.response?.data?.message;
            Alert.alert(
              'Account unavailable',
              typeof message === 'string' ? message : 'This email is already associated with an existing Orbit account.',
            );
          }
        });
      paymentsApi
        .connectStatus()
        .then((s) => {
          if (gen !== loadGen.current) return;
          setStripeLinked(s.linked);
        })
        .catch(() => {});
    }, [isOpen, isLoaded]),
  );

  const go = (path: string) => () => {
    onClose();
    router.push(path as any);
  };

  const startStripeConnect = async () => {
    try {
      const status = await completeStripeConnectOnboarding();
      setStripeLinked(status.linked);
      if (!status.linked) {
        Alert.alert(
          'Stripe setup unfinished',
          'Finish payout onboarding to accept protected payments.',
        );
      }
    } catch (e) {
      Alert.alert('Could not open Stripe', e instanceof Error ? e.message : 'Try again.');
    }
  };

  const displayName = me?.name ?? me?.username ?? 'You';

  return (
    <Sheet visible={isOpen} onClose={onClose} title="Menu">
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <ListGroup>
          <ListRow
            icon={<Avatar name={displayName} uri={getImageUrl(me?.avatarUrl) || undefined} size={32} />}
            label={displayName}
            detail={me?.username ? `@${me.username}` : me?.email}
            onPress={go('/(tabs)/profile')}
          />
        </ListGroup>

        <ListGroup title="Activity">
          <ListRow icon={<Heart {...ICON} />} label="Wishlist" badge={wishlistCount} onPress={go('/wishlist')} />
          <ListRow
            icon={<Bell {...ICON} />}
            label="Notifications"
            badge={unreadNotifications}
            onPress={go('/notifications')}
          />
          <ListRow icon={<Tag {...ICON} />} label="Offers" onPress={go('/offers')} />
          <ListRow icon={<Clock {...ICON} />} label="Purchase history" onPress={go('/purchase-history')} />
          <ListRow icon={<Package {...ICON} />} label="My listings" onPress={go('/(tabs)/profile')} />
        </ListGroup>

        <ListGroup title="Payments">
          {stripeLinked ? (
            <ListRow icon={<Check {...ICON} />} label="Stripe connected" />
          ) : (
            <ListRow
              icon={<Wallet {...ICON} />}
              label="Connect Stripe"
              detail="Needed to accept protected payments."
              onPress={startStripeConnect}
            />
          )}
        </ListGroup>

        <ListGroup title="Orbit">
          <ListRow icon={<Settings {...ICON} />} label="Preferences" onPress={go('/settings')} />
          <ListRow icon={<Info {...ICON} />} label="About Orbit" onPress={go('/about')} />
          <ListRow icon={<HelpCircle {...ICON} />} label="FAQs" onPress={go('/faqs')} />
          {me?.role === 'ADMIN' ? (
            <ListRow icon={<Shield {...ICON} />} label="Admin dashboard" onPress={go('/admin')} />
          ) : null}
          <ListRow
            icon={<LogOut {...ICON} color={palette.error} />}
            label="Sign out"
            destructive
            onPress={async () => {
              onClose();
              try {
                await unregisterPushNotifications();
                disconnectSocket();
                await signOut();
              } catch {}
              router.replace('/');
            }}
          />
        </ListGroup>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: spacing.md, paddingBottom: spacing.section, gap: spacing.xl },
});
