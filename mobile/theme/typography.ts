/**
 * Type system: Inter for everything, JetBrains Mono for the meetup code.
 * Headings are Medium with tight tracking, the same setting as the landing page.
 */

import { TextStyle } from 'react-native';

export const fontFamily = {
  display: 'Inter_400Regular',
  displayMedium: 'Inter_500Medium',
  bodyMedium: 'Inter_500Medium',
  body: 'Inter_400Regular',
  bodySemi: 'Inter_600SemiBold',
  mono: 'JetBrainsMono_400Regular',
  monoMedium: 'JetBrainsMono_500Medium',
} as const;

export const type = {
  displayMega: {
    fontFamily: fontFamily.display,
    fontSize: 56,
    lineHeight: 60,
    letterSpacing: -1.7,
  },
  displayLg: {
    fontFamily: fontFamily.displayMedium,
    fontSize: 34,
    lineHeight: 37,
    letterSpacing: -1.3,
  },
  displayMd: {
    fontFamily: fontFamily.displayMedium,
    fontSize: 26,
    lineHeight: 30,
    letterSpacing: -0.9,
  },
  displaySm: {
    fontFamily: fontFamily.displayMedium,
    fontSize: 22,
    lineHeight: 26,
    letterSpacing: -0.7,
  },
  titleMd: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.3,
  },
  titleSm: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 16,
    lineHeight: 21,
    letterSpacing: -0.2,
  },
  bodyLg: {
    fontFamily: fontFamily.body,
    fontSize: 17,
    lineHeight: 25,
    letterSpacing: -0.2,
  },
  body: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    lineHeight: 22,
  },
  bodyStrong: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 15,
    lineHeight: 21,
    letterSpacing: -0.1,
  },
  bodySm: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    lineHeight: 18,
  },
  caption: {
    fontFamily: fontFamily.body,
    fontSize: 12,
    lineHeight: 16,
  },
  /** Quiet heading for a group of rows or a form field. */
  label: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 14,
    lineHeight: 19,
    letterSpacing: -0.1,
  },
  button: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.1,
  },
  buttonLg: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 16,
    lineHeight: 20,
  },
  mono: {
    fontFamily: fontFamily.mono,
    fontSize: 13,
    lineHeight: 18,
  },
  monoSm: {
    fontFamily: fontFamily.mono,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.4,
  },
  price: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums' as const],
  },
} as const satisfies Record<string, TextStyle>;

export type TypeToken = keyof typeof type;
