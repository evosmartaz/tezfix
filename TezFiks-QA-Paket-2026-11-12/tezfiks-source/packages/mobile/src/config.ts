import Constants from 'expo-constants';
import { VECTOR_GLYPHS_URL, VECTOR_TILES_URL } from './map/vectorStyle';

/** Android emulator alias for the host machine (spec: dev API on the host). */
export const DEFAULT_API_URL = 'http://10.0.2.2:3000/tezfix/api';

/** Mapbox style of the map tiles unless EXPO_PUBLIC_MAPBOX_STYLE names another (e.g. a Mapbox Studio style). */
export const MAPBOX_DEFAULT_STYLE = 'mapbox/streets-v12';

export interface MobileExtra {
  apiUrl: string;
  /** Mapbox public token (EXPO_PUBLIC_MAPBOX_TOKEN at build time) for the raster fallback of the map; null = no fallback. */
  mapboxToken: string | null;
  /** Mapbox style id ("owner/style") of those tiles. */
  mapboxStyle: string;
  /** TileJSON URL of the vector map tiles (EXPO_PUBLIC_MAP_TILES_URL; default: the public OpenFreeMap instance). */
  mapTilesUrl: string;
  /** Glyph URL template of the map's label fonts (EXPO_PUBLIC_MAP_GLYPHS_URL). */
  mapGlyphsUrl: string;
  /** Terms of use page (EXPO_PUBLIC_TERMS_URL); with the privacy page set too, A1 shows both as links (UX-C14). */
  termsUrl: string | null;
  /** Privacy policy page (EXPO_PUBLIC_PRIVACY_URL). */
  privacyUrl: string | null;
}

const webUrl = (v: unknown): string | null => (typeof v === 'string' && /^https?:\/\/\S+$/i.test(v.trim()) ? v.trim() : null);

/** Reads `expo.extra` written by app.config.ts. */
export function getExtra(): MobileExtra {
  const extra = (Constants.expoConfig?.extra ?? {}) as Partial<Record<keyof MobileExtra, unknown>>;
  return {
    apiUrl: typeof extra.apiUrl === 'string' && extra.apiUrl ? extra.apiUrl : DEFAULT_API_URL,
    mapboxToken: typeof extra.mapboxToken === 'string' && extra.mapboxToken ? extra.mapboxToken : null,
    mapboxStyle: typeof extra.mapboxStyle === 'string' && extra.mapboxStyle ? extra.mapboxStyle : MAPBOX_DEFAULT_STYLE,
    mapTilesUrl: webUrl(extra.mapTilesUrl) ?? VECTOR_TILES_URL,
    mapGlyphsUrl: webUrl(extra.mapGlyphsUrl) ?? VECTOR_GLYPHS_URL,
    termsUrl: webUrl(extra.termsUrl),
    privacyUrl: webUrl(extra.privacyUrl),
  };
}

export function getApiUrl(): string {
  return getExtra().apiUrl;
}

/**
 * Splits an absolute URL into origin and pathname without relying on the WHATWG URL
 * implementation (React Native's URL polyfill does not implement every getter).
 */
export function splitUrl(url: string): { origin: string; pathname: string } {
  const m = /^([a-z][a-z0-9+.-]*:\/\/[^/?#]+)([^?#]*)/i.exec(url.trim());
  if (!m) throw new Error(`Invalid absolute URL: ${url}`);
  const pathname = (m[2] || '/').replace(/\/+$/, '');
  return { origin: m[1], pathname: pathname || '' };
}

/** Socket.IO endpoint for an API base: same origin, path `<api pathname>/socket.io`. */
export function socketEndpoint(apiUrl: string): { url: string; path: string } {
  const { origin, pathname } = splitUrl(apiUrl);
  return { url: origin, path: `${pathname}/socket.io` };
}
