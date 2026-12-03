import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { MapPin, Polygon, TfMapView, colors, type TfMapRef } from '@tezfiks/mobile';
import { brandFill, cellPolygon, groupByRing, pulsePhase, regionCenteredOn, regionForCells, ringOpacity, type MapRegionLike } from '../lib/hexagons';

export interface SearchHexMapProps {
  cells: string[];
  center: { lat: number; lng: number };
  centerCell: string | null;
  /** Re-render period of the pulse (ms). */
  tickMs?: number;
  /** Height of the sheet covering the map's bottom edge (the attribution stays above it). */
  bottomInset?: number;
}

/**
 * Board 02 B4 map: the H3 cells covered by the dispatch so far, the newest ring pulsing, older rings as a fading trail,
 * the request pin in the middle. The camera stays centred on the pin (the screen draws its radar pulse there) and
 * zooms out as the rings grow.
 */
export function SearchHexMap({ cells, center, centerCell, tickMs = 250, bottomInset = 0 }: SearchHexMapProps) {
  const mapRef = useRef<TfMapRef>(null);
  const [phase, setPhase] = useState(0);
  const rings = useMemo(() => groupByRing(cells, centerCell), [cells, centerCell]);
  const newest = rings.length ? rings[rings.length - 1].ring : 0;
  const polygons = useMemo(() => rings.map((r) => ({ ring: r.ring, cells: r.cells.map((c) => ({ cell: c, coords: cellPolygon(c) })) })), [rings]);
  const pin = useMemo(() => ({ latitude: center.lat, longitude: center.lng }), [center.lat, center.lng]);

  useEffect(() => {
    const id = setInterval(() => setPhase(pulsePhase(Date.now())), tickMs);
    return () => clearInterval(id);
  }, [tickMs]);

  const fit = (list: string[]): MapRegionLike | null => {
    const region = regionForCells(list);
    return region ? regionCenteredOn(pin, region) : null;
  };

  useEffect(() => {
    const region = fit(cells);
    if (region) mapRef.current?.animateToRegion?.(region, 600);
    // Re-fit when the covered cells (or the pin) change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cells, pin]);

  const initial = fit(cells) ?? { latitude: center.lat, longitude: center.lng, latitudeDelta: 0.05, longitudeDelta: 0.05 };

  return (
    <TfMapView
      ref={mapRef}
      initialRegion={initial}
      style={styles.map}
      scrollEnabled={false}
      zoomEnabled={false}
      rotateEnabled={false}
      pitchEnabled={false}
      bottomInset={bottomInset}
    >
      {polygons.map((r) =>
        r.cells.map(({ cell, coords }) => (
          <Polygon
            key={cell}
            coordinates={coords}
            fillColor={brandFill(ringOpacity(r.ring, newest, phase))}
            strokeColor={colors.primary}
            strokeWidth={r.ring === newest ? 2 : 1}
            testID={`hex-${cell}`}
          />
        )),
      )}
      <MapPin coordinate={pin} kind="target" />
    </TfMapView>
  );
}

const styles = StyleSheet.create({
  map: { flex: 1 },
});
