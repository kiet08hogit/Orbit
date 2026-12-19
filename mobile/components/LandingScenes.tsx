import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Dimensions,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BadgeCheck, Check, Lock } from 'lucide-react-native';
import { fontFamily, palette, radius, spacing } from '@/theme';

const GRAPH_SOLVED = 904;
const GRAPH_START = Date.UTC(2025, 11, 19);
const GRAPH_END = Date.UTC(2026, 11, 18);
const DAY_MS = 86_400_000;
const GRAPH_GREENS = ['#363636', '#0e4429', '#006d32', '#26a641', '#7ee08a'];
const GRAPH_DENSITY = [0.06, 0.08, 0.1, 0.12, 0.45, 0.55, 0.5, 0.55, 0.45, 0.5, 0.65, 0.55, 0.6];
const CELL = 7;
const CELL_GAP = 2;

const noise = (n: number) => {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

const GRAPH_LEVELS = Array.from({ length: (GRAPH_END - GRAPH_START) / DAY_MS + 1 }, (_, i) => {
  const date = new Date(GRAPH_START + i * DAY_MS);
  const month = (date.getUTCFullYear() - 2025) * 12 + date.getUTCMonth() - 11;
  if (noise(i) >= GRAPH_DENSITY[month]) return 0;
  if (noise(i + 900) > 0.94) return 4;
  return 1 + Math.floor(noise(i + 500) * 2.4);
});

const GRAPH_ACTIVE_DAYS = GRAPH_LEVELS.filter(Boolean).length;
const GRAPH_MAX_STREAK = GRAPH_LEVELS.reduce(
  (acc, level) => {
    const run = level ? acc.run + 1 : 0;
    return { run, max: Math.max(acc.max, run) };
  },
  { run: 0, max: 0 },
).max;

const GRAPH_MONTHS = Array.from({ length: 13 }, (_, k) => {
  const first = Date.UTC(2025, 11 + k, 1);
  const from = Math.max(first, GRAPH_START);
  const to = Math.min(Date.UTC(2025, 12 + k, 0), GRAPH_END);
  const lead = new Date(first).getUTCDay();
  const days = Array.from({ length: (to - from) / DAY_MS + 1 }, (_, j) => {
    const t = from + j * DAY_MS;
    const date = new Date(t);
    return {
      level: GRAPH_LEVELS[(t - GRAPH_START) / DAY_MS],
      row: date.getUTCDay(),
      col: Math.floor((date.getUTCDate() - 1 + lead) / 7),
    };
  });
  const minCol = days[0].col;
  return {
    label: new Date(first).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }),
    cols: days[days.length - 1].col - minCol + 1,
    days: days.map((day) => ({ ...day, col: day.col - minCol })),
  };
});

const CODE = '481027';
const COLS = 36;
const ROWS = 14;
const GROUND = 13;
const LAMP_X = 0;
const SELLER_X = 9;
const BUYER_STOP = 22;
const WALK_MS = 2200;
const ASK_CHAR_MS = 45;
const CODE_CHAR_MS = 90;
const ASK = "what's the code?";

const LAMP = [
  '  ____  ',
  ' /____\\ ',
  ' \\    / ',
  '  \\__/  ',
  '   ||   ',
  '   ||   ',
  '  _||_  ',
  ' /____\\ ',
];
const LAMP_TOP = GROUND - LAMP.length;
const STAND = ['  | |  ', '  | |  ', ' _| |_ '];
const STEP = ['  | |  ', '  / \\  ', ' /   \\ '];
const PERSON_TOP = GROUND - 8;

const person = (face: string, legs: string[]) => [
  '  ___  ',
  ` (${face}) `,
  '  \\_/  ',
  ' /| |\\ ',
  '/ |_| \\',
  ...legs,
];

const bubble = (text: string) => {
  const line = '-'.repeat(text.length + 2);
  return [`.${line}.`, `| ${text} |`, `'${line}'`];
};

const readyAt = WALK_MS + 300 + ASK.length * ASK_CHAR_MS + 500 + CODE.length * CODE_CHAR_MS;

