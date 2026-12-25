import type { ComponentProps } from 'react';
import type { Map } from '@maplibre/maplibre-react-native';

/**
 * Vector base map for MapLibre. The phone draws streets, buildings and labels itself from OpenMapTiles-schema vector
 * tiles (OpenStreetMap data), so street names stay sharp at every zoom, follow the app language, and house numbers
 * appear when zoomed in. (The Mapbox raster tiles in geo.ts carry their labels as pixels, in English.)
 */

/** A MapLibre style object (what `<Map mapStyle>` takes besides a URL). */
export type MapStyleSpec = Exclude<ComponentProps<typeof Map>['mapStyle'], string>;

/** Label language of the map: the app's languages. */
export type MapLabelLanguage = 'az' | 'ru' | 'en';

/** TileJSON of the public OpenFreeMap instance (no key); it names the current weekly tile set. */
export const VECTOR_TILES_URL = 'https://tiles.openfreemap.org/planet';
/** Label fonts of the same instance: Noto Sans Regular, Bold and Italic. */
export const VECTOR_GLYPHS_URL = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
/** Credit the tile set asks for (OpenMapTiles schema, OpenStreetMap data). */
export const VECTOR_ATTRIBUTION = '© OpenFreeMap © OpenMapTiles © OpenStreetMap';

/** How long the vector map may take to draw its first view before its tile server is asked directly. */
export const VECTOR_LOAD_GRACE_MS = 7000;
/** A tile server that did not answer is left alone this long; maps opened meanwhile start on the fallback. */
const VECTOR_RETRY_AFTER_MS = 5 * 60_000;
let vectorDownUntil = 0;

/** True while the vector tile server was recently found unreachable. */
export function vectorTilesDown(): boolean {
  return Date.now() < vectorDownUntil;
}

/** Forgets an earlier "unreachable" verdict (tests). */
export function resetVectorTilesHealth(): void {
  vectorDownUntil = 0;
}

/**
 * Asks the tile server for its TileJSON. False when it does not answer in time or answers with an error; it then
 * counts as down for a few minutes. A slow network still gets an answer, so slowness alone never drops the vector map.
 */
export async function vectorTilesReachable(tilesUrl: string, timeoutMs = 8000): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(tilesUrl, { signal: controller.signal });
    if (res.ok) return true;
  } catch {
    // No answer: handled below like an error status.
  } finally {
    clearTimeout(timer);
  }
  vectorDownUntil = Date.now() + VECTOR_RETRY_AFTER_MS;
  return false;
}

export const MAP_COLORS = {
  land: '#F1EFEA',
  green: '#D3EBC5',
  wood: '#C7E4B8',
  sand: '#F2EBD5',
  water: '#A9D4F3',
  building: '#E3DFD7',
  buildingEdge: '#CFCAC0',
  campus: '#F1ECDD',
  medical: '#F8E9E6',
  cemetery: '#DCE8D3',
  industrial: '#ECEAE5',
  pedestrian: '#FAF9F6',
  road: '#FFFFFF',
  roadEdge: '#CBC6BC',
  roadTunnel: '#F8F7F4',
  primary: '#FFF2C9',
  primaryEdge: '#E6D39A',
  primaryTunnel: '#FDF7E2',
  highway: '#FADD96',
  highwayEdge: '#DDB95A',
  highwayTunnel: '#FBEFC9',
  rail: '#C4C0B8',
  path: '#CFCAC0',
  border: '#9C9C9C',
  roadLabel: '#3B3B3B',
  placeLabel: '#1C1C1C',
  areaLabel: '#6E6E6E',
  poiLabel: '#5C6670',
  greenLabel: '#3F7A3A',
  medicalLabel: '#B4483F',
  waterLabel: '#4A7FAF',
  metro: '#D7282F',
  houseNumber: '#8B857A',
  halo: '#FFFFFF',
} as const;

const C = MAP_COLORS;

type Expr = unknown[];
type Layer = Record<string, unknown>;
type Stops = [zoom: number, value: number][];

