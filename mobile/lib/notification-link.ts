export function routeForNotificationLink(linkUrl?: string | null): string {
  if (!linkUrl) return '/notifications';
  if (linkUrl.startsWith('/chat/')) return linkUrl;
  if (linkUrl.startsWith('/listings/')) return linkUrl;
  if (linkUrl.startsWith('/profile/')) return linkUrl;
  if (linkUrl === '/offers' || linkUrl.startsWith('/offers/')) return '/offers';
  if (linkUrl === '/purchase-history' || linkUrl.startsWith('/purchase-history')) return '/purchase-history';
  if (linkUrl.startsWith('/community')) return '/(tabs)/community';
  return '/notifications';
}
