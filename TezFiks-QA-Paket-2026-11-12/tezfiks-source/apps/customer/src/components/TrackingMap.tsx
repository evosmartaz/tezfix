import React, { useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import type { CustomerAssignment } from '@tezfiks/shared';
import { MapFab, MapPin, RouteLine, TfMapView, radii, regionForPoints, spacing, useT, type MapPadding, type TfMapRef } from '@tezfiks/mobile';
import { remainingRoute, routeCoordinates, type MapPoint } from '../lib/tracking';

export interface TrackingMapProps {
  assignment: CustomerAssignment;
  /** The request address (the pin the handyman drives to). */
  target: { lat: number; lng: number } | null;
  /** Height of a map card; without it the map fills its parent (full-screen tracking). */
  height?: number;
  /** Height of the sheet covering the map's bottom edge: the recenter button and the attribution stay above it. */
  bottomInset?: number;
  /** Space covered by floating UI (top bar, sheet): the route and both pins are fitted into the rest of the map. */
  padding?: MapPadding;
  /** Minutes until the handyman arrives; shown as the "~12 dəq" pill next to his marker (board B5). */
  etaMinutes?: number | null;
}

/**
 * Board 02 B5: the route still ahead of the handyman (black line on a white casing), his live position (an arrow turned to
 * his heading) and the address (black dot). Panning away is allowed; the recenter button brings both back into view.
 */
export function TrackingMap({ assignment, target, height, bottomInset = 0, padding, etaMinutes }: TrackingMapProps) {
  const { t } = useT();
  const mapRef = useRef<TfMapRef>(null);
  const route = useMemo(() => routeCoordinates(assignment.route), [assignment.route]);
  const live: MapPoint | null = assignment.location ? { latitude: assignment.location.lat, longitude: assignment.location.lng } : null;
  const ahead = useMemo(() => remainingRoute(route, live), [route, live?.latitude, live?.longitude]);
  const dest: MapPoint | null = target ? { latitude: target.lat, longitude: target.lng } : null;
  const region = useMemo(
    () => regionForPoints([...(dest ? [dest] : []), ...(live ? [live] : []), ...(route.length ? [route[0]] : [])]),
    // Re-fit only when the set of anchor points changes noticeably (not on every ping).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dest?.latitude, dest?.longitude, route.length, !!live],
  );
  return (
    <View style={height ? [styles.card, { height }] : styles.fill} testID="tracking-map">
      <TfMapView ref={mapRef} initialRegion={region} region={region} bottomInset={bottomInset} padding={padding}>
        {ahead.length >= 2 ? <RouteLine coordinates={ahead} /> : null}
        {dest ? <MapPin coordinate={dest} kind="target" /> : null}
        {live ? (
          <MapPin
            coordinate={live}
            kind="handyman"
            rotation={assignment.location?.heading ?? undefined}
            label={etaMinutes != null ? t('tracking.etaPin', { minutes: etaMinutes }) : undefined}
          />
        ) : null}
      </TfMapView>
      <MapFab
        icon="locate"
        onPress={() => mapRef.current?.animateToRegion(region, 500)}
        accessibilityLabel={t('common:actions.recenter')}
        style={[styles.recenter, { bottom: bottomInset + spacing.md }]}
        testID="tracking-recenter"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.lg, overflow: 'hidden' },
  fill: { flex: 1 },
  recenter: { position: 'absolute', right: spacing.lg },
});
