import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '../theme/tokens';

/** Height of the bar above the bottom inset (the platform default, so normal font sizes look unchanged). */
export const TAB_BAR_MIN_HEIGHT = 56;

/** Label under the icon: 11 dp text on a 15 dp line, so the tails of "ş", "ç" and "y" have room. */
export const TAB_BAR_LABEL_SIZE = 11;
export const TAB_BAR_LABEL_LINE = 15;

/**
 * Height the bar needs for a system font scale. The row of tabs fills the bar (it does not push it taller), so the
 * bar itself has to leave room for the taller label line: at 1.5x the label is 7.5 dp higher and the bar with it.
 * Scales below 1 keep the default height.
 */
export function tabBarMinHeight(fontScale: number, bottomInset: number): number {
  const scale = Number.isFinite(fontScale) && fontScale > 1 ? fontScale : 1;
  return TAB_BAR_MIN_HEIGHT + Math.ceil(TAB_BAR_LABEL_LINE * (scale - 1)) + bottomInset;
}

/**
 * Screen options shared by the customer and pro tab bars (components board TabBar: white bar, black active tab,
 * grey inactive tabs). The bar has no fixed height: it is at least TAB_BAR_MIN_HEIGHT plus the bottom inset and grows
 * with the system font, so a large font no longer cuts the menu or the bottom of its labels (UX-C08, UX-P08, BUG-006,
 * QA TZ-029).
 */
export function useTabBarScreenOptions() {
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  return {
    headerShown: false,
    tabBarActiveTintColor: colors.primary,
    tabBarInactiveTintColor: colors.textMuted,
    tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: TAB_BAR_LABEL_SIZE, lineHeight: TAB_BAR_LABEL_LINE },
    tabBarItemStyle: { paddingVertical: 4 },
    tabBarStyle: {
      backgroundColor: colors.surface,
      borderTopColor: colors.border,
      height: 'auto' as const,
      minHeight: tabBarMinHeight(fontScale, insets.bottom),
    },
  };
}
