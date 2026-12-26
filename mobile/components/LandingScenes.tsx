import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Dimensions,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewInstance,
} from 'react-native';
import { BadgeCheck, Check, Lock, RotateCcw } from 'lucide-react-native';
import { fontFamily, palette, radius, spacing } from '@/theme';
import { HandoffScene } from '@/components/HandoffScene';

const GRAPH_TOTAL = '1,101';
const GRAPH_WEEKS =
  '0000000 1000001 1101110 1011000 0000000 0000000 0000012 0000000 0000000 0000000 0000000 0000000 0011110 0000000 0000000 0000000 0000011 1111110 1101110 2000000 0001111 1111111 1111111 1101110 0101011 0011111 0111011 1011100 1100110 0101111 0000000 0100001 0110100 0000000 0000000 0011111 0101100 0001111 1000011 1111110 1000001 1001101 1002233 1101111 1000110 1110110 0001010 0110110 1111010 0111000 0001100 0101112 1114100'.split(
    ' ',
  );
const GRAPH_MONTHS: [string, number][] = [
  ['Jan', 2], ['Feb', 6], ['Mar', 10], ['Apr', 15], ['May', 19], ['Jun', 24],
  ['Jul', 28], ['Aug', 32], ['Sep', 37], ['Oct', 41], ['Nov', 45], ['Dec', 50],
];
const GRAPH_DAYS: [string, number][] = [['Mon', 1], ['Wed', 3], ['Fri', 5]];
const GRAPH_LEVELS = ['#1f2428', '#16391a', '#346a35', '#529e4e', '#79d071'];
const CODE = '481027';

function ContributionGraph() {
  return (
    <View style={styles.graph}>
      <Text style={styles.graphTitle}>
        <Text style={styles.graphCount}>{GRAPH_TOTAL}</Text>
        {' contributions in the last year'}
      </Text>
      <View style={styles.graphBody}>
        <View style={styles.graphDays}>
          {GRAPH_DAYS.map(([label, day]) => (
            <Text key={label} style={[styles.graphDay, { top: `${((day + 0.15) / 7) * 100}%` }]}>
              {label}
            </Text>
          ))}
        </View>
        <View style={styles.graphMain}>
          <View style={styles.graphMonths}>
            {GRAPH_MONTHS.map(([label, week]) => (
              <Text
                key={`${label}-${week}`}
                style={[styles.graphMonth, { left: `${(week / GRAPH_WEEKS.length) * 100}%` }]}
              >
                {label}
              </Text>
            ))}
          </View>
          <View style={styles.graphGrid}>
            {GRAPH_WEEKS.map((week, w) => (
              <View key={w} style={styles.graphWeek}>
                {[...week].map((level, d) => (
                  <View
                    key={`${w}-${d}`}
                    style={[styles.graphCell, { backgroundColor: GRAPH_LEVELS[Number(level)] }]}
                  />
                ))}
              </View>
            ))}
          </View>
        </View>
      </View>
      <View style={styles.legend}>
        <Text style={styles.legendLabel}>Less</Text>
        {GRAPH_LEVELS.map((color) => (
          <View key={color} style={[styles.legendCell, { backgroundColor: color }]} />
        ))}
        <Text style={styles.legendLabel}>More</Text>
      </View>
    </View>
  );
}

export function ProductPreview() {
  return (
    <View
      style={styles.preview}
      accessibilityRole="image"
      accessibilityLabel="Sample Orbit listing for a LeetCode mock interview, with a chat where the buyer later lands a software engineering offer"
    >
      <View style={styles.listing}>
        <ContributionGraph />
        <View style={styles.listingRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.listingTitle} numberOfLines={1}>
              LeetCode mock interview
            </Text>
            <View style={styles.verifiedRow}>
              <BadgeCheck size={13} color={palette.body} />
              <Text style={styles.verifiedLabel}>Verified .edu seller</Text>
            </View>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.price}>$25</Text>
            <Text style={styles.sample}>Sample</Text>
          </View>
        </View>
      </View>

      <View style={styles.chat}>
        <View style={styles.chatHead}>
          <Text style={styles.chatHeadLabel}>Chat</Text>
          <View style={styles.chatGrab} />
        </View>
        <View style={styles.mine}>
          <Text style={styles.mineText}>yo i got an interview tmr, i need a lc mock or sth</Text>
        </View>
        <View style={styles.theirs}>
          <Text style={styles.theirsText}>i gotchu</Text>
        </View>
        <Text style={styles.later}>5 days later</Text>
        <View style={styles.mine}>
          <Text style={styles.mineText}>yo i got a swe offer, orbit is goatedd</Text>
        </View>
      </View>
    </View>
  );
}

