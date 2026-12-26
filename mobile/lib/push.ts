import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { notificationsApi } from '@/lib/api';
import { routeForNotificationLink } from '@/lib/notification-link';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

let registeredToken: string | null = null;
let registerInFlight: Promise<string | null> | null = null;
const handledNotificationIds = new Set<string>();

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

export function registerForPushNotifications() {
  if (!registerInFlight) {
    registerInFlight = registerPushToken().finally(() => {
      registerInFlight = null;
    });
  }
  return registerInFlight;
}

async function registerPushToken() {
  if (Platform.OS === 'web') return null;

  const existing = await Notifications.getPermissionsAsync();
  let status = existing.status;
  if (status !== 'granted') {
    const requested = await Notifications.requestPermissionsAsync();
    status = requested.status;
  }
  if (status !== 'granted') return null;

  for (let attempt = 0; attempt < 3; attempt++) {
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
      if (attempt === 2) return null;
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
  return null;
}

async function currentPushToken() {
  if (registeredToken) return registeredToken;
  const id = projectId();
  return (await Notifications.getExpoPushTokenAsync(id ? { projectId: id } : undefined)).data;
}

export async function unregisterPushNotifications() {
  if (Platform.OS === 'web') return;
  try {
    if (registerInFlight) await registerInFlight.catch(() => null);
    const token = await currentPushToken();
    if (token) await notificationsApi.unregisterPushToken(token);
  } catch {
    // Sign-out should still continue if unregister fails.
  } finally {
    registeredToken = null;
  }
  try {
    await Notifications.setBadgeCountAsync(0);
  } catch {
    // ignore
  }
}

export function resetHandledNotificationResponses() {
  handledNotificationIds.clear();
}

export function takeNotificationRoute(
  response: Notifications.NotificationResponse | null | undefined,
): string | null {
  if (!response) return null;
  const identifier = response.notification.request.identifier;
  if (identifier && handledNotificationIds.has(identifier)) return null;
  const route = linkFromNotificationResponse(response);
  if (identifier) handledNotificationIds.add(identifier);
  return route;
}

export async function readLaunchNotificationRoute(): Promise<string | null> {
  try {
    const response = await Notifications.getLastNotificationResponseAsync();
    const route = takeNotificationRoute(response);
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
  return routeForNotificationLink(typeof linkUrl === 'string' ? linkUrl : null);
}
