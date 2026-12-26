import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { palette, radius, spacing, type } from '@/theme';
import { Screen, AppHeader, Button, EmptyState, LoadError } from '@/components/ui';
import { useAuth } from '@/lib/auth-context';
import { adminApi } from '@/lib/api';
import { formatRelative } from '@/lib/format';
import type { Report } from '@/lib/types';

const STATUS_COLOR: Record<string, string> = {
  PENDING: palette.warning,
  RESOLVED: palette.success,
  DISMISSED: palette.body,
};

export default function AdminReports() {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const { isLoaded } = useAuth();
  const loadGen = useRef(0);

  const load = useCallback(() => {
    if (!isLoaded) return;
    const gen = ++loadGen.current;
    adminApi
      .reports()
      .then((next) => {
        if (gen !== loadGen.current) return;
        setReports(next);
        setFailed(false);
      })
      .catch(() => {
        if (gen !== loadGen.current) return;
        setReports([]);
        setFailed(true);
      })
      .finally(() => {
        if (gen !== loadGen.current) return;
        setLoading(false);
      });
  }, [isLoaded]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const updateStatus = async (report: Report, status: 'RESOLVED' | 'DISMISSED') => {
    try {
      await adminApi.updateReport(report.id, status);
      load();
    } catch (e) {
      Alert.alert('Failed', e instanceof Error ? e.message : 'Try again.');
    }
  };

  return (
    <Screen padded={false}>
      <AppHeader back title="Reports" />
      {!isLoaded || loading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={palette.foreground} />
        </View>
      ) : failed ? (
        <LoadError what="Reports" onRetry={load} />
      ) : reports.length === 0 ? (
        <EmptyState title="No reports" body="Nothing needs review right now." />
      ) : (
        <FlatList
          data={reports}
          keyExtractor={(r) => r.id}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardTop}>
                <Text
                  style={[
                    type.label,
                    { color: STATUS_COLOR[item.status] ?? palette.body },
                  ]}
                >
                  {item.status}
                </Text>
                <Text style={[type.caption, { color: palette.body }]}>
                  {formatRelative(item.createdAt)}
                </Text>
              </View>
              <Text style={[type.bodyStrong, { color: palette.foreground, marginTop: spacing.xs }]}>
                {item.listing
                  ? `Listing: ${item.listing.title}`
                  : item.reportedUser
                    ? `User: ${item.reportedUser.name ?? item.reportedUser.email}`
                    : 'Report'}
              </Text>
              <Text style={[type.body, { color: palette.body, marginTop: 4 }]}>{item.reason}</Text>
              <Text style={[type.caption, { color: palette.body, marginTop: spacing.xs }]}>
                Reported by {item.reporter?.name ?? item.reporter?.email ?? 'unknown'}
              </Text>
              {item.status === 'PENDING' ? (
                <View style={styles.actions}>
                  <Button label="Resolve" onPress={() => updateStatus(item, 'RESOLVED')} />
                  <Button
                    label="Dismiss"
                    variant="secondary"
                    onPress={() => updateStatus(item, 'DISMISSED')}
                  />
                </View>
              ) : null}
            </View>
          )}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: spacing.base, paddingBottom: spacing.xxl },
  card: {
    padding: spacing.base,
    backgroundColor: palette.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.hairline,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.base,
  },
});
