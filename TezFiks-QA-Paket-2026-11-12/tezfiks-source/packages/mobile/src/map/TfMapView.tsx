import React, { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Camera, GeoJSONSource, Layer, Map, Marker, NativeUserLocation, type CameraRef } from '@maplibre/maplibre-react-native';
import { Ionicons } from '@expo/vector-icons';
import { getExtra } from '../config';
import { useT } from '../i18n';
import { colors } from '../theme/tokens';
import { AppText } from '../ui/Text';
import {
  BAKU_REGION,
  MAP_BACKGROUND,
  boundsForRegion,
  hexagonCoordinates,
  mapboxRasterStyle,
  regionFromView,
  type GeoBounds,
  type LatLng,
  type MapRegion,
} from './geo';
import { MAP_COLORS, VECTOR_ATTRIBUTION, VECTOR_LOAD_GRACE_MS, vectorMapStyle, vectorTilesDown, vectorTilesReachable } from './vectorStyle';

const MAPBOX_ATTRIBUTION = '© Mapbox © OpenStreetMap';

/** Camera control of a TfMapView (the subset of react-native-maps' MapView the screens use). */
export interface TfMapRef {
  /** Moves the camera so the region fits the map. */
  animateToRegion(region: MapRegion, durationMs?: number): void;
  /** Glides the camera so the point is in the centre, keeping the zoom the user chose. */
  panTo(point: LatLng, durationMs?: number): void;
}

export interface TfMapViewProps {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Camera when the map opens (default: Baku). */
  initialRegion?: MapRegion;
  /** Controlled camera: the map moves whenever this region changes. */
  region?: MapRegion;
  /** The map settled after a pan, a zoom or a camera move. */
  onRegionChangeComplete?: (region: MapRegion) => void;
  /** The map started to move (`byUser`: a finger, not a camera animation); the centre pin lifts until it settles. */
  onRegionChangeStart?: (byUser: boolean) => void;
  /** A single tap on the map (not a drag or a double-tap zoom), at the tapped point. */
  onPress?: (point: LatLng) => void;
  /** Height of UI covering the map's bottom edge (a sheet's rounded top): the attribution stays above it. */
  bottomInset?: number;
  /**
   * Space covered by floating UI (top bar, sheet): fitted regions and camera moves keep their content inside the rest
   * of the map, so a marker never ends up under a button.
   */
  padding?: MapPadding;
  scrollEnabled?: boolean;
  zoomEnabled?: boolean;
  rotateEnabled?: boolean;
  pitchEnabled?: boolean;
  /** Dot at the device position (shown only once the location permission is granted). */
  showsUserLocation?: boolean;
}

/** Viewport padding in dp (MapLibre's ViewPadding). */
export interface MapPadding {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}

/** Same padding object while its values stay, so a new object per render does not re-apply the camera. */
function useStablePadding(padding: MapPadding | undefined): MapPadding | undefined {
  const key = padding ? `${padding.top ?? 0},${padding.right ?? 0},${padding.bottom ?? 0},${padding.left ?? 0}` : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (padding ? { ...padding } : undefined), [key]);
}

/** Same bounds array while the region keeps its values, so a new region object per render does not move the camera. */
function useRegionBounds(region: MapRegion | undefined): GeoBounds | undefined {
  const key = region ? `${region.latitude},${region.longitude},${region.latitudeDelta},${region.longitudeDelta}` : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (region ? boundsForRegion(region) : undefined), [key]);
}

/**
 * Base map on MapLibre. It draws the vector map of vectorStyle.ts (OpenStreetMap data, street names in the app
 * language), which needs no key. A build with a Mapbox token (EXPO_PUBLIC_MAPBOX_TOKEN) keeps the Mapbox raster tiles
 * as a fallback: when the first view is not drawn in time and the vector tile server does not answer, the map
 * switches to them.
 */
