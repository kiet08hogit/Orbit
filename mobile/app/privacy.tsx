import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { palette, spacing, type } from '@/theme';
import { Screen, AppHeader, Divider } from '@/components/ui';

const SECTIONS = [
  {
    title: 'Who this policy covers',
    body: 'Orbit is a marketplace and community for university students. Access is gated to .edu email addresses. This page describes the data Orbit handles on the website and the iOS app.',
  },
  {
    title: 'Data we collect',
    body: 'Orbit stores account and profile data from Supabase Auth and onboarding, listings and photos, offers, chat, meetup details, notification preferences, and Stripe payment identifiers. Card numbers stay with Stripe. Listing suggestions and meetup detection send listing or chat text to Google Gemini. Campus maps use Mapbox. Verification email uses Resend.',
  },
  {
    title: 'How we use data',
    body: 'Orbit uses this data to sign you in, keep the marketplace limited to students, show listings, run chat, hold and release Stripe payments, and send in-app notifications. Orbit does not sell personal information.',
  },
  {
    title: 'Who we share data with',
    body: 'Other signed-in students can see your public profile, listings, community posts, and the messages you send them. Supabase Auth, Stripe, Amazon S3, Mapbox, Google Gemini, and Resend process data for Orbit. Orbit may disclose data if required by law.',
  },
  {
    title: 'How long we keep data',
    body: 'Records stay until you delete your account or they are no longer needed to run a sale. Meetup codes expire after 24 hours. Deleting an account anonymizes the user record and clears profile fields.',
  },
  {
    title: 'Your choices',
    body: 'You can edit profile and notification settings in the app. Questions about this policy can be sent through the Orbit account you used to join, or through https://shopwithorbit.vercel.app/privacy.',
  },
];

export default function PrivacyScreen() {
  return (
    <Screen scroll padded={false}>
      <AppHeader back title="Privacy" />
      <View style={styles.body}>
        <Text style={[type.displayLg, { color: palette.foreground }]}>Privacy</Text>
        <Text style={[type.bodyLg, { color: palette.body, marginTop: spacing.sm }]}>
          What Orbit collects to run a verified student marketplace, and how that data is used.
        </Text>
        <Text style={[type.caption, { color: palette.muted, marginTop: spacing.sm, marginBottom: spacing.xl }]}>
          Last updated December 25, 2026
        </Text>
        {SECTIONS.map((section, i) => (
          <React.Fragment key={section.title}>
            <Text style={[type.titleMd, { color: palette.foreground }]}>{section.title}</Text>
            <Text style={[type.body, { color: palette.body, marginTop: spacing.sm }]}>{section.body}</Text>
            {i < SECTIONS.length - 1 ? (
              <View style={{ marginVertical: spacing.xl }}>
                <Divider />
              </View>
            ) : null}
          </React.Fragment>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xxl,
  },
});
