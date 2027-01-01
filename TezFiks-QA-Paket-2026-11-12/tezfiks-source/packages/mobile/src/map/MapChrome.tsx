import React, { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  LayoutAnimation,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useT } from '../i18n';
import { colors, radii, shadows, spacing } from '../theme/tokens';

/**
 * Map screens in the ride-hailing style: the map fills the screen, round white buttons float over it and a white
 * sheet with a grab handle covers its bottom. The sheet's rounded top reaches this far over the map, so buttons and
 * the map attribution anchored to the map's bottom edge add it to stay visible.
 */
export const MAP_SHEET_OVERLAP = radii.xl;

/** Shadow of controls floating over map tiles: stronger than a card so they read over a busy map. */
const floating = {
  shadowColor: '#000000',
  shadowOpacity: 0.18,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 2 },
  elevation: 4,
} as const;

type IconName = ComponentProps<typeof Ionicons>['name'];

export interface MapFabProps {
  icon: IconName;
  onPress: () => void;
  accessibilityLabel: string;
  /** Shows an hourglass instead of the icon while the action runs (locating) and ignores presses. */
  busy?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Round white 48 dp button over the map: back, my location, recenter (UX-C09). */
export function MapFab({ icon, onPress, accessibilityLabel, busy, disabled, style, testID }: MapFabProps) {
  const off = !!(disabled || busy);
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: off, busy: !!busy }}
      hitSlop={4}
      style={({ pressed }) => [styles.fab, pressed ? styles.fabPressed : null, style]}
      testID={testID}
    >
      <Ionicons name={busy ? 'hourglass-outline' : icon} size={22} color={colors.text} />
    </Pressable>
  );
}

export interface MapPillProps {
  children: ReactNode;
  /** "dark" = black pill with white text (identity, ETA), "light" = white pill. */
  tone?: 'dark' | 'light';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Small floating label over the map. */
export function MapPill({ children, tone = 'dark', style, testID }: MapPillProps) {
  return (
    <View style={[styles.pill, tone === 'dark' ? styles.pillDark : styles.pillLight, style]} testID={testID}>
      {children}
    </View>
  );
}

export interface MapTopBarProps {
  /** Usually a back MapFab. */
  left?: ReactNode;
  /** A status pill or a second MapFab. */
  right?: ReactNode;
  /** Full-width rows under the buttons (the free-cancel countdown). */
  children?: ReactNode;
  /** The map runs under the status bar (screen without the top safe edge): keep the buttons below it. */
  safeTop?: boolean;
}

/** Buttons floating over the top edge of a full-screen map; touches between them reach the map. */
export function MapTopBar({ left, right, children, safeTop = true }: MapTopBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <>
      {/* The map runs under the status bar: a light band keeps the clock and the system icons readable over place
          names (QA TZ-024). */}
      {safeTop && insets.top > 0 ? <View pointerEvents="none" style={[styles.statusScrim, { height: insets.top }]} testID="map-status-scrim" /> : null}
      <View pointerEvents="box-none" style={[styles.topBar, { top: (safeTop ? insets.top : 0) + spacing.sm }]}>
        <View pointerEvents="box-none" style={styles.topRow}>
          {left ?? <View />}
          {right ?? <View />}
        </View>
        {children}
      </View>
    </>
  );
}

const PIN_HEAD = 30;
const PIN_STICK = 14;
const PIN_HEIGHT = PIN_HEAD + PIN_STICK;
const PIN_LIFT = 12;

export interface CenterPinProps {
  /** The map is moving under the pin: it lifts off its ground shadow until the map settles. */
  lifted?: boolean;
  testID?: string;
}

/**
 * Fixed pin over the centre of a map that is dragged under it. The tip of the stick marks the map centre (the point that
 * is reported) above a small ground shadow; while the map moves the pin lifts, so it reads as "held" until it drops.
 */