const SOURCE = 'osm';
const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];
const FONT_ITALIC = ['Noto Sans Italic'];

/** Value that grows with the zoom (base 1 = linear; 1.5 follows the map scale, for line widths). */
const byZoom = (stops: Stops, base = 1): Expr => ['interpolate', ['exponential', base], ['zoom'], ...stops.flat()];

const oneOf = (property: string, values: string[]): Expr => ['match', ['get', property], values, true, false];
const LINES: Expr = ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false];
const AREAS: Expr = ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false];
const POINTS: Expr = ['match', ['geometry-type'], ['Point', 'MultiPoint'], true, false];
/** Everything but tunnels (a missing `brunnel` counts as "on the ground"). */
const NOT_TUNNEL: Expr = ['!=', ['get', 'brunnel'], 'tunnel'];

/**
 * Name of a feature in the map language. OpenStreetMap's `name` is the local one (Azerbaijani in Azerbaijan);
 * `name:latin` keeps places abroad readable when no translation exists.
 */
export function nameField(language: MapLabelLanguage): Expr {
  if (language === 'en') return ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name:latin'], ['get', 'name']];
  return ['coalesce', ['get', `name:${language}`], ['get', 'name:latin'], ['get', 'name']];
}

interface RoadGroup {
  id: string;
  classes: string[];
  /** Zoom from which the group is drawn, and from which its names appear. */
  minzoom: number;
  nameMinzoom: number;
  /** Road width in dp per zoom. */
  widths: Stops;
  nameSizes: Stops;
  fill: string;
  edge: string;
  tunnel: string;
}

/** Road groups from the smallest (drawn first) to the biggest (drawn on top). */
const ROADS: RoadGroup[] = [
  {
    id: 'service',
    classes: ['service'],
    minzoom: 14.5,
    nameMinzoom: 16,
    widths: [[14, 0.6], [16, 2.5], [18, 9], [20, 22]],
    nameSizes: [[16, 10.5], [18, 13], [20, 15]],
    fill: C.road,
    edge: C.roadEdge,
    tunnel: C.roadTunnel,
  },
  {
    id: 'minor',
    classes: ['minor', 'busway'],
    minzoom: 12.5,
    nameMinzoom: 14,
    widths: [[12, 0.5], [14, 2.2], [16, 7], [18, 18], [20, 40]],
    nameSizes: [[14, 11], [16, 12.5], [18, 14.5], [20, 16]],
    fill: C.road,
    edge: C.roadEdge,
    tunnel: C.roadTunnel,
  },
  {
    id: 'mid',
    classes: ['secondary', 'tertiary'],
    minzoom: 10,
    nameMinzoom: 12.5,
    widths: [[10, 0.6], [13, 2.6], [15, 5.5], [16, 10], [18, 24], [20, 52]],
    nameSizes: [[12.5, 11], [15, 12.5], [18, 15], [20, 17]],
    fill: C.road,
    edge: C.roadEdge,
    tunnel: C.roadTunnel,
  },
  {
    id: 'primary',
    classes: ['primary'],
    minzoom: 8,
    nameMinzoom: 11.5,
    widths: [[8, 0.6], [12, 2.6], [14, 5.2], [16, 12], [18, 28], [20, 60]],
    nameSizes: [[11.5, 11], [15, 13], [18, 15.5], [20, 17.5]],
    fill: C.primary,
    edge: C.primaryEdge,
    tunnel: C.primaryTunnel,
  },
  {
    id: 'highway',
    classes: ['motorway', 'trunk'],
    minzoom: 5,
    nameMinzoom: 10.5,
    widths: [[5, 0.6], [10, 2], [12, 3.2], [14, 6], [16, 13], [18, 30], [20, 64]],
    nameSizes: [[10.5, 11], [15, 13], [18, 15.5], [20, 17.5]],
    fill: C.highway,
    edge: C.highwayEdge,
    tunnel: C.highwayTunnel,
  },
];

