import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { Bell, Menu } from 'lucide-react-native';
import { fontFamily, palette, radius, spacing } from '@/theme';
import { IconButton, Press } from '@/components/ui';
import { useAuth } from '@/lib/auth-context';
import { listingsApi, notificationsApi } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { Sidebar } from './Sidebar';

/** Landing nav for signed-in screens: brand, notifications, menu and Sell. */
export function GlobalHeader() {
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const [wishlistCount, setWishlistCount] = useState(0);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const loadGen = useRef(0);

  const refresh = useCallback(() => {
    if (!isLoaded || !isSignedIn) return;
    const gen = ++loadGen.current;
    listingsApi
      .wishlistCount()
      .then((r) => {
        if (gen !== loadGen.current) return;
        setWishlistCount(r.count);
      })
      .catch(() => {});
    notificationsApi
      .unreadCount()
      .then((r) => {
        if (gen !== loadGen.current) return;
        setUnreadNotifications(r.unreadCount);
      })
      .catch(() => {});
  }, [isLoaded, isSignedIn]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const onWishlist = () => refresh();
    const onNotification = () => setUnreadNotifications((n) => n + 1);
    socket.on('update_wishlist_count', onWishlist);
    socket.on('new_notification', onNotification);
    return () => {
      socket.off('update_wishlist_count', onWishlist);
      socket.off('new_notification', onNotification);
    };
  }, [refresh]);

  return (
    <>
      <View style={styles.bar}>
        <View style={styles.brand} accessible accessibilityRole="header" accessibilityLabel="Orbit">
          <Image
            source={require('@/assets/images/landing/orbit-logo-transparent.png')}
            style={styles.logo}
            contentFit="contain"
          />
          <Text style={styles.wordmark}>Orbit</Text>
        </View>
        <View style={styles.actions}>
          <IconButton
            label="Notifications"
            badge={unreadNotifications}
            onPress={() => router.push('/notifications' as any)}
          >
            <Bell color={palette.foreground} size={21} strokeWidth={1.6} />
          </IconButton>
          <IconButton label="Menu" onPress={() => setMenuOpen(true)}>
            <Menu color={palette.foreground} size={21} strokeWidth={1.6} />
          </IconButton>
          <Press
            onPress={() => router.push('/add-product')}
            accessibilityLabel="Sell an item"
            hitSlop={{ top: 4, bottom: 4 }}
            style={styles.sell}
          >
            <Text style={styles.sellLabel}>Sell</Text>
          </Press>
        </View>
      </View>
      <Sidebar
        isOpen={menuOpen}
        onClose={() => setMenuOpen(false)}
        wishlistCount={wishlistCount}
        unreadNotifications={unreadNotifications}
      />
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: 52,
    paddingLeft: spacing.sm,
    paddingRight: spacing.base,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  brand: { flexDirection: 'row', alignItems: 'center' },
  logo: { width: 36, height: 36 },
  wordmark: {
    marginLeft: -4,
    fontFamily: fontFamily.bodySemi,
    fontSize: 20,
    letterSpacing: -0.8,
    color: palette.foreground,
  },
  actions: { flexDirection: 'row', alignItems: 'center' },
  sell: {
    minHeight: 36,
    marginLeft: spacing.xs,
    paddingHorizontal: spacing.base,
    borderRadius: radius.md,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sellLabel: { fontFamily: fontFamily.bodyMedium, fontSize: 14, color: palette.onAccent },
});