export function CenterPin({ lifted = false, testID = 'map-center-pin' }: CenterPinProps) {
  const lift = useRef(new Animated.Value(lifted ? 1 : 0)).current;
  useEffect(() => {
    const anim = Animated.spring(lift, { toValue: lifted ? 1 : 0, useNativeDriver: true, speed: 22, bounciness: lifted ? 0 : 10 });
    anim.start();
    return () => anim.stop();
  }, [lifted, lift]);
  const translateY = lift.interpolate({ inputRange: [0, 1], outputRange: [0, -PIN_LIFT] });
  const shadowScale = lift.interpolate({ inputRange: [0, 1], outputRange: [1, 0.55] });
  return (
    <View pointerEvents="none" style={styles.centerLayer} testID={testID}>
      {/* Twice the pin's height with the pin in the top half: the stick's tip lands exactly on the map centre. */}
      <View style={styles.pinBox}>
        <Animated.View style={[styles.pinShadow, { transform: [{ scaleX: shadowScale }, { scaleY: shadowScale }] }]} />
        <Animated.View style={[styles.pinBody, { transform: [{ translateY }] }]}>
          <View style={styles.pinHead}>
            <View style={styles.pinDot} />
          </View>
          <View style={styles.pinStick} />
        </Animated.View>
      </View>
    </View>
  );
}

export interface RadarPulseProps {
  /** Diameter of a ring at its widest (dp). */
  size?: number;
  testID?: string;
}

/**
 * Two rings that keep spreading from the map centre while handymen are being searched (the request pin sits on the
 * centre). One looping value drives both; the second ring runs half a cycle behind the first.
 */
export function RadarPulse({ size = 240, testID = 'radar-pulse' }: RadarPulseProps) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: 2400, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [v]);
  const ring = { width: size, height: size, borderRadius: size / 2 };
  const first = {
    opacity: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
    transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.15, 1] }) }],
  };
  // Phase v + 0.5 (mod 1), written as a piecewise interpolation.
  const second = {
    opacity: v.interpolate({ inputRange: [0, 0.5, 0.5001, 1], outputRange: [0.5, 0, 1, 0.5] }),
    transform: [{ scale: v.interpolate({ inputRange: [0, 0.5, 0.5001, 1], outputRange: [0.575, 1, 0.15, 0.575] }) }],
  };
  return (
    <View pointerEvents="none" style={styles.centerLayer} testID={testID}>
      <Animated.View style={[styles.radarRing, ring, first]} />
      <Animated.View style={[styles.radarRing, ring, second]} />
    </View>
  );
}

/** Indeterminate progress line ("looking for a handyman"): a short bar sweeping across a grey track. */
export function IndeterminateBar({ testID = 'indeterminate-bar' }: { testID?: string }) {
  const v = useRef(new Animated.Value(0)).current;
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [v]);
  const bar = width * 0.35;
  const translateX = v.interpolate({ inputRange: [0, 1], outputRange: [-bar, width] });
  return (
    <View style={styles.track} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} testID={testID} accessible={false}>
      {width > 0 ? <Animated.View style={[styles.trackBar, { width: bar, transform: [{ translateX }] }]} /> : null}
    </View>
  );
}

export interface MapSheetProps {
  /** Always visible at the top of the sheet (title, ETA, the chosen address). */
  header?: ReactNode;
  /** Scrolls when taller than the sheet allows; folded away while the sheet is collapsed. */
  children?: ReactNode;
  /** Pinned under the body (primary actions and their errors). */
  footer?: ReactNode;
  /** Share of the window height the body may take before it scrolls (default 0.42). */
  maxBodyRatio?: number;
  testID?: string;
}

/** A drag shorter than this is a tap on the handle (it toggles the sheet). */
const DRAG_THRESHOLD = 24;

/**
 * White sheet over the bottom of a full-screen map: its rounded top overlaps the map, and the grab handle folds the body
 * away to show more map (drag down or tap) and brings it back (drag up or tap). The header and the footer stay visible.
 * It is a plain flex child under the map, so the screen's keyboard avoidance lifts it above the keyboard.
 */