/** Pedestrian streets (Nizami küçəsi and the like): drawn and named like a small street. */
const PEDESTRIAN: Expr = ['all', LINES, ['==', ['get', 'class'], 'path'], ['==', ['get', 'subclass'], 'pedestrian']];
const PEDESTRIAN_WIDTHS: Stops = [[13, 0.8], [15, 3], [16, 6], [18, 15], [20, 34]];

const line = (id: string, sourceLayer: string, rest: Layer): Layer => ({ id, type: 'line', source: SOURCE, 'source-layer': sourceLayer, ...rest });
const fill = (id: string, sourceLayer: string, rest: Layer): Layer => ({ id, type: 'fill', source: SOURCE, 'source-layer': sourceLayer, ...rest });
const symbol = (id: string, sourceLayer: string, rest: Layer): Layer => ({ id, type: 'symbol', source: SOURCE, 'source-layer': sourceLayer, ...rest });

/** Width of a road with its edge: one dp each side once the road is wide enough to show it. */
const withEdge = (widths: Stops): Stops => widths.map(([zoom, width]) => [zoom, width + (width < 3 ? 1 : 2)]);

/**
 * Roads of one level (tunnels, the ground, bridges): all edges first, then all fills, so crossing streets merge into
 * one junction instead of cutting each other.
 */
function roadLayers(level: 'tunnel' | 'ground' | 'bridge'): Layer[] {
  const onLevel: Expr = level === 'ground' ? ['match', ['get', 'brunnel'], ['bridge', 'tunnel'], false, true] : ['==', ['get', 'brunnel'], level];
  const layout = { 'line-cap': level === 'ground' ? 'round' : 'butt', 'line-join': 'round' };
  const edges = ROADS.map((g) =>
    line(`road-${level}-${g.id}-edge`, 'transportation', {
      minzoom: g.minzoom,
      filter: ['all', oneOf('class', g.classes), onLevel],
      layout,
      paint: { 'line-color': g.edge, 'line-width': byZoom(withEdge(g.widths), 1.5), ...(level === 'tunnel' ? { 'line-dasharray': [1.5, 1.5] } : {}) },
    }),
  );
  const fills = ROADS.map((g) =>
    line(`road-${level}-${g.id}`, 'transportation', {
      minzoom: g.minzoom,
      filter: ['all', oneOf('class', g.classes), onLevel],
      layout,
      paint: { 'line-color': level === 'tunnel' ? g.tunnel : g.fill, 'line-width': byZoom(g.widths, 1.5) },
    }),
  );
  return [...edges, ...fills];
}

const halo = (width = 1.6) => ({ 'text-halo-color': C.halo, 'text-halo-width': width, 'text-halo-blur': 0.3 });

/** Street names along the streets, small streets first so the bigger ones win a crowded spot. */
function roadNameLayers(name: Expr): Layer[] {
  const along = (sizes: Stops) => ({
    'symbol-placement': 'line',
    'symbol-spacing': 260,
    'text-field': name,
    'text-font': FONT,
    'text-size': byZoom(sizes),
    'text-max-angle': 35,
    'text-letter-spacing': 0.02,
    'text-padding': 4,
  });
  const paint = { 'text-color': C.roadLabel, ...halo() };
  return [
    symbol('road-name-path', 'transportation_name', {
      minzoom: 16,
      filter: ['all', oneOf('class', ['path', 'track']), ['!=', ['get', 'subclass'], 'pedestrian']],
      layout: along([[16, 10.5], [18, 12.5], [20, 14]]),
      paint,
    }),
    ...ROADS.slice(0, 2).map((g) =>
      symbol(`road-name-${g.id}`, 'transportation_name', { minzoom: g.nameMinzoom, filter: oneOf('class', g.classes), layout: along(g.nameSizes), paint }),
    ),
    symbol('road-name-pedestrian', 'transportation_name', {
      minzoom: 14,
      filter: ['all', ['==', ['get', 'class'], 'path'], ['==', ['get', 'subclass'], 'pedestrian']],
      layout: along([[14, 11], [16, 12.5], [18, 14.5], [20, 16]]),
      paint,
    }),
    ...ROADS.slice(2).map((g) =>
      symbol(`road-name-${g.id}`, 'transportation_name', { minzoom: g.nameMinzoom, filter: oneOf('class', g.classes), layout: along(g.nameSizes), paint }),
    ),
  ];
}

