import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useAuth } from '@/lib/auth-context';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowRight, Plus, Search } from 'lucide-react-native';
import { fontFamily, palette, radius, spacing } from '@/theme';
import { AsciiMeetup, ProductPreview } from '@/components/LandingScenes';
import { CategoryPanels } from '@/components/CategoryPanels';
import { HeroBeams } from '@/components/HeroBeams';
import { TradeCards } from '@/components/TradeCards';

const FILTERS = [
  { id: 'DORM', label: 'Dorm' },
  { id: 'SUBLEASE', label: 'Sublease' },
  { id: 'CLOTHES', label: 'Clothes' },
  { id: 'SCHOOL', label: 'School' },
  { id: 'LEISURE', label: 'Leisure' },
  { id: 'ACCESSORIES', label: 'Accessories' },
  { id: 'SERVICES', label: 'Services' },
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

export default function Landing() {
  const router = useRouter();
  const { isSignedIn, isLoaded } = useAuth();
  const [query, setQuery] = useState('');
  const [openFaqs, setOpenFaqs] = useState<Record<string, boolean>>({});

  const browse = (category?: string, q?: string) => {
    const params = new URLSearchParams();
    if (category) params.set('category', category);
    if (q?.trim()) params.set('q', q.trim());
    const suffix = params.toString();
    router.push(suffix ? `/listings?${suffix}` : '/listings');
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.nav}>
        <View style={styles.brand}>
          <Image
            source={require('@/assets/images/landing/orbit-logo-transparent.png')}
            style={styles.logo}
            contentFit="contain"
          />
          <Text style={styles.wordmark}>Orbit</Text>
        </View>
        <View style={styles.navLinks}>
          <Pressable onPress={() => router.push('/about')} accessibilityRole="link" style={styles.navLink}>
            <Text style={styles.navLinkLabel}>About Orbit</Text>
          </Pressable>
          {isLoaded && !isSignedIn ? (
            <Pressable onPress={() => router.push('/sign-in')} accessibilityRole="button" style={styles.joinBtn}>
              <Text style={styles.joinLabel}>Join the community</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={styles.hero}>
          <HeroBeams />
          <Text style={styles.heroTitle}>Sell second hand in your uni community</Text>
          <Text style={styles.heroSecond}>Pass on what you pre love</Text>

          <View style={styles.searchRow}>
            <View style={styles.searchField}>
              <Search size={16} color={palette.body} />
              <TextInput
                keyboardAppearance="dark"
                value={query}
                onChangeText={setQuery}
                placeholder="Search campus listings"
                placeholderTextColor={palette.body}
                returnKeyType="search"
                onSubmitEditing={() => browse(undefined, query)}
                accessibilityLabel="Search campus listings"
                style={styles.searchInput}
              />
            </View>
            <Pressable
              onPress={() => browse(undefined, query)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.searchBtn, pressed && styles.pressed]}
            >
              <Text style={styles.searchBtnLabel}>Search</Text>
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

          <ProductPreview />
        </View>

        <View style={styles.categorySection}>
          <View style={styles.categoryHead}>
            <Text style={styles.sectionTitle}>Every move-out is someone’s move-in</Text>
            <Pressable onPress={() => browse()} accessibilityRole="link" style={styles.inlineLink}>
              <Text style={styles.inlineStrong}>See all listings</Text>
              <ArrowRight size={16} color={palette.foreground} />
            </Pressable>
          </View>
          <CategoryPanels />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Paid when the item changes hands.</Text>
          <AsciiMeetup>
            <View style={styles.steps}>
              {STEPS.map((step, i) => (
                <View key={step.title} style={[styles.step, i > 0 && styles.stepDivider]}>
                  <Text style={styles.stepTitle}>{step.title}</Text>
                  <Text style={styles.stepBody}>{step.body}</Text>
                </View>
              ))}
            </View>
          </AsciiMeetup>
        </View>

        <View style={styles.section}>
          <TradeCards />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Questions</Text>
          <Pressable onPress={() => router.push('/faqs')} accessibilityRole="link" style={styles.faqAll}>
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

        <View style={styles.closing}>
          <Text style={styles.closingTitle}>See what students on your campus are selling.</Text>
          <Pressable
            onPress={() => browse()}
            accessibilityRole="button"
            style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
          >
            <Text style={styles.primaryBtnLabel}>Open the marketplace</Text>
            <ArrowRight size={16} color={palette.onAccent} />
          </Pressable>
        </View>

        <View style={styles.footer}>
          <View style={styles.brand}>
            <Image
              source={require('@/assets/images/landing/orbit-logo-transparent.png')}
              style={styles.logo}
              contentFit="contain"
            />
            <Text style={styles.footerWordmark}>Orbit</Text>
          </View>
          <Text style={styles.footerTag}>Second hand, student to student.</Text>
          <View style={styles.footerCols}>
            <View style={styles.footerCol}>
              <Text style={styles.footerHead}>Marketplace</Text>
              {[
                ['All listings', undefined],
                ['Dorm', 'DORM'],
                ['Clothes', 'CLOTHES'],
                ['Services', 'SERVICES'],
                ['Subleases', 'SUBLEASE'],
              ].map(([label, category]) => (
                <Pressable
                  key={label}
                  onPress={() => browse(category)}
                  accessibilityRole="link"
                  style={styles.footerLinkHit}
                >
                  <Text style={styles.footerLink}>{label}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.footerCol}>
              <Text style={styles.footerHead}>Orbit</Text>
              <Pressable onPress={() => router.push('/about')} style={styles.footerLinkHit}>
                <Text style={styles.footerLink}>About</Text>
              </Pressable>
              <Pressable onPress={() => router.push('/(tabs)/community')} style={styles.footerLinkHit}>
                <Text style={styles.footerLink}>Community</Text>
              </Pressable>
              <Pressable onPress={() => router.push('/faqs')} style={styles.footerLinkHit}>
                <Text style={styles.footerLink}>FAQs</Text>
              </Pressable>
            </View>
          </View>
          <Text style={styles.footerCopy}>© {new Date().getFullYear()} Orbit</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.background },
  pressed: { opacity: 0.85 },
  chipPressed: { borderColor: '#3a3a3a', backgroundColor: palette.card },
  nav: {
    minHeight: 48,
    paddingHorizontal: spacing.base,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  brand: { flexDirection: 'row', alignItems: 'center' },
  logo: { width: 36, height: 36 },
  wordmark: {
    marginLeft: -4,
    fontFamily: fontFamily.bodySemi,
    fontSize: 20,
    letterSpacing: -0.8,
    color: palette.foreground,
  },
  navLinks: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
  navLink: { minHeight: 44, justifyContent: 'center' },
  navLinkLabel: { fontFamily: fontFamily.body, fontSize: 14, color: palette.body },
  navLinkStrong: { fontFamily: fontFamily.bodyMedium, fontSize: 14, color: palette.foreground },
  joinBtn: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  joinLabel: { fontFamily: fontFamily.bodyMedium, fontSize: 13, color: palette.onAccent },
  hero: {
    overflow: 'hidden',
    paddingHorizontal: spacing.base,
    paddingTop: 56,
    paddingBottom: 240,
  },
  heroTitle: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 42,
    lineHeight: 43,
    letterSpacing: -1.6,
    color: palette.foreground,
  },
  heroSecond: {
    marginTop: spacing.md,
    fontFamily: fontFamily.body,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.4,
    color: palette.body,
  },
  searchRow: { marginTop: spacing.xl, gap: spacing.xs },
  searchField: {
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.card,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontFamily: fontFamily.body,
    fontSize: 16,
    color: palette.foreground,
    paddingVertical: 12,
  },
  searchBtn: {
    minHeight: 48,
    borderRadius: radius.md,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBtnLabel: { fontFamily: fontFamily.bodyMedium, fontSize: 15, color: palette.onAccent },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.base,
  },
  filterChip: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterLabel: { fontFamily: fontFamily.body, fontSize: 14, color: palette.body },
  categorySection: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.lg,
    paddingBottom: spacing.section,
  },
  categoryHead: { marginBottom: spacing.xl, gap: spacing.sm },
  section: { paddingHorizontal: spacing.base, paddingTop: spacing.sectionLg },
  sectionTitle: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 30,
    lineHeight: 33,
    letterSpacing: -1.2,
    color: palette.foreground,
  },
  inlineLink: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  inlineStrong: { fontFamily: fontFamily.bodyMedium, fontSize: 14, color: palette.foreground },
  inlineLinkLabel: { fontFamily: fontFamily.body, fontSize: 14, color: palette.body },
  steps: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: palette.border,
  },
  step: { paddingVertical: spacing.md },
  stepDivider: { borderTopWidth: 1, borderTopColor: palette.border },
  stepTitle: { fontFamily: fontFamily.bodyMedium, fontSize: 15, color: palette.foreground },
  stepBody: {
    marginTop: 4,
    fontFamily: fontFamily.body,
    fontSize: 14,
    lineHeight: 21,
    color: palette.body,
  },
  faqAll: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
  },
  faqs: { borderTopWidth: 1, borderTopColor: palette.border },
  faq: { borderBottomWidth: 1, borderBottomColor: palette.border, paddingVertical: spacing.md },
  faqQuestion: {
    minHeight: 44,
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
    paddingRight: spacing.lg,
    paddingBottom: spacing.sm,
  },
  closing: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sectionLg,
    alignItems: 'center',
  },
  closingTitle: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 30,
    lineHeight: 33,
    letterSpacing: -1.2,
    color: palette.foreground,
    textAlign: 'center',
  },
  primaryBtn: {
    marginTop: spacing.xl,
    minHeight: 48,
    paddingHorizontal: 24,
    borderRadius: radius.md,
    backgroundColor: palette.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primaryBtnLabel: { fontFamily: fontFamily.bodyMedium, fontSize: 15, color: palette.onAccent },
  footer: {
    backgroundColor: '#0d0d0d',
    paddingHorizontal: spacing.base,
    paddingTop: spacing.xxl,
    paddingBottom: spacing.xxl,
  },
  footerWordmark: {
    marginLeft: -4,
    fontFamily: fontFamily.bodySemi,
    fontSize: 24,
    letterSpacing: -1,
    color: palette.foreground,
  },
  footerTag: { marginTop: 8, fontFamily: fontFamily.body, fontSize: 14, color: 'rgba(255,255,255,0.65)' },
  footerCols: { marginTop: spacing.xl, flexDirection: 'row', gap: spacing.xl },
  footerCol: { flex: 1 },
  footerHead: { fontFamily: fontFamily.bodyMedium, fontSize: 15, color: palette.foreground },
  footerLinkHit: { minHeight: 44, justifyContent: 'center' },
  footerLink: { fontFamily: fontFamily.body, fontSize: 15, color: 'rgba(255,255,255,0.65)' },
  footerCopy: {
    marginTop: spacing.xxl,
    fontFamily: fontFamily.body,
    fontSize: 13,
    color: 'rgba(255,255,255,0.65)',
  },
});
