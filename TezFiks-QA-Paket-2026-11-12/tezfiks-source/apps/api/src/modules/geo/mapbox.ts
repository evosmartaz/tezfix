import { haversineMeters, type LatLng, type Locale } from '@tezfiks/shared';

/**
 * Search Box has no Azerbaijani: `language=az` is refused (suggest: HTTP 400; reverse: an answer without features), so az
 * sends no language and gets English place names; mapboxPlaceText puts the known ones into Azerbaijani.
 */
export const MAPBOX_LANGUAGE: Record<Locale, string | null> = { az: null, ru: 'ru', en: 'en' };

/** English names in Search Box place texts ("Baku, AZ1014, Azerbaijan") and their Azerbaijani spelling. */
const MAPBOX_AZ_NAMES = new Map<string, string>([
  ['Azerbaijan', 'Azərbaycan'],
  ['Baku', 'Bakı'],
  ['Ganja', 'Gəncə'],
  ['Sumgait', 'Sumqayıt'],
  ['Sumqayit', 'Sumqayıt'],
  ['Mingachevir', 'Mingəçevir'],
  ['Lankaran', 'Lənkəran'],
  ['Shirvan', 'Şirvan'],
  ['Nakhchivan', 'Naxçıvan'],
  ['Shaki', 'Şəki'],
  ['Yevlakh', 'Yevlax'],
  ['Khirdalan', 'Xırdalan'],
  ['Khyrdalan', 'Xırdalan'],
  ['Shamakhi', 'Şamaxı'],
  ['Absheron', 'Abşeron'],
]);

/**
 * A Search Box place text in the caller language: "Baku, 1005, Azerbaijan" -> "Bakı, 1005, Azərbaycan" for Azerbaijani
 * (names outside the table stay as they are); Russian and English come from Mapbox in their own language.
 */
export function mapboxPlaceText(text: string | null | undefined, locale: Locale): string | null {
  const t = text?.trim();
  if (!t) return null;
  if (locale !== 'az') return t;
  return t
    .split(/\s*,\s*/)
    .map((part) => MAPBOX_AZ_NAMES.get(part) ?? part)
    .join(', ');
}

export interface MapboxSuggestion {
  mapbox_id?: string;
  name?: string;
  feature_type?: string;
  place_formatted?: string;
  full_address?: string;
  /** Metres from `origin` (sent as the bias point). */
  distance?: number;
}

export interface MapboxFeature {
  geometry?: { coordinates?: unknown };
  properties?: {
    mapbox_id?: string;
    name?: string;
    feature_type?: string;
    place_formatted?: string;
    full_address?: string;
    context?: {
      place?: { name?: string };
      street?: { name?: string };
      address?: { address_number?: string; street_name?: string };
    };
  };
}

/** Mapbox sends some street names in lower case ("azadliq ave" -> "Azadliq Ave"); names with capitals stay as they are. */
export function capitalizeLowercase(value: string | null | undefined, locale: Locale): string | null {
  const v = value?.trim();
  if (!v) return null;
  if (v !== v.toLocaleLowerCase(locale)) return v;
  return v
    .split(/\s+/)
    .map((w) => w.charAt(0).toLocaleUpperCase(locale) + w.slice(1))
    .join(' ');
}

/** The street of a Mapbox feature: its own name for a street, else the street of its address. */
export function mapboxStreet(p: NonNullable<MapboxFeature['properties']>, locale: Locale): string | null {
  if (p.feature_type === 'street') return p.name?.trim() || null;
  return capitalizeLowercase(p.context?.street?.name ?? p.context?.address?.street_name, locale);
}

export const MAPBOX_REVERSE_LIMIT = 10;
/** Reverse lookup: places further than this from the pin say nothing about its street. */
export const MAPBOX_REVERSE_MAX_M = 100;
/** A street that only one place names counts when that place is this close to the pin. */
export const MAPBOX_REVERSE_SINGLE_MAX_M = 50;
/** The house number is taken from a place on the chosen street this close to the pin. */
export const MAPBOX_REVERSE_BUILDING_MAX_M = 30;
/** Choosing between streets, a place this far from the pin weighs half as much as one at the pin. */
const MAPBOX_REVERSE_HALF_WEIGHT_M = 25;

