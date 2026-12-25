import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import { fontFamily, palette, radius, spacing } from '@/theme';
import { Screen, AppHeader } from '@/components/ui';

const DIFFERENCES = [
  {
    question: 'Who you meet',
    open: 'Anyone who made an account.',
    orbit: 'A student with a verified .edu email.',
  },
  {
    question: 'Where they are',
    open: 'Often miles away.',
    orbit: 'At a spot you both pick on the campus map.',
  },
  {
    question: 'When money moves',
    open: 'Cash in hand, or a transfer you hope is real.',
    orbit: 'When the seller enters your six-digit code.',
  },
];

const PAYMENT = [
  { title: 'You pay', body: 'Stripe holds the money instead of sending it to the seller.', status: 'Held' },
  { title: 'You meet', body: 'Set the time and place in chat, then check the item in person.', status: 'Held' },
  { title: 'You share the code', body: 'Six digits show up in your app. The seller types them in.', status: 'Held' },
  { title: 'The seller is paid', body: 'The right code releases the payment. No code, no payout.', status: 'Released' },
];

const USES = [
  { label: 'A fridge for the dorm', category: 'DORM' },
  { label: "Last term's textbooks", category: 'SCHOOL' },
  { label: 'A sublease for the summer', category: 'SUBLEASE' },
  { label: 'A mock interview before the real one', category: 'SERVICES' },
  { label: 'A jacket for the walk to class', category: 'CLOTHES' },
];

