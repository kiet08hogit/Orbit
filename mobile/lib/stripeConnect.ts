import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { paymentsApi } from '@/lib/api';
import { stripePublishableKey, stripeTestMode } from '@/lib/auth';

WebBrowser.maybeCompleteAuthSession();

export function stripeConnectRedirectUrl() {
  return Linking.createURL('stripe-connect');
}

export async function completeStripeConnectOnboarding(): Promise<{ linked: boolean }> {
  if (!stripePublishableKey) {
    throw new Error('Set EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY in mobile/.env to connect Stripe.');
  }
  if (!stripeTestMode) {
    throw new Error('The iOS beta uses Stripe test keys only.');
  }

  const redirectUrl = stripeConnectRedirectUrl();

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { url } = await paymentsApi.startConnect();
    const result = await WebBrowser.openAuthSessionAsync(url, redirectUrl);
    const refreshed =
      result.type === 'success' && typeof result.url === 'string' && result.url.includes('status=refresh');
    if (refreshed && attempt === 0) {
      continue;
    }
    break;
  }

  return paymentsApi.connectStatus();
}