export function meetupLines(elapsed: number, typed: string, wrong: boolean, verified: boolean) {
  const grid = Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => ' '));
  const put = (x: number, y: number, rows: string[], opaque = false) => {
    rows.forEach((row, dy) => {
      [...row].forEach((ch, dx) => {
        if (ch === ' ' && !opaque) return;
        const cx = x + dx;
        const cy = y + dy;
        if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return;
        grid[cy][cx] = ch;
      });
    });
  };

  put(0, GROUND, ['_'.repeat(COLS)]);
  put(LAMP_X, LAMP_TOP, LAMP);
  put(LAMP_X + 2, LAMP_TOP + 2, ['~~~~']);

  const walk = Math.min(1, Math.max(0, elapsed / WALK_MS));
  const eased = 1 - (1 - walk) ** 3;
  const buyerX = Math.round(COLS + 2 + (BUYER_STOP - COLS - 2) * eased);
  const moving = walk > 0 && walk < 1;
  const face = verified ? '^ ^' : 'o o';
  put(SELLER_X, PERSON_TOP, person(face, STAND));
  put(buyerX, PERSON_TOP, person(face, moving && Math.floor(elapsed / 160) % 2 ? STEP : STAND));

  const askAt = WALK_MS + 300;
  const askChars = Math.floor((elapsed - askAt) / ASK_CHAR_MS);
  const codeAt = askAt + ASK.length * ASK_CHAR_MS + 500;
  const codeChars = Math.floor((elapsed - codeAt) / CODE_CHAR_MS);

  let sellerText = ASK.slice(0, Math.max(0, askChars));
  if (verified) sellerText = 'verified. paid!';
  else if (wrong) sellerText = 'hmm, not it';
  else if (typed) sellerText = [...CODE].map((_, i) => typed[i] ?? '_').join(' ');
  if (sellerText) {
    put(0, PERSON_TOP - 4, bubble(sellerText), true);
    put(SELLER_X + 1, PERSON_TOP - 1, ['/']);
  }
  if (codeChars > 0 || verified) {
    const shown = verified
      ? 'ty!'
      : [...CODE.slice(0, Math.min(CODE.length, Math.max(codeChars, 0)))].join(' ');
    if (shown) {
      const rows = bubble(shown);
      put(COLS - rows[0].length, PERSON_TOP - 4, rows, true);
      put(BUYER_STOP + 2, PERSON_TOP - 1, ['/']);
    }
  }

  return grid.map((row) => row.join('').replace(/ /g, '\u00a0'));
}