export function AsciiMeetup({ children }: { children?: React.ReactNode }) {
  const wrapRef = useRef<ViewInstance>(null);
  const reducedRef = useRef(false);
  const remainingRef = useRef(1700);
  const [inView, setInView] = useState(false);
  const [canvasOnScreen, setCanvasOnScreen] = useState(false);
  const [runId, setRunId] = useState(0);
  const [phase, setPhase] = useState<'waiting' | 'ready' | 'verified'>('waiting');
  const [value, setValue] = useState('');
  const [error, setError] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (inView) return;
    let cancelled = false;
    const check = () => {
      wrapRef.current?.measureInWindow((_x, y, _width, height) => {
        if (cancelled || height <= 0) return;
        const windowHeight = Dimensions.get('window').height;
        const visible = Math.min(y + height, windowHeight) - Math.max(y, 0);
        if (visible / height >= 0.4) setInView(true);
      });
    };
    check();
    const poll = setInterval(check, 160);
    return () => {
      cancelled = true;
      clearInterval(poll);
    };
  }, [inView]);

  useEffect(() => {
    remainingRef.current = 1700;
  }, [runId]);

  useEffect(() => {
    if (!inView || !canvasOnScreen) return;
    let stopped = false;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (stopped) return;
      reducedRef.current = enabled;
      setReduced(enabled);
      if (enabled) {
        setPhase((current) => (current === 'waiting' ? 'ready' : current));
      }
    });
    if (!reducedRef.current) {
      const wait = remainingRef.current;
      if (wait <= 0) {
        setPhase((current) => (current === 'waiting' ? 'ready' : current));
        return () => {
          stopped = true;
        };
      }
      const started = Date.now();
      const timer = setTimeout(() => {
        remainingRef.current = 0;
        setPhase((current) => (current === 'waiting' ? 'ready' : current));
      }, wait);
      return () => {
        stopped = true;
        clearTimeout(timer);
        remainingRef.current = Math.max(0, wait - (Date.now() - started));
      };
    }
    return () => {
      stopped = true;
    };
  }, [runId, inView, canvasOnScreen]);

  const verified = phase === 'verified';

  const onType = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, CODE.length);
    setError(false);
    setValue(digits);
    if (digits.length < CODE.length) return;
    if (digits === CODE) {
      setPhase('verified');
      return;
    }
    setError(true);
    setValue('');
  };

  const replay = () => {
    setValue('');
    setError(false);
    remainingRef.current = 1700;
    setPhase(reducedRef.current ? 'ready' : 'waiting');
    setRunId((n) => n + 1);
  };

  const caption =
    phase === 'waiting'
      ? 'Waiting for the buyer...'
      : verified
        ? 'Verified. The buyer can head home.'
        : "You're the seller. Type the buyer's code.";

  return (
    <View ref={wrapRef} collapsable={false} style={styles.meetup}>
      <View accessibilityLabel="The seller holds out a parcel. The buyer holds out a phone.">
        <HandoffScene
          typed={value}
          verified={verified}
          wrong={error}
          waiting={phase === 'waiting'}
          reduced={reduced}
          active={inView}
          runId={runId}
          onVisibleChange={setCanvasOnScreen}
        />
      </View>

      <View style={styles.meetupCard}>
        <View style={styles.meetupHead}>
          <Text style={styles.meetupCaption}>Meetup, example</Text>
          {verified ? (
            <Pressable onPress={replay} accessibilityRole="button" style={styles.replayBtn}>
              <RotateCcw size={14} color={palette.body} />
              <Text style={styles.replay}>Replay</Text>
            </Pressable>
          ) : null}
        </View>
        <Text style={styles.prompt}>{caption}</Text>
        <View style={styles.digits}>
          {[...CODE].map((_, index) => {
            const active = phase === 'ready' && index === value.length;
            return (
              <View
                key={index}
                style={[styles.digit, active && styles.digitActive, error && styles.digitError]}
              >
                <Text style={styles.digitLabel}>{verified ? CODE[index] : value[index] ?? ''}</Text>
              </View>
            );
          })}
          <TextInput
            keyboardAppearance="dark"
            value={verified ? CODE : value}
            onChangeText={onType}
            editable={phase === 'ready'}
            keyboardType="number-pad"
            maxLength={CODE.length}
            accessibilityLabel="Meetup code"
            style={styles.codeInput}
          />
        </View>
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error ? "That's not the buyer's code. Try again." : ' '}
        </Text>
        <View style={styles.payRow}>
          <Text style={styles.payMuted}>Payment</Text>
          <View style={styles.payStatus}>
            {verified ? <Check size={14} color={palette.foreground} /> : <Lock size={14} color={palette.foreground} />}
            <Text style={styles.payStrong}>{verified ? 'Released to seller' : 'Held until entered'}</Text>
          </View>
        </View>
      </View>

      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { marginTop: spacing.xl },
  listing: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.card,
    overflow: 'hidden',
  },
  graph: {
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.md,
  },
  graphTitle: {
    fontFamily: fontFamily.body,
    fontSize: 14,
    color: palette.foreground,
  },
  graphCount: { fontVariant: ['tabular-nums'] },
  graphBody: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  graphDays: {
    width: 22,
    alignSelf: 'stretch',
    marginTop: 14,
  },
  graphDay: {
    position: 'absolute',
    left: 0,
    fontFamily: fontFamily.body,
    fontSize: 9,
    color: palette.body,
  },
  graphMain: { flex: 1 },
  graphMonths: {
    height: 14,
    position: 'relative',
  },
  graphMonth: {
    position: 'absolute',
    top: 0,
    fontFamily: fontFamily.body,
    fontSize: 9,
    color: palette.body,
  },
  graphGrid: {
    flexDirection: 'row',
    gap: 1,
  },
  graphWeek: { flex: 1, gap: 1 },
  graphCell: { width: '100%', aspectRatio: 1, borderRadius: 1.5 },
  legend: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 3,
  },
  legendLabel: {
    fontFamily: fontFamily.body,
    fontSize: 10,
    color: palette.body,
    marginHorizontal: 4,
  },
  legendCell: { width: 8, height: 8, borderRadius: 1.5 },
  listingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.base,
    paddingHorizontal: spacing.base,
    paddingTop: spacing.base,
    paddingBottom: 56,
  },
  listingTitle: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 15,
    color: palette.foreground,
  },
  verifiedRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  verifiedLabel: { fontFamily: fontFamily.body, fontSize: 12, color: palette.body },
  price: { fontFamily: fontFamily.monoMedium, fontSize: 15, color: palette.foreground },
  sample: { fontFamily: fontFamily.body, fontSize: 12, color: palette.body, marginTop: 4 },
  chat: {
    marginTop: -44,
    width: '78%',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: '#3a3a3a',
    backgroundColor: '#161616',
    padding: spacing.sm,
    gap: spacing.xs,
  },
  chatHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingBottom: spacing.xs,
  },
  chatHeadLabel: { fontFamily: fontFamily.body, fontSize: 12, color: palette.body },
  chatGrab: { width: 40, height: 6, borderRadius: radius.pill, backgroundColor: palette.muted },
  mine: {
    alignSelf: 'flex-end',
    maxWidth: '85%',
    borderRadius: radius.md,
    backgroundColor: palette.primary,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  mineText: { fontFamily: fontFamily.body, fontSize: 13, lineHeight: 18, color: palette.onAccent },
  theirs: {
    alignSelf: 'flex-start',
    maxWidth: '85%',
    borderRadius: radius.md,
    backgroundColor: palette.secondary,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  theirsText: { fontFamily: fontFamily.body, fontSize: 13, lineHeight: 18, color: palette.foreground },
  later: {
    textAlign: 'center',
    fontFamily: fontFamily.body,
    fontSize: 11,
    color: palette.body,
    paddingVertical: 2,
  },
  meetup: { marginTop: spacing.xl, gap: spacing.lg },
  meetupCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.card,
    padding: spacing.lg,
  },
  meetupHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  meetupCaption: { fontFamily: fontFamily.body, fontSize: 13, color: palette.body },
  replayBtn: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  replay: { fontFamily: fontFamily.body, fontSize: 13, color: palette.body },
  prompt: { marginTop: spacing.md, fontFamily: fontFamily.body, fontSize: 13, color: palette.body },
  digits: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.sm },
  digit: {
    flex: 1,
    aspectRatio: 4 / 5,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  digitActive: { borderColor: palette.foreground },
  digitError: { borderColor: palette.error },
  digitLabel: { fontFamily: fontFamily.monoMedium, fontSize: 22, color: palette.foreground },
  codeInput: { ...StyleSheet.absoluteFill, opacity: 0 },
  error: {
    minHeight: 18,
    marginTop: spacing.xs,
    fontFamily: fontFamily.body,
    fontSize: 12,
    color: palette.body,
  },
  payRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
    paddingTop: spacing.base,
    borderTopWidth: 1,
    borderTopColor: palette.border,
  },
  payMuted: { fontFamily: fontFamily.body, fontSize: 14, color: palette.body },
  payStatus: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  payStrong: { fontFamily: fontFamily.bodyMedium, fontSize: 14, color: palette.foreground },
});