export default function About() {
  const router = useRouter();

  return (
    <Screen scroll padded={false}>
      <AppHeader back title="About" />
      <View style={styles.wrap}>
        <Text style={styles.h1}>A marketplace only students can join.</Text>
        <Text style={styles.lede}>
          Orbit is where you buy, sell, and swap with other verified students, and where nobody gets
          paid until you have met.
        </Text>
        <View style={styles.heroPhoto}>
          <Image
            source={require('@/assets/images/landing/dj.jpg')}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            accessibilityLabel="Two students at a laptop beside a rack of second-hand clothes on a campus lawn"
          />
        </View>

        <Text style={[styles.h2, styles.block]}>Selling a desk should not feel like a risk.</Text>
        <Text style={styles.body}>
          Open marketplaces ask you to trust a stranger, drive across town, and hope the payment is
          real. We built Orbit around the three questions that make people nervous.
        </Text>
        <View style={styles.table}>
          {DIFFERENCES.map((row) => (
            <View key={row.question} style={styles.row}>
              <Text style={styles.rowQ}>{row.question}</Text>
              <Text style={styles.rowOpen}>Elsewhere: {row.open}</Text>
              <Text style={styles.rowOrbit}>{row.orbit}</Text>
            </View>
          ))}
        </View>

        <View style={styles.money}>
          <Text style={styles.h2}>Follow the money.</Text>
          {PAYMENT.map((step, i) => {
            const released = step.status === 'Released';
            return (
              <View key={step.title} style={styles.payStep}>
                <View style={[styles.dot, released && styles.dotOn]} />
                {i < PAYMENT.length - 1 ? <View style={styles.rail} /> : null}
                <Text style={styles.payTitle}>{step.title}</Text>
                <Text style={styles.body}>{step.body}</Text>
                <Text style={[styles.payStatus, released && styles.payReleased]}>
                  Payment: {step.status.toLowerCase()}
                </Text>
              </View>
            );
          })}
        </View>

        <Text style={[styles.h2, styles.block]}>More than old textbooks.</Text>
        <Text style={styles.body}>
          Students sell things, rent out rooms, and help each other. All of it happens in the same
          place, along with a community feed for your campus.
        </Text>
        <View style={styles.uses}>
          {USES.map((use) => (
            <Pressable
              key={use.category}
              onPress={() => router.push(`/listings?category=${use.category}`)}
              accessibilityRole="link"
              style={styles.use}
            >
              <Text style={styles.useLabel}>{use.label}</Text>
              <ArrowRight size={20} color={palette.body} />
            </Pressable>
          ))}
        </View>

        <View style={styles.trust}>
          <Text style={styles.h2}>The hard part was trust.</Text>
          <Text style={[styles.body, { marginTop: spacing.md }]}>
            A listing page is easy to build. Getting two students who have never met to hand over a
            laptop and a payment is not.
          </Text>
          <Text style={[styles.body, { marginTop: spacing.md }]}>
            Sellers need to know the money is there. Buyers need to know it will not leave before they
            have seen the item. Holding the payment until the code is entered answers both, and it
            takes a few seconds at the meetup.
          </Text>
        </View>

        <View style={styles.close}>
          <Text style={styles.closeTitle}>See what your campus is passing on.</Text>
          <Pressable
            onPress={() => router.push('/listings')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.cta, pressed && { opacity: 0.85 }]}
          >
            <Text style={styles.ctaLabel}>Open the marketplace</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/faqs')} accessibilityRole="link" style={styles.faqLink}>
            <Text style={styles.faqLabel}>Read the FAQs</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/privacy')} accessibilityRole="link" style={styles.faqLink}>
            <Text style={styles.faqLabel}>Privacy policy</Text>
          </Pressable>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.base, paddingTop: spacing.xl, paddingBottom: spacing.xxl },
  h1: {
    fontFamily: fontFamily.bodySemi,
    fontSize: 40,
    lineHeight: 42,
    letterSpacing: -1.4,
    color: palette.foreground,
  },
  lede: {
    marginTop: spacing.lg,
    fontFamily: fontFamily.body,
    fontSize: 17,
    lineHeight: 26,
    color: palette.body,
  },
  heroPhoto: {
    marginTop: spacing.xl,
    aspectRatio: 3 / 2,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: palette.secondary,
  },
  block: { marginTop: spacing.sectionLg },
  h2: {
    fontFamily: fontFamily.bodySemi,
    fontSize: 30,
    lineHeight: 34,
    letterSpacing: -0.9,
    color: palette.foreground,
  },
  body: {
    marginTop: spacing.md,
    fontFamily: fontFamily.body,
    fontSize: 17,
    lineHeight: 26,
    color: palette.body,
  },
  table: { marginTop: spacing.xl, borderTopWidth: 1, borderTopColor: palette.border },
  row: { borderBottomWidth: 1, borderBottomColor: palette.border, paddingVertical: spacing.lg },
  rowQ: { fontFamily: fontFamily.bodyMedium, fontSize: 15, color: palette.foreground },
  rowOpen: { marginTop: 12, fontFamily: fontFamily.body, fontSize: 15, lineHeight: 21, color: palette.body },
  rowOrbit: {
    marginTop: 8,
    fontFamily: fontFamily.bodyMedium,
    fontSize: 19,
    lineHeight: 25,
    color: palette.foreground,
  },
  money: {
    marginTop: spacing.sectionLg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.card,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xl,
  },
  payStep: { paddingLeft: 24, paddingBottom: 36, position: 'relative' },
  dot: {
    position: 'absolute',
    left: 0,
    top: 4,
    width: 13,
    height: 13,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: palette.foreground,
    backgroundColor: palette.card,
  },
  dotOn: { backgroundColor: palette.foreground },
  rail: {
    position: 'absolute',
    left: 6,
    top: 18,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(247,247,244,0.25)',
  },
  payTitle: { fontFamily: fontFamily.bodyMedium, fontSize: 18, color: palette.foreground },
  payStatus: { marginTop: spacing.base, fontFamily: fontFamily.body, fontSize: 14, color: palette.body },
  payReleased: { fontFamily: fontFamily.bodyMedium, color: palette.foreground },
  uses: { marginTop: spacing.xl, borderTopWidth: 1, borderTopColor: palette.border },
  use: {
    minHeight: 56,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.base,
  },
  useLabel: {
    flex: 1,
    fontFamily: fontFamily.bodyMedium,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.4,
    color: palette.foreground,
  },
  trust: { marginTop: spacing.sectionLg, borderTopWidth: 1, borderTopColor: palette.border, paddingTop: spacing.xl },
  close: { marginTop: spacing.sectionLg, borderTopWidth: 1, borderTopColor: palette.border, paddingTop: spacing.xl },
  closeTitle: {
    fontFamily: fontFamily.bodySemi,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.6,
    color: palette.foreground,
  },
  cta: {
    marginTop: spacing.lg,
    minHeight: 44,
    alignSelf: 'flex-start',
    borderRadius: radius.md,
    backgroundColor: palette.primary,
    paddingHorizontal: 20,
    justifyContent: 'center',
  },
  ctaLabel: { fontFamily: fontFamily.bodyMedium, fontSize: 15, color: palette.onAccent },
  faqLink: { minHeight: 44, justifyContent: 'center' },
  faqLabel: { fontFamily: fontFamily.body, fontSize: 15, color: palette.body },
});
