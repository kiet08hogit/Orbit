export const stripePublishableKey =
  process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY || '';

export const stripeTestMode = stripePublishableKey.startsWith('pk_test_');
