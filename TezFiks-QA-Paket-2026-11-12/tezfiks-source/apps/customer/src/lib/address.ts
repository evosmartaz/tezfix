import type { AddressInput, AddressView, GeoAddress, SavedAddress } from '@tezfiks/shared';

/** Structured address fields of the create-request form (board 02 B3). Text fields use '' for empty. */
export interface AddressDraft {
  lat: number | null;
  lng: number | null;
  formatted: string;
  placeId: string | null;
  district: string;
  street: string;
  building: string;
  block: string;
  entrance: string;
  floor: string;
  apartment: string;
  intercom: string;
  note: string;
  /**
   * UX-C02: true when reverse geocoding found no street for the pin (or failed). The coordinates never become the address:
   * the customer confirms the picked point on the "Ünvanı təsdiqləyin" step. Undefined while the pin is not geocoded yet.
   */
  streetNotFound?: boolean;
}

export const ADDRESS_TEXT_FIELDS = ['district', 'street', 'building', 'block', 'entrance', 'floor', 'apartment', 'intercom', 'note'] as const;
export type AddressTextField = (typeof ADDRESS_TEXT_FIELDS)[number];

/** Max lengths from AddressInputSchema. */
export const ADDRESS_MAX: Record<AddressTextField | 'formatted', number> = {
  formatted: 300,
  district: 80,
  street: 120,
  building: 40,
  block: 40,
  entrance: 20,
  floor: 20,
  apartment: 20,
  intercom: 40,
  note: 300,
};

export function emptyAddressDraft(): AddressDraft {
  return {
    lat: null,
    lng: null,
    formatted: '',
    placeId: null,
    district: '',
    street: '',
    building: '',
    block: '',
    entrance: '',
    floor: '',
    apartment: '',
    intercom: '',
    note: '',
  };
}

/**
 * The pin moved and was reverse geocoded: take the coordinates, the formatted text and the geocoded district/street/building.
 * Fields only the customer knows (block, entrance, floor, apartment, intercom, note) are kept. When the geocoder found no
 * street (its fallback text is just the coordinates or a district), there is no address text yet: the draft is marked
 * `streetNotFound` and the customer confirms the picked point (UX-C02).
 */
export function applyGeoAddress(draft: AddressDraft, geo: GeoAddress): AddressDraft {
  const street = geo.street?.trim() ?? '';
  if (!street) {
    return {
      ...draft,
      lat: geo.lat,
      lng: geo.lng,
      formatted: '',
      placeId: geo.placeId,
      district: geo.district ?? '',
      street: '',
      building: '',
      streetNotFound: true,
    };
  }
  return {
    ...draft,
    lat: geo.lat,
    lng: geo.lng,
    formatted: geo.formatted,
    placeId: geo.placeId,
    district: geo.district ?? '',
    street,
    building: geo.building ?? '',
    streetNotFound: false,
  };
}

/**
 * A place picked in the address search. Like applyGeoAddress, but a provider's place text ("28 Mall, Baku, ...") is a
 * real address even without a street component, so it skips the "Ünvanı təsdiqləyin" step. Coordinates text never
 * becomes the address (UX-C02).
 */
export function applyPlaceAddress(draft: AddressDraft, geo: GeoAddress): AddressDraft {
  const next = applyGeoAddress(draft, geo);
  const formatted = geo.formatted.trim();
  if (!next.streetNotFound || geo.source === 'fallback' || !formatted || formatted === coordinatesText(geo.lat, geo.lng)) return next;
  return { ...next, formatted: formatted.slice(0, ADDRESS_MAX.formatted), streetNotFound: false };
}

/**
 * New pin position, not geocoded yet: the geocoded text and fields of the previous pin no longer apply. The coordinates
 * are never used as the address text (UX-C02); fields only the customer knows are kept.
 */
export function applyPin(draft: AddressDraft, lat: number, lng: number): AddressDraft {
  return { ...draft, lat, lng, placeId: null, formatted: '', district: '', street: '', building: '', streetNotFound: undefined };
}

/** A pinned address without any address text: it needs the "Ünvanı təsdiqləyin" step before it can be used (UX-C02). */
export function needsStreetConfirmation(d: AddressDraft): boolean {
  return hasPin(d) && !d.formatted.trim() && !d.street.trim();
}

/** Reverse geocoding failed: same as "no street found" (not a silent failure, UX-C02). */
export function markStreetNotFound(d: AddressDraft): AddressDraft {
  return needsStreetConfirmation(d) ? { ...d, streetNotFound: true } : d;
}