export const TfMapView = forwardRef<TfMapRef, TfMapViewProps>(function TfMapView(
  {
    children,
    style,
    initialRegion = BAKU_REGION,
    region,
    onRegionChangeComplete,
    onRegionChangeStart,
    onPress,
    bottomInset = 0,
    padding: paddingProp,
    scrollEnabled = true,
    zoomEnabled = true,
    rotateEnabled = false,
    pitchEnabled = false,
    showsUserLocation = false,
  },
  ref,
) {
  const { t, locale } = useT();
  const { mapboxToken, mapboxStyle, mapTilesUrl, mapGlyphsUrl } = getExtra();
  // Only a build with a Mapbox token has a fallback to switch to.
  const [onFallback, setOnFallback] = useState(() => !!mapboxToken && vectorTilesDown());
  const mapStyle = useMemo(
    () =>
      onFallback && mapboxToken
        ? mapboxRasterStyle(mapboxToken, mapboxStyle)
        : vectorMapStyle({ language: locale, tilesUrl: mapTilesUrl, glyphsUrl: mapGlyphsUrl }),
    [onFallback, mapboxToken, mapboxStyle, locale, mapTilesUrl, mapGlyphsUrl],
  );
  // Watchdog of the first view: it starts when the style is in and stops when the map has drawn all it shows. If it
  // runs out, the tile server is asked directly, so a slow network (the server answers) keeps the vector map.
  const watchdog = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  const stopWatchdog = useCallback(() => {
    if (watchdog.current) clearTimeout(watchdog.current);
    watchdog.current = null;
  }, []);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stopWatchdog();
    };
  }, [stopWatchdog]);
  const startWatchdog = useCallback(() => {
    if (onFallback || !mapboxToken || watchdog.current) return;
    watchdog.current = setTimeout(() => {
      watchdog.current = null;
      void vectorTilesReachable(mapTilesUrl).then((reachable) => {
        if (!reachable && alive.current) setOnFallback(true);
      });
    }, VECTOR_LOAD_GRACE_MS);
  }, [onFallback, mapboxToken, mapTilesUrl]);
  const camera = useRef<CameraRef>(null);
  const [initialBounds] = useState(() => boundsForRegion(initialRegion));
  const bounds = useRegionBounds(region);
  const padding = useStablePadding(paddingProp);
  const paddingRef = useRef(padding);
  paddingRef.current = padding;

  useImperativeHandle(
    ref,
    () => ({
      animateToRegion: (r, durationMs = 500) =>
        camera.current?.fitBounds(boundsForRegion(r), paddingRef.current ? { duration: durationMs, padding: paddingRef.current } : { duration: durationMs }),
      panTo: (p, durationMs = 400) =>
        camera.current?.easeTo({ center: toPosition(p), duration: durationMs, ...(paddingRef.current ? { padding: paddingRef.current } : {}) }),
    }),
    [],
  );

  return (
    <View style={[styles.wrap, onFallback ? null : styles.vector, style]}>
      <Map
        testID="tf-map"
        // A screen reader says "Xəritə" in the app's language instead of the native view's own English description
        // ("Showing a Map created with MapLibre..."); the pins inside keep their own labels (QA TZ-012).
        accessibilityLabel={t('common:states.map')}
        style={StyleSheet.absoluteFill}
        mapStyle={mapStyle}
        dragPan={scrollEnabled}
        touchZoom={zoomEnabled}
        doubleTapZoom={zoomEnabled}
        doubleTapHoldZoom={zoomEnabled}
        touchRotate={rotateEnabled}
        touchPitch={pitchEnabled}
        attribution={false}
        logo={false}
        compass={false}
        onPress={
          onPress
            ? (e) => {
                const [longitude, latitude] = e.nativeEvent.lngLat;
                onPress({ latitude, longitude });
              }
            : undefined
        }
        onDidFinishLoadingStyle={startWatchdog}
        onDidFinishLoadingMap={stopWatchdog}
        onRegionWillChange={onRegionChangeStart ? (e) => onRegionChangeStart(!!e.nativeEvent.userInteraction) : undefined}
        onRegionDidChange={
          onRegionChangeComplete ? (e) => onRegionChangeComplete(regionFromView(e.nativeEvent.center, e.nativeEvent.bounds)) : undefined
        }
      >
        <Camera
          ref={camera}
          initialViewState={padding ? { bounds: initialBounds, padding } : { bounds: initialBounds }}
          {...(bounds ? { bounds, duration: 400, ...(padding ? { padding } : {}) } : {})}
        />
        {showsUserLocation ? <NativeUserLocation /> : null}
        {children}
      </Map>
      <View style={[styles.attribution, { bottom: 4 + bottomInset }]} pointerEvents="none">
        <AppText variant="caption" color="textMuted" testID="tf-map-attribution">
          {onFallback ? MAPBOX_ATTRIBUTION : VECTOR_ATTRIBUTION}
        </AppText>
      </View>
    </View>
  );
});