const STREET_WORDS = new Set([
  'st', 'str', 'street', 'ave', 'avenue', 'pr', 'prospekt', 'prospekti', 'kuc', 'kuce', 'kucesi', 'ul', 'ulitsa', 'ул', 'улица', 'пр', 'проспект',
]);

/** "Nizami St", "Nizami Kucesi", "Nizami küçəsi" and "улица Nizami" are one street: lower case, no diacritics, no "street" words. */
export function streetKey(street: string): string {
  const folded = street.toLowerCase().replace(/ə/g, 'e').replace(/ı/g, 'i').normalize('NFD').replace(/\p{M}+/gu, '');
  return folded
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !STREET_WORDS.has(w))
    .join(' ');
}

const MONTH_STREET = /^(yanvar|fevral|mart|aprel|may|iyun|iyul|avqust|sentyabr|oktyabr|noyabr|dekabr|january|february|march|april|june|july|august|september|october|november|december)(\s|$)/i;

/**
 * Streets named after a date ("28 May", "20 Yanvar", "8 Noyabr"): Mapbox reads "54 28 May St" as the number "54 28" on
 * "May St". The day (1-31) goes back to the street.
 */
function repairDateStreet(street: string, number: string | null): { street: string; number: string | null } {
  const m = number && MONTH_STREET.test(street) ? /^(?:(.*\S)\s+)?(\d{1,2})$/.exec(number) : null;
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 31) return { street, number };
  return { street: `${m[2]} ${street}`, number: m[1] ?? null };
}

export interface PinStreet {
  street: string;
  building: string | null;
  /** The city of the place the street came from, as Mapbox names it. */
  city: string | null;
}

interface StreetHit {
  key: string;
  street: string;
  number: string | null;
  city: string | null;
  distanceM: number;
}

/**
 * The street of a map pin from a Search Box reverse answer. Mapbox has no street or address features in Azerbaijan
 * (checked 2026-12), only businesses with the address they gave, so:
 *  - places further than 100 m and street fields without a word ("Az1141", "M/st", a postcode) are ignored;
 *  - the street is the one the places name most, a place at the pin weighing more than a far one;
 *  - a street that a single place names counts only when that place is within 50 m;
 *  - the spelling is the most common one (ties: the nearest place), the house number that of the nearest place on the
 *    street within 30 m.
 * Null when the places around the pin name no street.
 */
export function pinStreet(features: MapboxFeature[], pin: LatLng, locale: Locale): PinStreet | null {
  const hits: StreetHit[] = [];
  for (const f of features) {
    const c = f?.geometry?.coordinates;
    const p = f?.properties;
    if (!p || !Array.isArray(c) || typeof c[0] !== 'number' || typeof c[1] !== 'number') continue;
    const distanceM = haversineMeters(pin, { lat: c[1], lng: c[0] });
    const named = mapboxStreet(p, locale);
    if (distanceM > MAPBOX_REVERSE_MAX_M || !named || !/\p{L}{3}/u.test(named)) continue;
    const { street, number } = repairDateStreet(named, p.context?.address?.address_number?.trim() || null);
    const key = streetKey(street);
    if (key) hits.push({ key, street, number, city: p.context?.place?.name?.trim() || null, distanceM });
  }
  hits.sort((a, b) => a.distanceM - b.distanceM);
  const byStreet = new Map<string, StreetHit[]>();
  for (const h of hits) byStreet.set(h.key, [...(byStreet.get(h.key) ?? []), h]);
  let best: StreetHit[] | null = null;
  let bestWeight = 0;
  for (const group of byStreet.values()) {
    const weight = group.reduce((sum, h) => sum + 1 / (1 + h.distanceM / MAPBOX_REVERSE_HALF_WEIGHT_M), 0);
    if (weight > bestWeight) {
      best = group;
      bestWeight = weight;
    }
  }
  if (!best || (best.length === 1 && best[0]!.distanceM > MAPBOX_REVERSE_SINGLE_MAX_M)) return null;
  // Both maps keep the nearest place first, so a tie stays with it.
  const spellings = new Map<string, number>();
  for (const h of best) spellings.set(h.street, (spellings.get(h.street) ?? 0) + 1);
  let street = best[0]!.street;
  for (const [spelling, count] of spellings) if (count > spellings.get(street)!) street = spelling;
  const numbered = best.find((h) => h.number && h.distanceM <= MAPBOX_REVERSE_BUILDING_MAX_M);
  return { street, building: numbered?.number ?? null, city: best[0]!.city };
}