/**
 * No street was found and the customer confirmed the picked point on the confirm step: the pin is the address. Its text
 * is the caller's translated "point picked on the map" label, with the district when the geocoder knew it
 * ("Xəritədə seçilmiş nöqtə, Nərimanov"); the coordinates never become the address text (UX-C02).
 */
export function confirmPinAddress(d: AddressDraft, label: string): AddressDraft {
  const formatted = [label.trim(), d.district.trim()].filter(Boolean).join(', ').slice(0, ADDRESS_MAX.formatted);
  return { ...d, formatted, street: '', building: '', streetNotFound: false };
}

/** What an address card shows: nothing picked, waiting for the geocoder, the confirm prompt, or the address text. */
export function addressState(d: AddressDraft): 'empty' | 'locating' | 'confirm' | 'ready' {
  if (!hasPin(d)) return 'empty';
  if (!needsStreetConfirmation(d)) return 'ready';
  return d.streetNotFound ? 'confirm' : 'locating';
}

/** The address line of a ready draft: the geocoded / typed text, else one built from the fields. */
export function addressText(d: AddressDraft): string {
  return d.formatted.trim() || composeFormatted(d);
}

export function coordinatesText(lat: number, lng: number): string {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

export function savedAddressToDraft(a: SavedAddress | AddressView): AddressDraft {
  return {
    lat: a.lat,
    lng: a.lng,
    formatted: a.formatted,
    placeId: a.placeId,
    district: a.district ?? '',
    street: a.street ?? '',
    building: a.building ?? '',
    block: a.block ?? '',
    entrance: a.entrance ?? '',
    floor: a.floor ?? '',
    apartment: a.apartment ?? '',
    intercom: a.intercom ?? '',
    note: a.note ?? '',
  };
}

/** "Nərimanov r., Atatürk pr., 45" from the structured fields (used when there is no geocoded text). */
export function composeFormatted(d: Pick<AddressDraft, 'district' | 'street' | 'building'>): string {
  return [d.street.trim(), d.building.trim(), d.district.trim()].filter(Boolean).join(', ');
}

export function hasPin(d: AddressDraft): d is AddressDraft & { lat: number; lng: number } {
  return typeof d.lat === 'number' && typeof d.lng === 'number' && Number.isFinite(d.lat) && Number.isFinite(d.lng);
}

/** i18n key of the first address problem, or null. */
export function validateAddressDraft(d: AddressDraft): string | null {
  if (!hasPin(d)) return 'request.errors.addressRequired';
  if (needsStreetConfirmation(d)) return 'request.errors.addressConfirm';
  const formatted = d.formatted.trim() || composeFormatted(d);
  if (!formatted) return 'request.errors.addressRequired';
  if (formatted.length > ADDRESS_MAX.formatted) return 'request.errors.addressTooLong';
  for (const f of ADDRESS_TEXT_FIELDS) if (d[f].trim().length > ADDRESS_MAX[f]) return 'request.errors.addressTooLong';
  return null;
}

/** AddressInput for the API: trimmed, empty optional fields omitted. Throws when there is no pin. */
export function addressInputFromDraft(d: AddressDraft): AddressInput {
  if (!hasPin(d)) throw new Error('address pin missing');
  const formatted = (d.formatted.trim() || composeFormatted(d) || coordinatesText(d.lat, d.lng)).slice(0, ADDRESS_MAX.formatted);
  const out: AddressInput = { lat: d.lat, lng: d.lng, formatted };
  if (d.placeId) out.placeId = d.placeId;
  for (const f of ADDRESS_TEXT_FIELDS) {
    const v = d[f].trim();
    if (v) out[f] = v;
  }
  return out;
}

/** Detail line "Blok 2, giriş 3, mərtəbə 5, mənzil 12" built by the caller's translator. */
export function addressDetails(
  a: Pick<AddressView, 'block' | 'entrance' | 'floor' | 'apartment'>,
  t: (key: string, vars?: Record<string, unknown>) => string,
): string {
  const parts: string[] = [];
  if (a.block) parts.push(t('address.blockShort', { value: a.block }));
  if (a.entrance) parts.push(t('address.entranceShort', { value: a.entrance }));
  if (a.floor) parts.push(t('address.floorShort', { value: a.floor }));
  if (a.apartment) parts.push(t('address.apartmentShort', { value: a.apartment }));
  return parts.join(', ');
}