/** Unique source/layer id per mounted shape. */
function useShapeId(kind: string): string {
  return `tf-${kind}-${useId()}`;
}

const toPosition = (p: LatLng): [number, number] => [p.longitude, p.latitude];

export interface PolygonProps {
  coordinates: LatLng[];
  fillColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
  testID?: string;
}

/** Filled polygon with an outline (react-native-maps' Polygon props). */
export function Polygon({ coordinates, fillColor = 'rgba(17, 17, 17, 0.18)', strokeColor = colors.primary, strokeWidth = 1, testID = 'Polygon' }: PolygonProps) {
  const id = useShapeId('polygon');
  const data = useMemo(() => {
    const ring = coordinates.map(toPosition);
    if (ring.length > 0) ring.push(ring[0]);
    return { type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [ring] } };
  }, [coordinates]);
  return (
    <GeoJSONSource id={id} data={data} testID={testID}>
      <Layer id={`${id}-fill`} type="fill" paint={{ 'fill-color': fillColor }} />
      <Layer id={`${id}-line`} type="line" paint={{ 'line-color': strokeColor, 'line-width': strokeWidth }} />
    </GeoJSONSource>
  );
}

export interface PolylineProps {
  coordinates: LatLng[];
  strokeColor?: string;
  strokeWidth?: number;
  /** Wider line drawn under the stroke (a white edge that keeps a route readable over any map colour). */
  casingColor?: string;
  casingWidth?: number;
  testID?: string;
}

/** Line through the points (react-native-maps' Polyline props). */
export function Polyline({ coordinates, strokeColor = colors.primary, strokeWidth = 5, casingColor, casingWidth, testID = 'Polyline' }: PolylineProps) {
  const id = useShapeId('line');
  const data = useMemo(
    () => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: coordinates.map(toPosition) } }),
    [coordinates],
  );
  return (
    <GeoJSONSource id={id} data={data} testID={testID}>
      {casingColor ? (
        <Layer
          id={`${id}-casing`}
          type="line"
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': casingColor, 'line-width': casingWidth ?? strokeWidth + 4 }}
        />
      ) : null}
      <Layer
        id={`${id}-line`}
        type="line"
        layout={{ 'line-cap': 'round', 'line-join': 'round' }}
        paint={{ 'line-color': strokeColor, 'line-width': strokeWidth }}
      />
    </GeoJSONSource>
  );
}

export interface H3HexagonsProps {
  cells: string[];
  fillColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
}

/** H3 cells as polygons (searching animation rings, dispatch coverage). */
export function H3Hexagons({ cells, fillColor = 'rgba(17, 17, 17, 0.18)', strokeColor = colors.primary, strokeWidth = 1 }: H3HexagonsProps) {
  return (
    <>
      {cells.map((cell) => (
        <Polygon key={cell} coordinates={hexagonCoordinates(cell)} fillColor={fillColor} strokeColor={strokeColor} strokeWidth={strokeWidth} />
      ))}
    </>
  );
}

export interface RouteLineProps {
  coordinates: LatLng[];
  color?: string;
  width?: number;
}