export function ProductPreview() {
  return (
    <View
      style={styles.preview}
      accessibilityRole="image"
      accessibilityLabel="Sample Orbit listing for a LeetCode mock interview, with a chat where the buyer later lands a software engineering offer"
    >
      <View style={styles.listing}>
        <View style={styles.graph}>
          <Text style={styles.graphSolved}>
            <Text style={styles.graphCount}>{GRAPH_SOLVED}</Text>
            {' problems solved in the past year'}
          </Text>
          <Text style={styles.graphMeta}>
            Total active days: <Text style={styles.graphMetaStrong}>{GRAPH_ACTIVE_DAYS}</Text>
            {'   '}
            Max streak: <Text style={styles.graphMetaStrong}>{GRAPH_MAX_STREAK}</Text>
          </Text>
          <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false}>
            <View style={styles.months}>
              {GRAPH_MONTHS.map((month, monthIndex) => (
                <View
                  key={monthIndex}
                  style={{ width: month.cols * (CELL + CELL_GAP), height: 7 * (CELL + CELL_GAP) + 16 }}
                >
                  {month.days.map((day) => (
                    <View
                      key={`${month.label}-${day.row}-${day.col}`}
                      style={{
                        position: 'absolute',
                        width: CELL,
                        height: CELL,
                        left: day.col * (CELL + CELL_GAP),
                        top: day.row * (CELL + CELL_GAP),
                        borderRadius: 1.5,
                        backgroundColor: GRAPH_GREENS[day.level],
                      }}
                    />
                  ))}
                  {month.cols > 2 ? (
                    <Text style={[styles.monthLabel, { top: 7 * (CELL + CELL_GAP) }]}>{month.label}</Text>
                  ) : null}
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
        <View style={styles.listingRow}>
          <View style={{ flex: 1 }}>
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

export function AsciiMeetup() {
  const wrapRef = useRef<View>(null);
  const reducedRef = useRef(false);
  const [inView, setInView] = useState(false);
  const [runId, setRunId] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [phase, setPhase] = useState<'waiting' | 'ready' | 'verified'>('waiting');
  const [value, setValue] = useState('');
  const [error, setError] = useState(false);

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
    if (!inView) return;
    let stopped = false;
    let timer: ReturnType<typeof setInterval> | undefined;

    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (stopped) return;
      reducedRef.current = enabled;
      if (enabled) {
        setElapsed(Number.POSITIVE_INFINITY);
        setPhase((current) => (current === 'waiting' ? 'ready' : current));
        return;
      }
      const start = Date.now();
      timer = setInterval(() => {
        const t = Date.now() - start;
        setElapsed(t);
        if (t >= readyAt) {
          setPhase((current) => (current === 'waiting' ? 'ready' : current));
          clearInterval(timer);
        }
      }, 80);
    });

    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
    };
  }, [runId, inView]);

  const verified = phase === 'verified';
  const lines = meetupLines(elapsed, value, error, verified);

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
    if (reducedRef.current) {
      setElapsed(Number.POSITIVE_INFINITY);
      setPhase('ready');
      return;
    }
    setElapsed(0);
    setPhase('waiting');
    setRunId((n) => n + 1);
  };

  const caption =
    phase === 'waiting'
      ? 'Waiting for the buyer'
      : verified
        ? 'Verified. Payment released to the seller.'
        : "You're the seller. Type the buyer's code.";

  return (
    <View ref={wrapRef} collapsable={false} style={styles.meetup}>
      <View style={styles.meetupHead}>
        <Text style={styles.meetupCaption}>Meetup, example</Text>
        {verified ? (
          <Pressable onPress={replay} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.replay}>Replay</Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} style={styles.stageScroll}>
        <View accessibilityLabel={caption}>
          {lines.map((line, index) => (
            <Text key={index} style={styles.glyph}>
              {line}
            </Text>
          ))}
        </View>
      </ScrollView>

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
    backgroundColor: '#1a1a1a',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.md,
  },
  graphSolved: {
    fontFamily: fontFamily.body,
    fontSize: 12,
    color: palette.body,
  },
  graphCount: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 17,
    color: palette.foreground,
  },
  graphMeta: {
    fontFamily: fontFamily.body,
    fontSize: 11,
    color: palette.body,
    marginTop: 6,
    marginBottom: spacing.sm,
  },
  graphMetaStrong: {
    fontFamily: fontFamily.bodyMedium,
    color: palette.foreground,
  },
  months: { flexDirection: 'row', gap: 3 },
  monthLabel: {
    position: 'absolute',
    left: 0,
    fontFamily: fontFamily.body,
    fontSize: 9,
    color: palette.body,
  },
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
  verifiedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  verifiedLabel: {
    fontFamily: fontFamily.body,
    fontSize: 12,
    color: palette.body,
  },
  price: {
    fontFamily: fontFamily.monoMedium,
    fontSize: 15,
    color: palette.foreground,
  },
  sample: {
    fontFamily: fontFamily.body,
    fontSize: 12,
    color: palette.body,
    marginTop: 4,
  },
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
  chatHeadLabel: {
    fontFamily: fontFamily.body,
    fontSize: 12,
    color: palette.body,
  },
  chatGrab: {
    width: 40,
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: palette.muted,
  },
  mine: {
    alignSelf: 'flex-end',
    maxWidth: '85%',
    borderRadius: radius.md,
    backgroundColor: palette.primary,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  mineText: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    lineHeight: 18,
    color: palette.primaryForeground,
  },
  theirs: {
    alignSelf: 'flex-start',
    maxWidth: '85%',
    borderRadius: radius.md,
    backgroundColor: palette.secondary,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  theirsText: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    lineHeight: 18,
    color: palette.foreground,
  },
  later: {
    textAlign: 'center',
    fontFamily: fontFamily.body,
    fontSize: 11,
    color: palette.body,
    paddingVertical: 2,
  },
  meetup: {
    marginTop: spacing.xl,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.card,
  },
  meetupHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  meetupCaption: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    color: palette.body,
  },
  replay: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    color: palette.foreground,
  },
  stageScroll: { marginTop: spacing.base },
  glyph: {
    fontFamily: fontFamily.mono,
    fontSize: 11,
    lineHeight: 13,
    color: palette.foreground,
  },
  prompt: {
    marginTop: spacing.md,
    fontFamily: fontFamily.body,
    fontSize: 13,
    color: palette.body,
  },
  digits: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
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
  digitError: { borderColor: '#5a2a2a' },
  digitLabel: {
    fontFamily: fontFamily.monoMedium,
    fontSize: 22,
    color: palette.foreground,
  },
  codeInput: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0,
  },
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
  payMuted: {
    fontFamily: fontFamily.body,
    fontSize: 14,
    color: palette.body,
  },
  payStatus: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  payStrong: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 14,
    color: palette.foreground,
  },
});
