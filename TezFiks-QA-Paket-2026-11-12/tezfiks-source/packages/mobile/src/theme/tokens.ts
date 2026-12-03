/**
 * Design tokens from the "TezFiks — App UI.02" brand board (00 · Cover & Brend, 2026-11-25): a monochrome theme
 * (black primary, black navigation, dark-grey accent, light-grey background) with red only for errors and warnings,
 * one light theme for every screen (UX-C19). The names are kept from v2 so screens did not have to change;
 * `mint` is the board's "Ağ (tünd fonda)" (white on dark cards) and `accent` its "Vurğu — Tünd boz".
 */
export const colors = {
  primary: '#111111',
  /** Pressed state of primary surfaces. */
  primaryDark: '#2B2B2B',
  primarySoft: '#F1F1F1',
  /** Halo around the current step / location pulse (#111111 at 18 % on white). */
  primaryHalo: '#D4D4D4',
  dark: '#000000',
  darkSoft: '#2B2B2B',
  accent: '#4A4A4A',
  accentSoft: '#F1F1F1',
  /** Text on accentSoft (fee and warning notices). */
  accentText: '#111111',
  /** White headings and icons on black cards ("TezFiks Zəmanəti", "Korporativ ödəniş"). */
  mint: '#FFFFFF',
  background: '#F5F5F5',
  surface: '#FFFFFF',
  /** Filled inputs, stat tiles and segmented tracks. */
  surfaceMuted: '#F1F1F1',
  danger: '#E10600',
  dangerSoft: '#FDE8E7',
  text: '#0A0A0A',
  textMuted: '#6B6B6B',
  textInverse: '#FFFFFF',
  textInverseMuted: '#B3B3B3',
  border: '#E2E2E2',
  borderStrong: '#C9C9C9',
  /** Segmented control track (board B1 "Ev ustaları | Avto ustaları"). */
  track: '#EBEBEB',
  /** Disabled button fill; its label uses textMuted (contrast 4.1:1, >= 3:1, UX-C15). */
  disabled: '#E2E2E2',
  overlay: 'rgba(0, 0, 0, 0.55)',
  star: '#111111',
  info: '#111111',
  infoSoft: '#F1F1F1',
} as const;

export type ColorName = keyof typeof colors;

/** Inter (Bold headings, SemiBold buttons, Regular text). Names match @expo-google-fonts/inter keys. */
export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export const spacing = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

export const radii = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 } as const;

/** Type scale of the brand board (size/line height). */
export const typography = {
  display: { fontFamily: fonts.bold, fontSize: 40, lineHeight: 48 },
  h1: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 32 },
  h2: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26 },
  h3: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22 },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20 },
  small: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16 },
  caption: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 14 },
  button: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  numeric: { fontFamily: fonts.bold, fontSize: 32, lineHeight: 38 },
} as const;

export type TypographyVariant = keyof typeof typography;

export const shadows = {
  card: {
    shadowColor: '#000000',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  sheet: {
    shadowColor: '#000000',
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
} as const;

export const theme = { colors, fonts, spacing, radii, typography, shadows } as const;
export type Theme = typeof theme;
