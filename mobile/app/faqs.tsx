import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { fontFamily, palette, spacing } from '@/theme';
import { Screen, AppHeader } from '@/components/ui';

const FAQ = [
  {
    q: 'Is the platform free?',
    a: 'Yes, it is completely free for all verified students to browse and list items. We want to keep money in the campus community.',
  },
  {
    q: 'How does it work?',
    a: 'You sign up with your university email, browse local listings or swipe through matches, and purchase items using our secure payment system. Then, you meet up on campus and exchange the Meetup Code to finalize the transaction.',
  },
  {
    q: "What if I don't have a .edu email?",
    a: 'To maintain a secure and exclusive student environment, an active university email is strictly required. This ensures every user is a real student from your campus.',
  },
  {
    q: 'How do payments work?',
    a: 'We offer two payment methods to fit your needs. Direct Payment: You arrange payment entirely on your own (cash, Zelle, Venmo) when you meet the seller. Secure Payment: Handled seamlessly inside Orbit via Stripe. Your funds are held securely until you meet up and exchange a unique Meetup Code, protecting both the buyer and seller.',
  },
];

export default function FAQs() {
  const router = useRouter();
  return (
    <Screen scroll padded={false}>
      <AppHeader back title="FAQs" />
      <View style={styles.body}>
        <Text style={styles.h1}>Features & FAQs</Text>
        <Text style={styles.lede}>
          Everything you need to know about buying, selling, and swapping on Orbit safely.
        </Text>
        <Text style={styles.h2}>Frequently Asked Questions</Text>
        <View style={styles.list}>
          {FAQ.map((item) => (
            <View key={item.q} style={styles.row}>
              <Text style={styles.q}>{item.q}</Text>
              <Text style={styles.a}>{item.a}</Text>
            </View>
          ))}
        </View>
        <Pressable
          onPress={() => router.push('/privacy')}
          accessibilityRole="link"
          style={styles.privacyLink}
        >
          <Text style={styles.privacyLabel}>Privacy policy</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.xl,
    paddingBottom: spacing.xxl,
    gap: spacing.base,
  },
  h1: {
    fontFamily: fontFamily.bodySemi,
    fontSize: 40,
    lineHeight: 43,
    letterSpacing: -1.4,
    color: palette.foreground,
  },
  lede: {
    fontFamily: fontFamily.body,
    fontSize: 21,
    lineHeight: 24,
    letterSpacing: -0.3,
    color: palette.foreground,
    marginBottom: spacing.lg,
  },
  h2: {
    fontFamily: fontFamily.bodySemi,
    fontSize: 28,
    lineHeight: 32,
    letterSpacing: -0.8,
    color: palette.foreground,
    marginBottom: spacing.xs,
  },
  list: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border },
  row: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border,
    paddingVertical: spacing.lg,
  },
  q: {
    fontFamily: fontFamily.bodySemi,
    fontSize: 21,
    lineHeight: 26,
    color: palette.foreground,
    marginBottom: 8,
  },
  a: {
    fontFamily: fontFamily.body,
    fontSize: 17,
    lineHeight: 25,
    color: palette.body,
  },
  privacyLink: { minHeight: 44, justifyContent: 'center' },
  privacyLabel: { fontFamily: fontFamily.body, fontSize: 15, color: palette.body },
});
