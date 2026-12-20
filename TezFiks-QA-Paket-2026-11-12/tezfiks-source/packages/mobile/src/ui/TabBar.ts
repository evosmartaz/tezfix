import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '../theme/tokens';

/** Height of the bar above the bottom inset (the platform default, so normal font sizes look unchanged). */
export const TAB_BAR_MIN_HEIGHT = 56;

/**
 * Screen options shared by the customer and pro tab bars (components board TabBar: white bar, black active tab,
 * grey inactive tabs). The bar has no fixed height: it is at least TAB_BAR_MIN_HEIGHT plus the bottom inset and grows
 * with its labels, so a large system font no longer cuts the menu (UX-C08, UX-P08, BUG-006).
 */
export function useTabBarScreenOptions() {
  const insets = useSafeAreaInsets();
  return {
    headerShown: false,
    tabBarActiveTintColor: colors.primary,
    tabBarInactiveTintColor: colors.textMuted,
    // An explicit line height (scaled with the font like the size) leaves room for descenders: at 1.5x the cedilla of
    // the "ş" in "Sifarişlər" was cut off (TZ-029).
    tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: 11, lineHeight: 16 },
    tabBarItemStyle: { paddingVertical: 4 },
    tabBarStyle: {
      backgroundColor: colors.surface,
      borderTopColor: colors.border,
      height: 'auto' as const,
      minHeight: TAB_BAR_MIN_HEIGHT + insets.bottom,
    },
  };
}