/** Metro stations have their own "M" badge (metroLayers), so the place tiers leave them out. */
const METRO: Expr = ['all', POINTS, ['==', ['get', 'class'], 'railway'], ['==', ['get', 'subclass'], 'subway']];
const NOT_METRO: Expr = ['!=', ['get', 'subclass'], 'subway'];
/** Bus stops crowd a city block, so they wait for the closest zoom. */
const NOT_BUS: Expr = ['!=', ['get', 'class'], 'bus'];

/**
 * Named places (shops, schools, parks, stations): a dot with the name under it, more of them as the map zooms in.
 * `rank` orders the places of one map cell by importance (1 = the first to show).
 */
function poiLayers(name: Expr): Layer[] {
  const tiers: { id: string; minzoom: number; ranks: Expr }[] = [
    { id: 'poi-3', minzoom: 15.2, ranks: ['>=', ['get', 'rank'], 15] },
    { id: 'poi-2', minzoom: 14.6, ranks: ['all', ['>=', ['get', 'rank'], 4], ['<=', ['get', 'rank'], 14], NOT_BUS] },
    { id: 'poi-1', minzoom: 14, ranks: ['all', ['<=', ['get', 'rank'], 3], NOT_BUS] },
  ];
  const color: Expr = [
    'match',
    ['get', 'class'],
    ['park', 'garden', 'stadium', 'pitch', 'golf', 'zoo'],
    C.greenLabel,
    ['hospital', 'pharmacy', 'doctors', 'dentist', 'clinic'],
    C.medicalLabel,
    C.poiLabel,
  ];
  return tiers.flatMap((tier) => {
    const filter: Expr = ['all', POINTS, ['has', 'name'], NOT_METRO, tier.ranks];
    return [
      symbol(tier.id, 'poi', {
        minzoom: tier.minzoom,
        filter,
        layout: {
          // The dot is the label's own first line, so a place that does not fit leaves no stray dot behind.
          'text-field': ['format', '\u2022', { 'font-scale': 1.5 }, '\n', {}, name, {}],
          'text-font': FONT,
          'text-size': byZoom([[15, 11], [18, 12.5]]),
          'text-anchor': 'top',
          'text-offset': [0, -0.75],
          'text-line-height': 0.95,
          'text-max-width': 8,
          'text-padding': 3,
          // Where two places want the same spot, the more important one (lower rank) is drawn.
          'symbol-sort-key': ['get', 'rank'],
        },
        paint: { 'text-color': color, ...halo(1.3) },
      }),
    ];
  });
}

/** Metro stations: a red disc with a white "M" (drawn even in a crowded spot) and the station name under it. */
function metroLayers(name: Expr): Layer[] {
  return [
    {
      id: 'metro-disc',
      type: 'circle',
      source: SOURCE,
      'source-layer': 'poi',
      minzoom: 11.5,
      filter: METRO,
      paint: { 'circle-radius': byZoom([[11.5, 4], [14, 7.5], [17, 9.5]]), 'circle-color': C.metro, 'circle-stroke-color': C.halo, 'circle-stroke-width': 1.5 },
    },
    symbol('metro-letter', 'poi', {
      minzoom: 13,
      filter: METRO,
      layout: { 'text-field': 'M', 'text-font': FONT_BOLD, 'text-size': byZoom([[13, 8.5], [14, 10], [17, 12.5]]), 'text-allow-overlap': true, 'text-ignore-placement': true },
      paint: { 'text-color': C.halo },
    }),
    symbol('metro-name', 'poi', {
      minzoom: 12.5,
      filter: METRO,
      layout: { 'text-field': name, 'text-font': FONT_BOLD, 'text-size': byZoom([[12.5, 11], [16, 13]]), 'text-anchor': 'top', 'text-offset': [0, 0.9], 'text-max-width': 8 },
      paint: { 'text-color': C.metro, ...halo(1.8) },
    }),
  ];
}