export function MapSheet({ header, children, footer, maxBodyRatio = 0.42, testID = 'map-sheet' }: MapSheetProps) {
  const { t } = useT();
  const { height } = useWindowDimensions();
  const [collapsed, setCollapsed] = useState(false);
  const collapsedRef = useRef(collapsed);
  collapsedRef.current = collapsed;
  const setCollapsedAnimated = (next: boolean) => {
    if (next === collapsedRef.current) return;
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setCollapsed(next);
  };
  const toggleRef = useRef(setCollapsedAnimated);
  toggleRef.current = setCollapsedAnimated;
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 4,
        onPanResponderRelease: (_e, g) => {
          if (g.dy > DRAG_THRESHOLD) toggleRef.current(true);
          else if (g.dy < -DRAG_THRESHOLD) toggleRef.current(false);
          else toggleRef.current(!collapsedRef.current);
        },
      }),
    [],
  );
  const hasBody = React.Children.toArray(children).length > 0;
  return (
    <View style={styles.sheet} testID={testID}>
      {hasBody ? (
        <View
          {...pan.panHandlers}
          style={styles.grab}
          accessible
          accessibilityRole="button"
          accessibilityLabel={t(collapsed ? 'common:actions.expand' : 'common:actions.collapse')}
          accessibilityState={{ expanded: !collapsed }}
          onAccessibilityTap={() => setCollapsedAnimated(!collapsedRef.current)}
          testID={`${testID}-handle`}
        >
          <View style={styles.handle} />
        </View>
      ) : (
        <View style={styles.grabSpacer} />
      )}
      {header ? <View style={styles.header}>{header}</View> : null}
      {hasBody ? (
        <View style={collapsed ? styles.bodyCollapsed : null} testID={`${testID}-body`}>
          <ScrollView
            style={{ maxHeight: Math.round(height * maxBodyRatio) }}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
          >
            {children}
          </ScrollView>
        </View>
      ) : null}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fab: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    ...floating,
  },
  fabPressed: { backgroundColor: colors.surfaceMuted },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    ...floating,
  },
  pillDark: { backgroundColor: colors.dark },
  pillLight: { backgroundColor: colors.surface },
  statusScrim: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: 'rgba(255,255,255,0.85)' },
  topBar: { position: 'absolute', left: spacing.lg, right: spacing.lg, gap: spacing.sm },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  centerLayer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  pinBox: { width: PIN_HEAD, height: PIN_HEIGHT * 2, alignItems: 'center' },
  pinBody: { position: 'absolute', top: 0, alignItems: 'center' },
  pinHead: {
    width: PIN_HEAD,
    height: PIN_HEAD,
    borderRadius: PIN_HEAD / 2,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...floating,
  },
  pinDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.surface },
  pinStick: { width: 3, height: PIN_STICK, backgroundColor: colors.primary, borderBottomLeftRadius: 1.5, borderBottomRightRadius: 1.5 },
  pinShadow: { position: 'absolute', top: PIN_HEIGHT - 3, width: 12, height: 6, borderRadius: 6, backgroundColor: 'rgba(0, 0, 0, 0.28)' },
  radarRing: { position: 'absolute', backgroundColor: 'rgba(17, 17, 17, 0.12)', borderWidth: 1.5, borderColor: 'rgba(17, 17, 17, 0.35)' },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.surfaceMuted, overflow: 'hidden' },
  trackBar: { height: 4, borderRadius: 2, backgroundColor: colors.primary },
  sheet: {
    marginTop: -MAP_SHEET_OVERLAP,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    ...shadows.sheet,
  },
  grab: { alignItems: 'center', justifyContent: 'center', height: 28 },
  grabSpacer: { height: spacing.lg },
  handle: { width: 40, height: 5, borderRadius: 3, backgroundColor: colors.borderStrong },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  bodyCollapsed: { height: 0, overflow: 'hidden' },
  body: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md, gap: spacing.sm },
});
