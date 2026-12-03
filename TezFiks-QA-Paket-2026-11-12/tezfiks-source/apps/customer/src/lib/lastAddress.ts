import { haversineMeters, type LatLng } from '@tezfiks/shared';
import type { KeyValueStorage } from '@tezfiks/mobile';
import { ADDRESS_TEXT_FIELDS, composeFormatted, coordinatesText, emptyAddressDraft, hasPin, validateAddressDraft, type AddressDraft } from './address';

/**
 * The last address the customer confirmed (typed on "Ünvanı təsdiqləyin", picked on the map or in the address search,
 * or sent with a request), so the next order does not start over after an app restart (BUG-008 follow-up).
 * One slot per install, tagged with the owner's user id: another account signed in on the same phone never sees it,
 * and every sign-out removes it (see runtime.ts). SecureStore keys may contain only [A-Za-z0-9._-].
 */
export const LAST_ADDRESS_KEY = 'tf.customer.lastAddress';

/**
 * The remembered address opens the form while the device is within this distance of it: about a few blocks, which also
 * absorbs indoor GPS / Wi-Fi drift at home. Farther away the customer is somewhere else and the device position wins.
 */
export const REMEMBERED_ADDRESS_RADIUS_M = 500;

/**
 * With a remembered address the form waits at most this long for the device position, then opens with the remembered
 * address: indoors or with GPS off a fix can take very long (or never come), and the form must not stay on "locating".
 */
export const START_LOCATION_WAIT_MS = 4000;

interface StoredLastAddress {
  v: 1;
  userId: string;
  draft: AddressDraft;
}

/** "40.40930, 49.86710" or "40.4093,49.8671": a pin's coordinates written out, never an address (UX-C02). */
function looksLikeCoordinates(text: string): boolean {
  return /^\s*-?\d{1,3}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}\s*$/.test(text);
}

/**
 * The draft as it may be remembered, or null when it is not a usable address: no pin, a pin still waiting for its street
 * (UX-C02), or only coordinates as the text. Coordinates in `formatted` are dropped when street fields remain.
 */
export function rememberableAddress(d: AddressDraft): AddressDraft | null {
  if (!hasPin(d) || Math.abs(d.lat) > 90 || Math.abs(d.lng) > 180) return null;
  if (looksLikeCoordinates(d.street) || looksLikeCoordinates(d.district) || looksLikeCoordinates(d.building)) return null;
  const formatted = d.formatted.trim();
  const clean: AddressDraft = {
    lat: d.lat,
    lng: d.lng,
    formatted: formatted === coordinatesText(d.lat, d.lng) || looksLikeCoordinates(formatted) ? '' : d.formatted,
    placeId: d.placeId,
    district: d.district,
    street: d.street,
    building: d.building,
    block: d.block,
    entrance: d.entrance,
    floor: d.floor,
    apartment: d.apartment,
    intercom: d.intercom,
    note: d.note,
  };
  if (!clean.formatted.trim() && !composeFormatted(clean)) return null;
  return validateAddressDraft(clean) === null ? clean : null;
}

/** Remembers a confirmed address for this user. Best effort: storage errors never block the order. */
export async function saveLastAddress(storage: KeyValueStorage, userId: string | null | undefined, d: AddressDraft): Promise<void> {
  const draft = rememberableAddress(d);
  if (!userId || !draft) return;
  const value: StoredLastAddress = { v: 1, userId, draft };
  await storage.setItem(LAST_ADDRESS_KEY, JSON.stringify(value)).catch(() => undefined);
}

/** The address this user confirmed last, or null (nothing stored, another user's, or not a valid address any more). */
export async function loadLastAddress(storage: KeyValueStorage, userId: string | null | undefined): Promise<AddressDraft | null> {
  if (!userId) return null;
  const raw = await storage.getItem(LAST_ADDRESS_KEY).catch(() => null);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredLastAddress> | null;
    if (!parsed || parsed.v !== 1 || parsed.userId !== userId || !parsed.draft || typeof parsed.draft !== 'object') return null;
    const src = parsed.draft as unknown as Record<string, unknown>;
    if (typeof src.lat !== 'number' || typeof src.lng !== 'number') return null;
    const draft: AddressDraft = {
      ...emptyAddressDraft(),
      lat: src.lat,
      lng: src.lng,
      formatted: typeof src.formatted === 'string' ? src.formatted : '',
      placeId: typeof src.placeId === 'string' ? src.placeId : null,
    };
    for (const f of ADDRESS_TEXT_FIELDS) if (typeof src[f] === 'string') draft[f] = src[f];
    return rememberableAddress(draft);
  } catch {
    return null;
  }
}

/** Forgets the remembered address (sign-out). */
export async function clearLastAddress(storage: KeyValueStorage): Promise<void> {
  await storage.removeItem(LAST_ADDRESS_KEY).catch(() => undefined);
}

/**
 * Which address opens the create-request form, decided once both the remembered address and the device position are
 * known (the position is null with no permission, no fix, or no fix within START_LOCATION_WAIT_MS):
 * - a remembered address and no device position: the remembered address;
 * - a remembered address within REMEMBERED_ADDRESS_RADIUS_M of the device: the remembered address (it carries the
 *   confirmed street, entrance, floor and flat that reverse geocoding cannot give back);
 * - otherwise (moved farther away, or nothing remembered): the device position, reverse geocoded as before;
 * - neither: nothing, the customer picks on the map.
 */
export function startAddressSource(remembered: AddressDraft | null, device: LatLng | null): 'remembered' | 'device' | 'none' {
  if (remembered && hasPin(remembered)) {
    if (!device) return 'remembered';
    if (haversineMeters(device, { lat: remembered.lat, lng: remembered.lng }) <= REMEMBERED_ADDRESS_RADIUS_M) return 'remembered';
  }
  return device ? 'device' : 'none';
}
