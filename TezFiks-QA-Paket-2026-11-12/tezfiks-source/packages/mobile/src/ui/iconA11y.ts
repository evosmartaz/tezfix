import { Ionicons, MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons';

/**
 * Props that take a decorative element out of what TalkBack / VoiceOver read.
 *
 * An icon is a Text holding one private-use character of an icon font. A screen reader reads that character as an
 * empty item, so a tab was announced as ", Əsas", a profile row as ", Şəxsi məlumatlar, " and the handyman card as
 * "EM, Elvin Məmmədov, , , , , , 4.5" (QA TZ-012). The meaning of an icon is carried by the text next to it or by the
 * accessibilityLabel of the button around it.
 */
export const HIDDEN_FROM_SCREEN_READERS = {
  accessible: false,
  importantForAccessibility: 'no',
  accessibilityElementsHidden: true,
} as const;

type WithDefaultProps = { defaultProps?: Record<string, unknown>; prototype?: { isReactComponent?: unknown } };

/**
 * Makes every icon of the given sets silent by default (class components only: their defaultProps still apply in
 * React 19). An icon that must be announced passes its own accessibility props, which win over the defaults.
 */
export function hideIconsFromScreenReaders(iconSets: readonly unknown[]): void {
  for (const set of iconSets) {
    const Icon = set as WithDefaultProps | null | undefined;
    if (!Icon || !Icon.prototype?.isReactComponent) continue;
    Icon.defaultProps = { ...Icon.defaultProps, ...HIDDEN_FROM_SCREEN_READERS };
  }
}

hideIconsFromScreenReaders([Ionicons, MaterialCommunityIcons, MaterialIcons]);
