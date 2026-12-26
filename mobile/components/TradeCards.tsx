import React, { useMemo, useRef, useState } from 'react';
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  PanResponder,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Heart,
  MapPin,
  MessageCircle,
  Tag,
  Users,
  X,
} from 'lucide-react-native';
import Svg, { Circle, Path, Rect, Text as SvgText } from 'react-native-svg';
import { fontFamily, palette, radius, spacing } from '@/theme';

const TRADES = [
  {
    id: 'desk',
    label: 'A desk setup',
    image: require('@/assets/images/landing/dorm.jpg'),
    title: 'Desk and chair',
    price: 80,
    offers: [55, 60, 70],
    chat: ['is the desk still up?', 'yea, i move out friday', 'bet, i can come thurs', 'library steps at 4?'],
    spot: 'Library steps',
    time: 'Thu, 4:00 PM',
    post: 'anyone got a truck thursday? moving a desk like 3 blocks',
    reply: 'i do, what time',
  },
  {
    id: 'jacket',
    label: 'A winter jacket',
    image: require('@/assets/images/landing/clothing.jpg'),
    title: 'Denim jacket, M',
    price: 35,
    offers: [20, 25, 30],
    chat: ['does it run small?', 'nah true to size', 'can i try it on first', 'ofc, student union?'],
    spot: 'Student union',
    time: 'Mon, 12:30 PM',
    post: 'its 20 degrees and i own one hoodie. selling jackets?',
    reply: 'just listed two',
  },
  {
    id: 'interview',
    label: 'Interview prep',
    image: require('@/assets/images/landing/services-swag.jpg'),
    title: 'Mock interview, 1 hr',
    price: 25,
    offers: [15, 18, 20],
    chat: ['got an interview tmr, u free?', 'i gotchu, graphs or dp?', 'both im cooked', 'engineering hall at 6'],
    spot: 'Engineering hall',
    time: 'Tue, 6:00 PM',
    post: 'who is doing mocks this week, need reps before friday',
    reply: 'me, check my listing',
  },
] as const;

type Trade = (typeof TRADES)[number];

function Panel({
  icon: Icon,
  title,
  meta,
  children,
}: {
  icon: typeof Tag;
  title: string;
  meta: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.panel}>
      <View style={styles.panelHead}>
        <Icon size={16} color={palette.foreground} strokeWidth={1.75} />
        <Text style={styles.panelTitle}>{title}</Text>
        <Text style={styles.panelMeta} numberOfLines={1}>
          {meta}
        </Text>
      </View>
      {children}
    </View>
  );
}

function Offers({ trade }: { trade: Trade }) {
  return (
    <Panel icon={Tag} title="Offers" meta={`Listed $${trade.price}`}>
      <View style={styles.offerItem}>
        <Image source={trade.image} style={styles.offerThumb} contentFit="cover" />
        <Text style={styles.offerName} numberOfLines={1}>
          {trade.title}
        </Text>
      </View>
      {trade.offers.map((offer, i) => {
        const accepted = i === trade.offers.length - 1;
        return (
          <View key={offer} style={styles.offerRow}>
            <Text style={[styles.offerPrice, !accepted && styles.offerDeclined]}>${offer}</Text>
            <View style={[styles.offerChip, accepted && styles.offerChipOn]}>
              {accepted ? <Check size={12} color={palette.onAccent} /> : null}
              <Text style={[styles.offerChipLabel, accepted && styles.offerChipLabelOn]}>
                {accepted ? 'Accepted' : 'Declined'}
              </Text>
            </View>
          </View>
        );
      })}
    </Panel>
  );
}

function Chat({ trade }: { trade: Trade }) {
  return (
    <>
      <Image source={trade.image} style={styles.chatBg} contentFit="cover" />
      <Panel icon={MessageCircle} title="Chat" meta={trade.title}>
        <View style={styles.chatBody}>
          {trade.chat.map((line, i) => (
            <View key={line} style={[styles.bubble, i % 2 ? styles.theirs : styles.mine]}>
              <Text style={[styles.bubbleText, !(i % 2) && styles.mineText]}>{line}</Text>
            </View>
          ))}
        </View>
      </Panel>
    </>
  );
}

