import { handleURLCallback } from '@stripe/stripe-react-native';

export async function redirectSystemPath({
  path,
}: {
  path: string;
  initial: boolean;
}) {
  try {
    const stripeHandled = await handleURLCallback(path);
    if (stripeHandled) {
      return null;
    }
  } catch {
    // Stripe is unavailable in Expo Go. Fall through to normal routing.
  }
  return path;
}
