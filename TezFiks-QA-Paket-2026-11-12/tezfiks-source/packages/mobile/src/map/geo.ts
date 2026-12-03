import { cellToBoundary, cellToLatLng } from 'h3-js';

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface MapRegion extends LatLng {
  latitudeDelta: number;
  longitudeDelta: number;
}

/** Baku city centre (default camera). */
export const BAKU_REGION: MapRegion = { latitude: 40.4093, longitude: 49.8671, latitudeDelta: 0.12, longitudeDelta: 0.12 };

/** West, south, east, north (degrees), the order MapLibre uses for bounds. */
export type GeoBounds = [west: number, south: number, east: number, north: number];

/**
 * Mapbox Static Tiles API template for the MapLibre raster source: 512 px tiles (the panel uses the same), so one
 * billed request covers what four 256 px tiles would, fetched at @2x to stay sharp on phone screens.
 */
export function mapboxTileUrl(token: string, style: string): string {
  return `https://api.mapbox.com/styles/v1/${style}/tiles/512/{z}/{x}/{y}@2x?access_token=${encodeURIComponent(token)}`;
}

/** Background of the map while tiles load (and around them), so a slow network never shows a black map. */
export const MAP_BACKGROUND = '#EAEAEA';

/**
 * MapLibre style: a background layer under the Mapbox raster tiles. Inline, so the app needs no style URL and makes
 * no requests besides the tiles themselves.
 */
export function mapboxRasterStyle(token: string, style: string) {
  return {
    version: 8 as const,
    sources: {
      mapbox: { type: 'raster' as const, tiles: [mapboxTileUrl(token, style)], tileSize: 512, maxzoom: 22 },
    },
    layers: [
      { id: 'background', type: 'background' as const, paint: { 'background-color': MAP_BACKGROUND } },
      { id: 'mapbox', type: 'raster' as const, source: 'mapbox' },
    ],
  };
}

/** Bounds of a react-native-maps style region (centre plus span). */
export function boundsForRegion(r: MapRegion): GeoBounds {
  const halfLat = r.latitudeDelta / 2;
  const halfLng = r.longitudeDelta / 2;
  return [r.longitude - halfLng, r.latitude - halfLat, r.longitude + halfLng, r.latitude + halfLat];
}

/** Region (centre plus span) of what the map shows: MapLibre reports the centre as [lng, lat] and the visible bounds. */
export function regionFromView(center: [number, number], bounds: GeoBounds): MapRegion {
  const [west, south, east, north] = bounds;
  return { latitude: center[1], longitude: center[0], latitudeDelta: Math.abs(north - south), longitudeDelta: Math.abs(east - west) };
}

/** Polygon vertices of an H3 cell for the map (h3-js returns [lat, lng] pairs). */
export function hexagonCoordinates(cell: string): LatLng[] {
  return cellToBoundary(cell).map(([lat, lng]) => ({ latitude: lat, longitude: lng }));
}

export function cellCenter(cell: string): LatLng {
  const [latitude, longitude] = cellToLatLng(cell);
  return { latitude, longitude };
}

/** Region that fits all points with padding (factor 1.4); falls back to Baku. */
export function regionForPoints(points: LatLng[], minDelta = 0.01): MapRegion {
  if (points.length === 0) return BAKU_REGION;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const p of points) {
    minLat = Math.min(minLat, p.latitude);
    maxLat = Math.max(maxLat, p.latitude);
    minLng = Math.min(minLng, p.longitude);
    maxLng = Math.max(maxLng, p.longitude);
  }
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: Math.max(minDelta, (maxLat - minLat) * 1.4),
    longitudeDelta: Math.max(minDelta, (maxLng - minLng) * 1.4),
  };
}
