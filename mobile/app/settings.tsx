import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { palette, spacing } from '@/theme';
import { AppHeader, ListGroup, ListRow, LoadError, SkeletonRows, ToggleRow } from '@/components/ui';
import { useAuth } from '@/lib/auth-context';
import { usersApi } from '@/lib/api';
import type { User } from '@/lib/types';

type PrefKey =
  | 'emailNotifications'
  | 'notifyMessages'
  | 'notifyComments'
  | 'notifyWishlists'
  | 'notifyMeetups'
  | 'notifyReminders'
  | 'profanityFilter';

const NOTIFICATION_PREFS: { key: PrefKey; title: string; body: string }[] = [
  {
    key: 'emailNotifications',
    title: 'Email notifications',
    body: 'Digest emails about activity you care about.',
  },
  { key: 'notifyMessages', title: 'Messages', body: 'New chat messages from buyers and sellers.' },
  { key: 'notifyComments', title: 'Comments', body: 'Replies on your community posts.' },
  { key: 'notifyWishlists', title: 'Wishlist', body: 'Price drops and updates on saved items.' },
  { key: 'notifyMeetups', title: 'Meetups', body: 'Meetup proposals and confirmations.' },
  { key: 'notifyReminders', title: 'Reminders', body: 'Nudges about pending offers and pickups.' },
];

export default function SettingsScreen() {
  const router = useRouter();
  const { isLoaded } = useAuth();
  const [me, setMe] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<PrefKey | null>(null);
  const loadGen = useRef(0);

  const load = useCallback(() => {
    if (!isLoaded) return;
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
      })
      .finally(() => {
        if (gen !== loadGen.current) return;
        setLoading(false);
      });
  }, [isLoaded]);

  useEffect(load, [load]);

  const toggle = async (key: PrefKey, value: boolean) => {
    if (!me) return;
    setMe({ ...me, [key]: value });
    setSavingKey(key);
    try {
      await usersApi.updateMe({ [key]: value });
    } catch {
      setMe((prev) => (prev ? { ...prev, [key]: !value } : prev));
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: palette.background }}>
      <AppHeader back title="Preferences" />
      {!isLoaded || loading ? (
        <SkeletonRows />
      ) : !me ? (
        <LoadError what="Preferences" onRetry={load} />
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <ListGroup title="Notifications">
            {NOTIFICATION_PREFS.map((pref) => (
              <ToggleRow
                key={pref.key}
                title={pref.title}
                body={pref.body}
                value={!!me[pref.key]}
                disabled={savingKey === pref.key}
                onChange={(v) => toggle(pref.key, v)}
              />
            ))}
          </ListGroup>
          <ListGroup title="Safety">
            <ToggleRow
              title="Profanity filter"
              body="Hide listings and posts with strong language."
              value={!!me.profanityFilter}
              disabled={savingKey === 'profanityFilter'}
              onChange={(v) => toggle('profanityFilter', v)}
            />
          </ListGroup>
          <ListGroup title="Account">
            <ListRow label={me.email ?? 'Signed in'} detail={me.isEduVerified ? 'Verified .edu email' : undefined} />
            <ListRow label="Privacy policy" onPress={() => router.push('/privacy' as any)} />
          </ListGroup>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: spacing.base, paddingTop: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.xl },
});
