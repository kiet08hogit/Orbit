import React, { useState } from 'react';
import {
  ImageSourcePropType,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';
import {
  ArrowRight,
  BadgeCheck,
  Heart,
  Layers,
  MapPin,
  MessageCircle,
  Plus,
  Tag,
  Users,
} from 'lucide-react-native';
import { fontFamily, palette, spacing, radius } from '@/theme';
import { AsciiMeetup, ProductPreview } from '@/components/LandingScenes';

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
    image: require('@/assets/images/landing/services-swag.jpg'),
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

const FEATURES: Array<{
  icon: typeof MessageCircle;
  title: string;
  body: string;
}> = [
  {
    icon: MessageCircle,
    title: 'Real-time chat',
    body: 'Message the seller about the item without trading numbers.',
  },
  {
    icon: Tag,
    title: 'Offers',
    body: 'Name your price. The seller accepts or declines.',
  },
  {
    icon: Layers,
    title: 'Swipe discovery',
    body: 'Go through new listings one at a time.',
  },
  {
    icon: Heart,
    title: 'Wishlist',
    body: 'Save listings and come back to them later.',
  },
  {
    icon: MapPin,
    title: 'Campus map',
    body: 'Pick the meetup spot on a map of campus.',
  },
  {
    icon: Users,
    title: 'Community feed',
    body: 'Post and talk with other students on your campus.',
  },
];

const FAQS = [
  {
    question: 'Who can join Orbit?',
    answer:
      'Any student with a .edu email. You verify it when you sign up, and only verified students can list, message, or buy.',
  },
  {
    question: 'When does the seller get paid?',
    answer:
      'When you pay, Stripe holds the payment instead of charging it straight through. The seller is paid only after entering your six-digit code at the meetup.',
  },
  {
    question: 'What if the meetup falls through?',
    answer:
      'Either of you can cancel the meetup, and the other person is notified. The payment is only captured when the seller enters the code, so a missed meetup does not pay out. You can set a new time in chat.',
  },
  {
    question: 'How long does a meetup code last?',
    answer: '24 hours.',
  },
];

const RAISED_BORDER = '#3a3a3a';

export default function Landing() {
  const router = useRouter();
  const { isSignedIn } = useAuth();
  const [openFaqs, setOpenFaqs] = useState<Record<string, boolean>>({});

  const browse = (category?: string) =>
    router.push(category ? `/listings?category=${category}` : '/listings');

  return (
    <View style={styles.screen}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <Text style={styles.heroTitle}>
            Sell second hand in your uni community
          </Text>
          <Text style={styles.heroSecond}>Pass on what you pre-loved</Text>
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

        <View style={styles.filterRow}>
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
        </View>

        <View style={styles.previewWrap}>
          <ProductPreview />
        </View>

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
                <View style={styles.cardImageWrap}>
                  <Image source={card.image} style={styles.cardImage} contentFit="cover" />
                </View>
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
                <View style={styles.offeringImageWrap}>
                  <Image source={o.image} style={styles.offeringImage} contentFit="cover" />
                </View>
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

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Everything happens inside Orbit.</Text>
          <View style={styles.features}>
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <View key={title} style={styles.feature}>
                <Icon size={18} color={palette.foreground} strokeWidth={1.75} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.featureTitle}>{title}</Text>
                  <Text style={styles.featureBody}>{body}</Text>
                </View>
              </View>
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

          <AsciiMeetup />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Questions</Text>
          <Pressable
            onPress={() => router.push('/faqs')}
            accessibilityRole="link"
            hitSlop={8}
            style={styles.faqAll}
          >
            <Text style={styles.inlineLinkLabel}>All FAQs</Text>
            <ArrowRight size={14} color={palette.body} />
          </Pressable>
          <View style={styles.faqs}>
            {FAQS.map((faq) => {
              const open = !!openFaqs[faq.question];
              return (
                <Pressable
                  key={faq.question}
                  onPress={() =>
                    setOpenFaqs((current) => ({ ...current, [faq.question]: !current[faq.question] }))
                  }
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open }}
                  style={styles.faq}
                >
                  <View style={styles.faqQuestion}>
                    <Text style={styles.faqQuestionLabel}>{faq.question}</Text>
                    <Plus
                      size={16}
                      color={palette.body}
                      style={{ transform: [{ rotate: open ? '45deg' : '0deg' }] }}
                    />
                  </View>
                  {open ? <Text style={styles.faqAnswer}>{faq.answer}</Text> : null}
                </Pressable>
              );
            })}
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
  heroSecond: {
    fontFamily: fontFamily.body,
    fontSize: 20,
    lineHeight: 26,
    color: palette.foreground,
    marginTop: spacing.sm,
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
    flexDirection: 'row',
    flexWrap: 'wrap',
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
    maxWidth: '48.5%',
    padding: 10,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.card,
    overflow: 'hidden',
  },
  cardImageWrap: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: palette.secondary,
  },
  cardImage: {
    ...StyleSheet.absoluteFillObject,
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
  offeringImageWrap: {
    width: '100%',
    aspectRatio: 4 / 3,
    overflow: 'hidden',
    backgroundColor: palette.secondary,
  },
  offeringImage: {
    ...StyleSheet.absoluteFillObject,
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
  previewWrap: { paddingHorizontal: spacing.base },
  features: {
    marginTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: palette.border,
  },
  feature: {
    flexDirection: 'row',
    gap: spacing.base,
    paddingVertical: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  featureTitle: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 15,
    color: palette.foreground,
  },
  featureBody: {
    fontFamily: fontFamily.body,
    fontSize: 14,
    lineHeight: 21,
    color: palette.body,
    marginTop: 4,
  },
  faqAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.base,
    alignSelf: 'flex-start',
  },
  faqs: {
    marginTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: palette.border,
  },
  faq: {
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
    paddingVertical: spacing.md,
  },
  faqQuestion: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.base,
  },
  faqQuestionLabel: {
    flex: 1,
    fontFamily: fontFamily.bodyMedium,
    fontSize: 16,
    color: palette.foreground,
  },
  faqAnswer: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    lineHeight: 22,
    color: palette.body,
    marginTop: spacing.sm,
    paddingRight: spacing.lg,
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