function Spot({ trade }: { trade: Trade }) {
  return (
    <>
      <Svg viewBox="0 0 330 380" style={StyleSheet.absoluteFill}>
        <Rect width="330" height="380" fill="#141414" />
        <Path d="M-10 250 C80 210 90 330 190 300 S300 330 350 280 V400 H-10Z" fill="#1a231a" />
        <Path d="M-10 96 H340 M84 -10 V400 M238 -10 V400 M-10 226 H340" stroke="#2c2c2c" strokeWidth="13" fill="none" />
        <Path d="M8 14h58v60H8zM104 14h52v28h-52zM170 14h48v62h-48zM258 20h60v52h-60zM8 116h58v36H8zM8 166h40v42H8zM258 116h56v90h-28v-52h-28zM104 248h64v44h-64zM258 246h60v30h-60z" fill="#262626" />
      </Svg>
      <View style={styles.pin}>
        <View style={styles.pinHead}>
          <MapPin size={20} color={palette.onAccent} />
        </View>
        <View style={styles.pinStem} />
      </View>
      <View style={styles.spotBar}>
        <Text style={styles.spotName}>{trade.spot}</Text>
        <Text style={styles.spotTime}>{trade.time}</Text>
      </View>
    </>
  );
}

function EduSeal() {
  return (
    <>
      <Image
        source={require('@/assets/images/landing/uiuc-campus.jpg')}
        style={[StyleSheet.absoluteFill, { opacity: 0.35 }]}
        contentFit="cover"
      />
      <View style={styles.sealWrap}>
        <Svg viewBox="0 0 200 200" width={180} height={180}>
          <Circle cx="100" cy="100" r="80" fill="none" stroke="#fff" strokeWidth="24" />
          <SvgText x="100" y="108" fill="#fff" fontSize="36" fontWeight="600" textAnchor="middle">
            .edu
          </SvgText>
          <SvgText x="100" y="127" fill="#fff" fontSize="11.5" textAnchor="middle">
            Verified accounts
          </SvgText>
        </Svg>
      </View>
    </>
  );
}

function Swipe({ trade }: { trade: Trade }) {
  const start = Math.max(0, TRADES.findIndex((item) => item.id === trade.id));
  const [index, setIndex] = useState(start);
  const [dx, setDx] = useState(0);
  const current = TRADES[index % TRADES.length];
  const next = TRADES[(index + 1) % TRADES.length];

  const decide = (dir: 'left' | 'right') => {
    setIndex((value) => value + 1);
    setDx(0);
    void dir;
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderMove: (_, g) => setDx(g.dx),
        onPanResponderRelease: (_, g) => {
          if (g.dx > 70) decide('right');
          else if (g.dx < -70) decide('left');
          else setDx(0);
        },
        onPanResponderTerminate: () => setDx(0),
      }),
    [],
  );

  return (
    <View style={styles.swipeWrap}>
      <View style={styles.swipeNext}>
        <Image source={next.image} style={StyleSheet.absoluteFill} contentFit="cover" />
      </View>
      <View
        {...pan.panHandlers}
        style={[styles.swipeCard, { transform: [{ translateX: dx }, { rotate: `${dx / 18}deg` }] }]}
      >
        <Image source={current.image} style={StyleSheet.absoluteFill} contentFit="cover" />
        <View style={styles.swipeMeta}>
          <Text style={styles.swipeTitle} numberOfLines={1}>
            {current.title}
          </Text>
          <Text style={styles.swipePrice}>${current.price}</Text>
        </View>
      </View>
      <View style={styles.swipeActions}>
        <Pressable
          onPress={() => decide('left')}
          accessibilityRole="button"
          accessibilityLabel={`Pass on ${current.title}`}
          style={styles.passBtn}
        >
          <X size={20} color={palette.foreground} />
        </Pressable>
        <Pressable
          onPress={() => decide('right')}
          accessibilityRole="button"
          accessibilityLabel={`Save ${current.title}`}
          style={styles.saveBtn}
        >
          <Heart size={20} color={palette.onAccent} fill={palette.onAccent} />
        </Pressable>
      </View>
    </View>
  );
}

