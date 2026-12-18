import React from 'react';
import {
  Image,
  ImageSourcePropType,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';
import { ArrowRight, BadgeCheck } from 'lucide-react-native';
import { fontFamily, palette, spacing, radius } from '@/theme';

/**
 * Marketing landing — mirrors frontend/app/page.tsx section-for-section,
 * on the same solid black surface.
 */
const FILTERS = [
  { id: 'DORM', label: 'Dorm' },
  { id: 'SUBLEASE', label: 'Sublease' },
  { id: 'CLOTHES', label: 'Clothes' },
  { id: 'SCHOOL', label: 'School' },
  { id: 'LEISURE', label: 'Leisure' },
  { id: 'ACCESSORIES', label: 'Accessories' },
  { id: 'SERVICES', label: 'Services' },
];

const CARDS: Array<{
  image: ImageSourcePropType;
  title: string;
  body: string;
  category: string;
}> = [
  {
    image: require('@/assets/images/landing/dorm.jpg'),
    title: 'Dorm',
    body: 'Fridges, lamps, and move-out furniture.',
    category: 'DORM',
  },
  {
    image: require('@/assets/images/landing/school-supplies.jpg'),
    title: 'School',
    body: 'Textbooks and supplies from last term.',
    category: 'SCHOOL',
  },
  {
    image: require('@/assets/images/landing/sublease.jpg'),
    title: 'Sublease',
    body: 'Rooms near campus, student to student.',
    category: 'SUBLEASE',
  },
  {
    image: require('@/assets/images/landing/clothing.jpg'),
    title: 'Clothes',
    body: 'Jackets and everyday wear.',
    category: 'CLOTHES',
  },
  {
    image: require('@/assets/images/landing/electronics.jpg'),
    title: 'Electronics',
    body: 'Headphones, chargers, and small gear.',
    category: 'OTHER',
  },
  {
    image: require('@/assets/images/landing/accessories.jpg'),
    title: 'Accessories',
    body: 'Bags and the rest of the closet.',
    category: 'ACCESSORIES',
  },
];

const OFFERINGS: Array<{
  image: ImageSourcePropType;
  title: string;
  body: string;
  category?: string;
}> = [
  {
    image: require('@/assets/images/landing/goods.jpg'),
    title: 'Goods',
    body: 'Dorm gear, clothes, school supplies, and more.',
  },
  {
    image: require('@/assets/images/landing/book.jpg'),
    title: 'Services',
    body: 'Tutoring, CS interview prep, and resume help from other students.',
    category: 'SERVICES',
  },
  {
    image: require('@/assets/images/landing/room.jpg'),
    title: 'Subleases',
    body: 'Need a room or a sublet near campus? Someone has a spot.',
    category: 'SUBLEASE',
  },
];

const STEPS = [
  {
    title: 'Sign in with your .edu email',
    body: 'Only verified students can list, message, or buy.',
  },
  {
    title: 'Pay and pick a spot on campus',
    body: 'Stripe holds the payment while you set the meetup in chat.',
  },
  {
    title: 'Trade the code in person',
    body: 'The buyer gets six digits in the app. The seller enters them at the meetup, and the funds release.',
  },
];

const EXAMPLE_CODE = ['4', '8', '1', '0', '2', '7'];

const RAISED_BORDER = '#3a3a3a';

export default function Landing() {
  const router = useRouter();
  const { isSignedIn } = useAuth();

  const browse = (category?: string) =>
    router.push(category ? `/listings?category=${category}` : '/listings');

  return (
    <View style={styles.screen}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <Text style={styles.heroTitle}>
            Buy, sell, and swap with verified students on your campus.
          </Text>
          <Text style={styles.heroLede}>
            Every account is a .edu email. Payment stays held until you meet and
            trade a six-digit code.
          </Text>
          <Pressable
            onPress={() => (isSignedIn ? browse() : router.push('/sign-up'))}
            accessibilityRole="button"
            style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
          >
            <Text style={styles.primaryBtnLabel}>
              {isSignedIn ? 'Browse the market' : 'Join the community'}
            </Text>
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTERS.map((filter) => (
            <Pressable
              key={filter.id}
              onPress={() => browse(filter.id)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.filterChip, pressed && styles.chipPressed]}
            >
              <Text style={styles.filterLabel}>{filter.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionHeaderTitle}>Browse by category</Text>
            <Pressable
              onPress={() => browse()}
              accessibilityRole="link"
              hitSlop={8}
              style={styles.inlineLink}
            >
              <Text style={styles.inlineLinkLabel}>All listings</Text>
              <ArrowRight size={14} color={palette.body} />
            </Pressable>
          </View>

          <View style={styles.grid}>
            {CARDS.map((card) => (
              <Pressable
                key={card.title}
                onPress={() => browse(card.category)}
                accessibilityRole="button"
                accessibilityLabel={`${card.title}. ${card.body}`}
                style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
              >
                <Image source={card.image} style={styles.cardImage} resizeMode="cover" />
                <Text style={styles.cardTitle}>{card.title}</Text>
                <Text style={styles.cardBody}>{card.body}</Text>
                <View style={styles.cardMeta}>
                  <BadgeCheck size={13} color={palette.body} />
                  <Text style={styles.cardMetaLabel}>Verified .edu sellers</Text>
                </View>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Goods, services, and a place to live.</Text>
          <View style={styles.offerings}>
            {OFFERINGS.map((o) => (
              <Pressable
                key={o.title}
                onPress={() => browse(o.category)}
                accessibilityRole="button"
                accessibilityLabel={`${o.title}. ${o.body}`}
                style={({ pressed }) => [styles.offering, pressed && styles.cardPressed]}
              >
                <Image source={o.image} style={styles.offeringImage} resizeMode="cover" />
                <View style={styles.offeringText}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.offeringTitle}>{o.title}</Text>
                    <Text style={styles.offeringBody}>{o.body}</Text>
                  </View>
                  <ArrowRight size={16} color={palette.body} />
                </View>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={[styles.section, styles.meetup]}>
          <Text style={styles.sectionTitle}>Paid when the item changes hands.</Text>
          <View style={styles.steps}>
            {STEPS.map((step, i) => (
              <View key={step.title} style={[styles.step, i > 0 && styles.stepDivider]}>
                <Text style={styles.stepTitle}>{step.title}</Text>
                <Text style={styles.stepBody}>{step.body}</Text>
              </View>
            ))}
          </View>

          <View style={styles.codePanel}>
            <Text style={styles.codeCaption}>Meetup code, example</Text>
            <View
              style={styles.codeRow}
              accessible
              accessibilityLabel={`Example code ${EXAMPLE_CODE.join(' ')}`}
            >
              {EXAMPLE_CODE.map((digit, i) => (
                <View key={i} style={styles.codeDigit}>
                  <Text style={styles.codeDigitLabel}>{digit}</Text>
                </View>
              ))}
            </View>
            <View style={styles.codeFooter}>
              <Text style={styles.codeFooterMuted}>Payment</Text>
              <Text style={styles.codeFooterStrong}>Held until entered</Text>
            </View>
          </View>
        </View>

        <View style={[styles.section, styles.closing]}>
          <Text style={styles.closingTitle}>
            See what students on your campus are selling.
          </Text>
          <Pressable
            onPress={() => browse()}
            accessibilityRole="button"
            style={({ pressed }) => [styles.primaryBtn, styles.closingBtn, pressed && styles.pressed]}
          >
            <Text style={styles.primaryBtnLabel}>Open the marketplace</Text>
            <ArrowRight size={16} color={palette.onAccent} />
          </Pressable>
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerWordmark}>Orbit</Text>
          <View style={styles.footerLinks}>
            <Pressable onPress={() => router.push('/about')} hitSlop={8}>
              <Text style={styles.footerLink}>About</Text>
            </Pressable>
            <Pressable onPress={() => browse()} hitSlop={8}>
              <Text style={styles.footerLink}>Marketplace</Text>
            </Pressable>
            <Pressable onPress={() => router.push('/faqs')} hitSlop={8}>
              <Text style={styles.footerLink}>FAQs</Text>
            </Pressable>
            {!isSignedIn && (
              <Pressable onPress={() => router.push('/sign-in')} hitSlop={8}>
                <Text style={[styles.footerLink, { color: palette.foreground }]}>Sign in</Text>
              </Pressable>
            )}
          </View>
          <Text style={styles.footerCopy}>© {new Date().getFullYear()} Orbit</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.background },
  pressed: { opacity: 0.85 },
  chipPressed: { borderColor: RAISED_BORDER, backgroundColor: palette.card },
  cardPressed: { borderColor: RAISED_BORDER },

  /* Hero */
  hero: {
    paddingTop: 72,
    paddingHorizontal: spacing.base,
  },
  heroTitle: {
    fontFamily: fontFamily.bodySemi,
    fontSize: 34,
    lineHeight: 38,
    letterSpacing: -1,
    color: palette.foreground,
  },
  heroLede: {
    fontFamily: fontFamily.body,
    fontSize: 16,
    lineHeight: 24,
    color: palette.body,
    marginTop: spacing.base,
  },
  primaryBtn: {
    backgroundColor: palette.primary,
    minHeight: 44,
    paddingHorizontal: 20,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    alignSelf: 'flex-start',
    marginTop: spacing.lg,
  },
  primaryBtnLabel: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 15,
    color: palette.onAccent,
  },
  filterRow: {
    gap: spacing.xs,
    paddingHorizontal: spacing.base,
    marginTop: spacing.lg,
  },
  filterChip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: palette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterLabel: {
    fontFamily: fontFamily.body,
    fontSize: 14,
    color: palette.body,
  },

  /* Sections */
  section: {
    paddingHorizontal: spacing.base,
    marginTop: spacing.section,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingBottom: spacing.base,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  sectionHeaderTitle: {
    fontFamily: fontFamily.bodySemi,
    fontSize: 18,
    letterSpacing: -0.4,
    color: palette.foreground,
  },
  inlineLink: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  inlineLinkLabel: {
    fontFamily: fontFamily.body,
    fontSize: 14,
    color: palette.body,
  },
  sectionTitle: {
    fontFamily: fontFamily.bodySemi,
    fontSize: 28,
    lineHeight: 33,
    letterSpacing: -0.8,
    color: palette.foreground,
  },

  /* Category grid */
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.sm,
    marginTop: spacing.lg,
  },
  card: {
    width: '48.5%',
    padding: 10,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.card,
  },
  cardImage: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radius.md,
    backgroundColor: palette.secondary,
  },
  cardTitle: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 15,
    color: palette.foreground,
    marginTop: spacing.sm,
    paddingHorizontal: 2,
  },
  cardBody: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    lineHeight: 17,
    color: palette.body,
    marginTop: 4,
    paddingHorizontal: 2,
  },
  cardMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: spacing.sm,
    paddingHorizontal: 2,
  },
  cardMetaLabel: {
    fontFamily: fontFamily.body,
    fontSize: 12,
    color: palette.body,
  },

  /* Offerings */
  offerings: { gap: spacing.sm, marginTop: spacing.lg },
  offering: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.card,
    overflow: 'hidden',
  },
  offeringImage: {
    width: '100%',
    aspectRatio: 4 / 3,
    backgroundColor: palette.secondary,
  },
  offeringText: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.base,
    padding: spacing.md,
  },
  offeringTitle: {
    fontFamily: fontFamily.bodySemi,
    fontSize: 18,
    letterSpacing: -0.4,
    color: palette.foreground,
  },
  offeringBody: {
    fontFamily: fontFamily.body,
    fontSize: 14,
    lineHeight: 21,
    color: palette.body,
    marginTop: 4,
  },

  /* Meetup code */
  meetup: {
    paddingTop: spacing.xxl,
    borderTopWidth: 1,
    borderTopColor: palette.border,
    marginHorizontal: spacing.base,
    paddingHorizontal: 0,
  },
  steps: {
    marginTop: spacing.xl,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: palette.border,
  },
  step: { paddingVertical: spacing.md },
  stepDivider: { borderTopWidth: 1, borderTopColor: palette.border },
  stepTitle: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 15,
    color: palette.foreground,
  },
  stepBody: {
    fontFamily: fontFamily.body,
    fontSize: 14,
    lineHeight: 21,
    color: palette.body,
    marginTop: 4,
  },
  codePanel: {
    marginTop: spacing.xl,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.card,
  },
  codeCaption: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    color: palette.body,
  },
  codeRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.md,
  },
  codeDigit: {
    flex: 1,
    aspectRatio: 3 / 4,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeDigitLabel: {
    fontFamily: fontFamily.monoMedium,
    fontSize: 24,
    color: palette.foreground,
  },
  codeFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: palette.border,
  },
  codeFooterMuted: {
    fontFamily: fontFamily.body,
    fontSize: 14,
    color: palette.body,
  },
  codeFooterStrong: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 14,
    color: palette.foreground,
  },

  /* Closing */
  closing: {
    marginHorizontal: spacing.base,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.card,
  },
  closingTitle: {
    fontFamily: fontFamily.bodySemi,
    fontSize: 24,
    lineHeight: 29,
    letterSpacing: -0.6,
    color: palette.foreground,
  },
  closingBtn: { marginTop: spacing.lg },

  /* Footer */
  footer: {
    marginTop: spacing.section,
    paddingHorizontal: spacing.base,
    paddingTop: spacing.xl,
    paddingBottom: spacing.xxl,
    borderTopWidth: 1,
    borderTopColor: palette.border,
    gap: spacing.lg,
  },
  footerWordmark: {
    fontFamily: fontFamily.bodySemi,
    fontSize: 16,
    letterSpacing: -0.3,
    color: palette.foreground,
  },
  footerLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  footerLink: {
    fontFamily: fontFamily.body,
    fontSize: 14,
    color: palette.body,
  },
  footerCopy: {
    fontFamily: fontFamily.body,
    fontSize: 14,
    color: palette.body,
  },
});