/** Cities, towns, villages and city districts. */
function placeLayers(name: Expr): Layer[] {
  const place = (id: string, classes: string[], rest: Layer, layout: Layer, color: string): Layer =>
    symbol(id, 'place', {
      filter: oneOf('class', classes),
      ...rest,
      layout: { 'text-field': name, 'text-max-width': 7, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99], ...layout },
      paint: { 'text-color': color, ...halo(1.8) },
    });
  return [
    place('place-area', ['suburb', 'quarter', 'neighbourhood'], { minzoom: 11, maxzoom: 16.5 }, { 'text-font': FONT_BOLD, 'text-size': byZoom([[11, 11], [15, 13.5]]), 'text-letter-spacing': 0.08 }, C.areaLabel),
    place('place-village', ['village', 'hamlet', 'isolated_dwelling'], { minzoom: 9 }, { 'text-font': FONT, 'text-size': byZoom([[9, 10.5], [14, 14]]) }, C.roadLabel),
    place('place-town', ['town'], { minzoom: 6 }, { 'text-font': FONT, 'text-size': byZoom([[6, 10.5], [12, 15]]) }, C.placeLabel),
    place('place-city', ['city'], { minzoom: 3, maxzoom: 15 }, { 'text-font': FONT_BOLD, 'text-size': byZoom([[3, 10.5], [8, 15], [13, 21]]) }, C.placeLabel),
    place('place-country', ['country'], { minzoom: 1, maxzoom: 8 }, { 'text-font': FONT_BOLD, 'text-size': byZoom([[1, 10], [6, 16]]), 'text-letter-spacing': 0.05 }, C.placeLabel),
  ];
}

export interface VectorStyleOptions {
  language: MapLabelLanguage;
  /** TileJSON URL of an OpenMapTiles-schema tile set (default: the public OpenFreeMap instance). */
  tilesUrl?: string;
  /** Glyph URL template that serves the Noto Sans stacks. */
  glyphsUrl?: string;
}