function Feed({ trade }: { trade: Trade }) {
  return (
    <Panel icon={Users} title="Community" meta="Your campus">
      {[trade.post, trade.reply].map((text, i) => (
        <View key={text} style={[styles.feedRow, i ? { paddingLeft: 24 } : null]}>
          <View style={[styles.avatar, { backgroundColor: i ? 'rgba(247,247,244,0.7)' : 'rgba(247,247,244,0.25)' }]} />
          <View style={{ flex: 1 }}>
            <Text style={styles.feedMeta}>{i ? 'Reply' : 'Student post'}</Text>
            <Text style={styles.feedText}>{text}</Text>
          </View>
        </View>
      ))}
    </Panel>
  );
}

const CARDS: { title: string; body: string; Visual: (props: { trade: Trade }) => React.ReactNode }[] = [
  { title: 'Offers', body: 'Name your price. The seller accepts or declines.', Visual: Offers },
  { title: 'Chat', body: 'Sort out the details without trading phone numbers.', Visual: Chat },
  { title: 'Campus map', body: 'Pick the meetup spot and time together.', Visual: Spot },
  { title: 'Students only', body: 'Everyone signs up with a .edu email.', Visual: EduSeal },
  { title: 'Swipe and save', body: 'Go through new listings one at a time and keep the good ones.', Visual: Swipe },
  { title: 'Community', body: 'Post and talk with other students on your campus.', Visual: Feed },
];

