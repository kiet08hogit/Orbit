import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { notificationsApi } from '@/lib/api';
import { routeForNotificationLink } from '@/lib/notification-link';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

let registeredToken: string | null = null;

function projectId() {
  return (
    Constants.easConfig?.projectId ||
    (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId
  );
}

export async function syncNotificationBadge() {
  try {
    const { unreadCount } = await notificationsApi.unreadCount();
    await Notifications.setBadgeCountAsync(unreadCount);
  } catch {
    // Badge updates are best-effort.
  }
}

export async function registerForPushNotifications() {
  if (Platform.OS === 'web') return null;

  const existing = await Notifications.getPermissionsAsync();
  let status = existing.status;
  if (status !== 'granted') {
    const requested = await Notifications.requestPermissionsAsync();
    status = requested.status;
  }
  if (status !== 'granted') return null;

  try {
    const id = projectId();
    const token = (
      await Notifications.getExpoPushTokenAsync(id ? { projectId: id } : undefined)
    ).data;
    await notificationsApi.registerPushToken(token);
    registeredToken = token;
    await syncNotificationBadge();
    return token;
  } catch {
    return null;
  }
}

async function currentPushToken() {
  if (registeredToken) return registeredToken;
  const id = projectId();
  return (await Notifications.getExpoPushTokenAsync(id ? { projectId: id } : undefined)).data;
}

export async function unregisterPushNotifications() {
  if (Platform.OS === 'web') return;
  try {
    const token = await currentPushToken();
    if (token) await notificationsApi.unregisterPushToken(token);
    registeredToken = null;
  } catch {
    // Sign-out should still continue if unregister fails.
  }
  try {
    await Notifications.setBadgeCountAsync(0);
  } catch {
    // ignore
  }
}

export async function readLaunchNotificationRoute(): Promise<string | null> {
  try {
    const response = await Notifications.getLastNotificationResponseAsync();
    const route = linkFromNotificationResponse(response);
    if (response) await Notifications.clearLastNotificationResponseAsync();
    return route;
  } catch {
    return null;
  }
}

export async function clearHandledNotificationResponse() {
  try {
    await Notifications.clearLastNotificationResponseAsync();
  } catch {
    // ignore
  }
}

export function linkFromNotificationResponse(
  response: Notifications.NotificationResponse | null | undefined,
): string | null {
  const linkUrl = response?.notification.request.content.data?.linkUrl;
  return typeof linkUrl === 'string' ? routeForNotificationLink(linkUrl) : null;
}