/** MapLibre style of the vector base map, with labels in the given language. Inline, so no style file is fetched. */
export function vectorMapStyle({ language, tilesUrl = VECTOR_TILES_URL, glyphsUrl = VECTOR_GLYPHS_URL }: VectorStyleOptions): MapStyleSpec {
  const name = nameField(language);
  const layers: Layer[] = [
    { id: 'background', type: 'background', paint: { 'background-color': C.land } },
    fill('landuse', 'landuse', {
      filter: oneOf('class', ['school', 'university', 'college', 'kindergarten', 'hospital', 'cemetery', 'industrial', 'railway', 'stadium', 'pitch', 'playground']),
      paint: {
        'fill-color': [
          'match',
          ['get', 'class'],
          ['school', 'university', 'college', 'kindergarten'],
          C.campus,
          'hospital',
          C.medical,
          'cemetery',
          C.cemetery,
          ['stadium', 'pitch', 'playground'],
          C.green,
          C.industrial,
        ],
      },
    }),
    fill('park', 'park', { paint: { 'fill-color': C.green, 'fill-opacity': 0.6 } }),
    fill('landcover', 'landcover', {
      filter: oneOf('class', ['grass', 'wood', 'sand']),
      paint: { 'fill-color': ['match', ['get', 'class'], 'wood', C.wood, 'sand', C.sand, C.green] },
    }),
    fill('water', 'water', { filter: NOT_TUNNEL, paint: { 'fill-color': C.water } }),
    line('waterway', 'waterway', { minzoom: 9, filter: NOT_TUNNEL, paint: { 'line-color': C.water, 'line-width': byZoom([[9, 0.6], [14, 2], [18, 6]], 1.5) } }),
    fill('aeroway-area', 'aeroway', { minzoom: 10, filter: AREAS, paint: { 'fill-color': C.industrial } }),
    line('aeroway-runway', 'aeroway', {
      minzoom: 10,
      filter: ['all', LINES, oneOf('class', ['runway', 'taxiway'])],
      paint: {
        'line-color': C.roadEdge,
        'line-width': [
          'interpolate',
          ['exponential', 1.5],
          ['zoom'],
          10,
          ['match', ['get', 'class'], 'runway', 1.5, 0.5],
          14,
          ['match', ['get', 'class'], 'runway', 12, 3],
          18,
          ['match', ['get', 'class'], 'runway', 90, 20],
        ],
      },
    }),
    fill('pedestrian-area', 'transportation', { minzoom: 13, filter: ['all', AREAS, oneOf('class', ['path', 'pier'])], paint: { 'fill-color': C.pedestrian } }),
    ...roadLayers('tunnel'),
    fill('building', 'building', { minzoom: 13.5, paint: { 'fill-color': C.building, 'fill-opacity': byZoom([[13.5, 0], [14.5, 1]]) } }),
    line('building-edge', 'building', { minzoom: 15.5, paint: { 'line-color': C.buildingEdge, 'line-width': 0.7 } }),
    line('path', 'transportation', {
      minzoom: 15,
      filter: ['all', LINES, oneOf('class', ['path', 'track']), ['!=', ['get', 'subclass'], 'pedestrian'], NOT_TUNNEL],
      paint: { 'line-color': C.path, 'line-width': byZoom([[15, 0.8], [18, 2.2]], 1.5), 'line-dasharray': [2, 1.5] },
    }),
    line('pedestrian-street-edge', 'transportation', {
      minzoom: 13,
      filter: PEDESTRIAN,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': C.roadEdge, 'line-width': byZoom(withEdge(PEDESTRIAN_WIDTHS), 1.5) },
    }),
    line('pedestrian-street', 'transportation', {
      minzoom: 13,
      filter: PEDESTRIAN,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': C.pedestrian, 'line-width': byZoom(PEDESTRIAN_WIDTHS, 1.5) },
    }),
    ...roadLayers('ground'),
    line('rail', 'transportation', {
      minzoom: 11,
      filter: ['all', oneOf('class', ['rail', 'transit']), NOT_TUNNEL],
      paint: { 'line-color': C.rail, 'line-width': byZoom([[11, 0.7], [15, 1.4], [18, 3]], 1.5) },
    }),
    ...roadLayers('bridge'),
    line('border-country', 'boundary', {
      filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': C.border, 'line-width': byZoom([[2, 0.8], [8, 1.6], [12, 2.2]]), 'line-dasharray': [3, 2] },
    }),
    symbol('house-number', 'housenumber', {
      minzoom: 16.5,
      // A real house number is short; longer values are phone numbers and notes typed into the wrong field.
      filter: ['<=', ['length', ['to-string', ['get', 'housenumber']]], 8],
      layout: { 'text-field': ['get', 'housenumber'], 'text-font': FONT, 'text-size': byZoom([[16.5, 10], [19, 13]]), 'text-padding': 3 },
      paint: { 'text-color': C.houseNumber, ...halo(1.2) },
    }),
    ...poiLayers(name),
    symbol('water-name', 'water_name', {
      filter: POINTS,
      layout: { 'text-field': name, 'text-font': FONT_ITALIC, 'text-size': byZoom([[3, 11], [12, 15]]), 'text-max-width': 6, 'text-letter-spacing': 0.05 },
      paint: { 'text-color': C.waterLabel, ...halo(1.2) },
    }),
    ...roadNameLayers(name),
    ...metroLayers(name),
    ...placeLayers(name),
  ];
  return {
    version: 8,
    glyphs: glyphsUrl,
    sources: { [SOURCE]: { type: 'vector', url: tilesUrl } },
    layers: layers as unknown as MapStyleSpec['layers'],
  };
}