export function TradeCards() {
  const [trade, setTrade] = useState<Trade>(TRADES[0]);
  const [picker, setPicker] = useState(false);
  const rowRef = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = e.nativeEvent.contentOffset.x;
  };

  const scroll = (direction: number) => {
    rowRef.current?.scrollTo({ x: Math.max(0, offset.current + direction * 300), animated: true });
  };

  return (
    <View>
      <Text style={styles.heading}>One trade, start to finish.</Text>
      <Text style={styles.lede}>Pick something to trade and see how it goes on Orbit. These are samples.</Text>
      <View style={styles.controls}>
        <Pressable
          onPress={() => setPicker((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel="Sample trade"
          style={styles.select}
        >
          <Text style={styles.selectLabel}>{trade.label}</Text>
          <ChevronDown size={16} color={palette.foreground} />
        </Pressable>
        <Pressable onPress={() => scroll(-1)} accessibilityRole="button" accessibilityLabel="Previous cards" style={styles.navBtn}>
          <ChevronLeft size={20} color={palette.foreground} />
        </Pressable>
        <Pressable onPress={() => scroll(1)} accessibilityRole="button" accessibilityLabel="Next cards" style={styles.navBtn}>
          <ChevronRight size={20} color={palette.foreground} />
        </Pressable>
      </View>
      {picker ? (
        <View style={styles.menu}>
          {TRADES.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => {
                setTrade(item);
                setPicker(false);
              }}
              style={styles.menuItem}
            >
              <Text style={styles.menuLabel}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <ScrollView
        ref={rowRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={styles.row}
      >
        {CARDS.map(({ title, body, Visual }) => (
          <View key={`${title}-${trade.id}`} style={styles.card}>
            <View style={styles.visual}>
              {title === 'Swipe and save' ? <Swipe key={trade.id} trade={trade} /> : <Visual trade={trade} />}
            </View>
            <Text style={styles.cardTitle}>{title}</Text>
            <Text style={styles.cardBody}>{body}</Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 30,
    lineHeight: 33,
    letterSpacing: -1.2,
    color: palette.foreground,
  },
  lede: { marginTop: 12, fontFamily: fontFamily.body, fontSize: 16, color: palette.body },
  controls: { marginTop: spacing.lg, flexDirection: 'row', alignItems: 'center', gap: 8 },
  select: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  selectLabel: { fontFamily: fontFamily.bodyMedium, fontSize: 16, color: palette.foreground },
  navBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: palette.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menu: {
    marginTop: 8,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: radius.md,
    backgroundColor: palette.card,
  },
  menuItem: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  menuLabel: { fontFamily: fontFamily.body, fontSize: 15, color: palette.foreground },
  row: { gap: 20, paddingTop: 40, paddingRight: 16 },
  card: { width: 280 },
  visual: {
    height: 384,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: '#1a1a1a',
  },
  cardTitle: {
    marginTop: 20,
    fontFamily: fontFamily.bodyMedium,
    fontSize: 16,
    letterSpacing: -0.3,
    color: palette.foreground,
  },
  cardBody: { marginTop: 4, fontFamily: fontFamily.body, fontSize: 14, lineHeight: 19, color: palette.body },
  panel: {
    position: 'absolute',
    left: 32,
    right: 0,
    top: 36,
    bottom: 0,
    borderTopLeftRadius: 12,
    borderLeftWidth: 1,
    borderTopWidth: 1,
    borderColor: palette.border,
    backgroundColor: 'rgba(17,17,17,0.95)',
  },
  panelHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  panelTitle: { fontFamily: fontFamily.bodyMedium, fontSize: 13, color: palette.foreground },
  panelMeta: { marginLeft: 'auto', maxWidth: 120, fontFamily: fontFamily.body, fontSize: 12, color: palette.body },
  offerItem: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  offerThumb: { width: 44, height: 44, borderRadius: 6 },
  offerName: { flex: 1, fontFamily: fontFamily.bodyMedium, fontSize: 13, color: palette.foreground },
  offerRow: {
    marginHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: palette.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  offerPrice: { fontFamily: fontFamily.body, fontSize: 15, color: palette.foreground },
  offerDeclined: { color: palette.body, textDecorationLine: 'line-through' },
  offerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    backgroundColor: palette.muted,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  offerChipOn: { backgroundColor: palette.primary },
  offerChipLabel: { fontFamily: fontFamily.body, fontSize: 12, color: palette.body },
  offerChipLabelOn: { color: palette.onAccent, fontFamily: fontFamily.bodyMedium },
  chatBg: { ...StyleSheet.absoluteFill, opacity: 0.45 },
  chatBody: { padding: 16, gap: 8 },
  bubble: { maxWidth: '85%', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  mine: { alignSelf: 'flex-end', backgroundColor: palette.primary },
  theirs: { alignSelf: 'flex-start', backgroundColor: palette.muted },
  bubbleText: { fontFamily: fontFamily.body, fontSize: 13, lineHeight: 18, color: palette.foreground },
  mineText: { color: palette.onAccent },
  pin: { position: 'absolute', left: '49%', top: '42%', alignItems: 'center', marginLeft: -22, marginTop: -44 },
  pinHead: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinStem: { width: 2, height: 12, backgroundColor: palette.primary },
  spotBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.card,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  spotName: { fontFamily: fontFamily.bodyMedium, fontSize: 13, color: palette.foreground },
  spotTime: { fontFamily: fontFamily.body, fontSize: 13, color: palette.body },
  sealWrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  swipeWrap: { flex: 1 },
  swipeNext: {
    position: 'absolute',
    left: '17%',
    right: '17%',
    top: '9%',
    bottom: '23%',
    borderRadius: 12,
    overflow: 'hidden',
    opacity: 0.6,
    transform: [{ rotate: '-6deg' }],
    backgroundColor: palette.muted,
  },
  swipeCard: {
    position: 'absolute',
    left: '17%',
    right: '17%',
    top: '9%',
    bottom: '23%',
    borderRadius: 12,
    overflow: 'hidden',
  },
  swipeMeta: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 12,
    paddingBottom: 12,
    paddingTop: 36,
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  swipeTitle: { flex: 1, fontFamily: fontFamily.bodyMedium, fontSize: 13, color: '#ffffff' },
  swipePrice: { fontFamily: fontFamily.bodyMedium, fontSize: 13, color: '#ffffff' },
  swipeActions: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 18,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
  },
  passBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedRow: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  avatar: { width: 28, height: 28, borderRadius: 14 },
  feedMeta: { fontFamily: fontFamily.body, fontSize: 12, color: palette.body },
  feedText: { marginTop: 2, fontFamily: fontFamily.body, fontSize: 13, lineHeight: 18, color: palette.foreground },
});