/** Route still ahead: a thick black line on a white casing, so it stands out on light and dark map areas alike. */
export function RouteLine({ coordinates, color = colors.primary, width = 5 }: RouteLineProps) {
  if (coordinates.length < 2) return null;
  return <Polyline coordinates={coordinates} strokeColor={color} strokeWidth={width} casingColor={colors.surface} casingWidth={width + 4} />;
}

export interface PinProps {
  coordinate: LatLng;
  /**
   * "handyman" = the moving handyman: a black disc with an arrow turned to his heading (board 02 B5);
   * "target" = the job address: a black dot with a white centre; "self" = the pro's own position: a dot in a soft halo.
   */
  kind?: 'handyman' | 'target' | 'self';
  title?: string;
  /** Heading in degrees clockwise from north (the arrow of a "handyman" pin). */
  rotation?: number;
  /** Short black pill next to a "handyman" pin, e.g. the ETA "~12 dəq" (board B5). */
  label?: string;
}

export function MapPin({ coordinate, kind = 'target', title, rotation, label }: PinProps) {
  const vehicle = (
    <View style={[styles.vehicle, rotation ? { transform: [{ rotate: `${rotation}deg` }] } : null]} testID="map-pin-handyman">
      {/* The glyph points north-east; turned back by 45° it points north at heading 0. */}
      <Ionicons name="navigate" size={18} color={colors.textInverse} style={styles.vehicleArrow} />
    </View>
  );
  return (
    <Marker lngLat={toPosition(coordinate)} anchor="center" testID="Marker" accessibilityLabel={title}>
      {kind === 'handyman' && label ? (
        // An invisible copy of the pill on the left keeps the disc at the marker's centre (the anchor) while the real
        // pill sits to its right; marker views clip, so the pill cannot hang outside the marker instead.
        <View style={styles.labelled}>
          <View style={[styles.pinLabel, styles.ghost]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <AppText variant="small" color="textInverse" style={styles.pinLabelText}>
              {label}
            </AppText>
          </View>
          {vehicle}
          <View style={styles.pinLabel} testID="map-pin-label">
            <AppText variant="small" color="textInverse" style={styles.pinLabelText}>
              {label}
            </AppText>
          </View>
        </View>
      ) : kind === 'handyman' ? (
        vehicle
      ) : kind === 'self' ? (
        <View style={styles.selfHalo} testID="map-pin-self">
          <View style={styles.selfDot} />
        </View>
      ) : (
        <View style={styles.target} testID="map-pin-target">
          <View style={styles.targetDot} />
        </View>
      )}
    </Marker>
  );
}

/** Marker shadow (iOS); Android markers stay flat because elevation is clipped by the marker view. */
const markerShadow = { shadowColor: '#000000', shadowOpacity: 0.25, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } } as const;

const styles = StyleSheet.create({
  wrap: { flex: 1, overflow: 'hidden', backgroundColor: MAP_BACKGROUND },
  /** The vector map's own land colour, so a loading map does not flash a different grey. */
  vector: { backgroundColor: MAP_COLORS.land },
  attribution: { position: 'absolute', left: 6, bottom: 4, backgroundColor: 'rgba(255,255,255,0.75)', paddingHorizontal: 4, borderRadius: 4 },
  vehicle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 3,
    borderColor: colors.surface,
    backgroundColor: colors.dark,
    alignItems: 'center',
    justifyContent: 'center',
    ...markerShadow,
  },
  vehicleArrow: { transform: [{ rotate: '-45deg' }] },
  labelled: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pinLabel: { backgroundColor: colors.dark, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, ...markerShadow },
  pinLabelText: { fontFamily: 'Inter_600SemiBold' },
  ghost: { opacity: 0 },
  target: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 3,
    borderColor: colors.surface,
    backgroundColor: colors.dark,
    alignItems: 'center',
    justifyContent: 'center',
    ...markerShadow,
  },
  targetDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: colors.surface },
  selfHalo: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(17, 17, 17, 0.14)', alignItems: 'center', justifyContent: 'center' },
  selfDot: { width: 18, height: 18, borderRadius: 9, borderWidth: 3, borderColor: colors.surface, backgroundColor: colors.dark, ...markerShadow },
});
