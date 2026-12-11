import { AddressInputSchema } from '@tezfiks/shared';
import {
  addressDetails,
  addressInputFromDraft,
  addressState,
  addressText,
  applyGeoAddress,
  applyPin,
  applyPlaceAddress,
  composeFormatted,
  confirmPinAddress,
  emptyAddressDraft,
  hasPin,
  markStreetNotFound,
  needsStreetConfirmation,
  savedAddressToDraft,
  validateAddressDraft,
} from '../src/lib/address';
import { ADDRESS } from './fixtures';

describe('address draft helpers', () => {
  it('a reverse-geocoded pin fills district/street/building and keeps what only the customer knows', () => {
    const d = { ...emptyAddressDraft(), apartment: '12', floor: '5', district: 'old', note: 'Qırmızı qapı' };
    const out = applyGeoAddress(d, {
      lat: 40.41,
      lng: 49.87,
      formatted: 'Atatürk pr. 45, Nərimanov',
      placeId: 'p1',
      district: 'Nərimanov',
      street: 'Atatürk pr.',
      building: null,
      source: 'google',
    });
    expect(out).toMatchObject({ lat: 40.41, lng: 49.87, formatted: 'Atatürk pr. 45, Nərimanov', placeId: 'p1', district: 'Nərimanov', street: 'Atatürk pr.', building: '' });
    expect(out).toMatchObject({ apartment: '12', floor: '5', note: 'Qırmızı qapı' });
  });

  // UX-C02 (board B3a) replaced "a bare pin uses the coordinates as text": coordinates never become the address.
  it('a bare pin has no address text yet and drops the previous pin fields, keeping what only the customer knows', () => {
    const before = { ...savedAddressToDraft(ADDRESS), note: 'Qırmızı qapı' };
    const out = applyPin(before, 40.409312, 49.867098);
    expect(out).toMatchObject({ lat: 40.409312, lng: 49.867098, formatted: '', placeId: null, district: '', street: '', building: '' });
    expect(out).toMatchObject({ entrance: '2', floor: '5', apartment: '12', note: 'Qırmızı qapı' });
    expect(out.streetNotFound).toBeUndefined();
    expect(hasPin(out)).toBe(true);
    expect(hasPin(emptyAddressDraft())).toBe(false);
    expect(addressState(out)).toBe('locating');
    expect(addressState(emptyAddressDraft())).toBe('empty');
  });

  it('UX-C02: a geocode without a street does not store the coordinates and asks the customer to confirm the street', () => {
    const pinned = applyPin(emptyAddressDraft(), 40.44311, 49.8607);
    const out = applyGeoAddress(pinned, {
      lat: 40.44311,
      lng: 49.8607,
      formatted: '40.44311, 49.86070',
      placeId: null,
      district: 'Nərimanov',
      street: null,
      building: null,
      source: 'fallback',
    });
    expect(out).toMatchObject({ formatted: '', district: 'Nərimanov', street: '', streetNotFound: true });
    expect(needsStreetConfirmation(out)).toBe(true);
    expect(addressState(out)).toBe('confirm');
    // Not usable yet: the district alone is not an address.
    expect(validateAddressDraft(out)).toBe('request.errors.addressConfirm');
  });

  it('a searched place without a street (a mall) is a ready address; coordinates or a fallback answer never are', () => {
    const before = { ...emptyAddressDraft(), apartment: '12' };
    const mall = { lat: 40.3791, lng: 49.8469, formatted: '28 Mall, Baku, AZ1014, Azerbaijan', placeId: 'mapbox:abc', district: 'Nəsimi', street: null, building: null, source: 'mapbox' as const };
    const out = applyPlaceAddress(before, mall);
    expect(out).toMatchObject({ lat: 40.3791, lng: 49.8469, formatted: '28 Mall, Baku, AZ1014, Azerbaijan', placeId: 'mapbox:abc', district: 'Nəsimi', street: '', apartment: '12' });
    expect(out.streetNotFound).toBe(false);
    expect(addressState(out)).toBe('ready');
    expect(validateAddressDraft(out)).toBeNull();

    // A place with a street is the same as a geocoded pin.
    const withStreet = { ...mall, street: 'Azadliq Ave', building: '4' };
    expect(applyPlaceAddress(before, withStreet)).toEqual(applyGeoAddress(before, withStreet));
    // UX-C02 still holds: coordinates text or a fallback answer leaves the street to confirm.
    expect(applyPlaceAddress(before, { ...mall, formatted: '40.37910, 49.84690' }).streetNotFound).toBe(true);
    expect(applyPlaceAddress(before, { ...mall, source: 'fallback' }).streetNotFound).toBe(true);
  });

  it('UX-C02: a failed geocode is marked as "street not found" instead of failing silently', () => {
    const pinned = applyPin(emptyAddressDraft(), 40.44311, 49.8607);
    expect(markStreetNotFound(pinned)).toMatchObject({ streetNotFound: true });
    expect(addressState(markStreetNotFound(pinned))).toBe('confirm');
    // An address that already has its text stays as it is.
    const ready = savedAddressToDraft(ADDRESS);
    expect(markStreetNotFound(ready)).toBe(ready);
  });

  // 2026-12-11 (founder's request): the confirm step lost its street, apartment and floor fields, so this replaces
  // "the typed street becomes the address text": the confirmed point itself is the address.
  it('UX-C02: a confirmed pin becomes the address under its label with the district, never the coordinates; apartment and floor stay structured', () => {
    const unconfirmed = { ...applyPin(emptyAddressDraft(), 40.44311, 49.8607), district: 'Nərimanov', streetNotFound: true, apartment: '12', floor: '4' };
    const out = confirmPinAddress(unconfirmed, '  Xəritədə seçilmiş nöqtə ');
    expect(out).toMatchObject({ street: '', building: '', formatted: 'Xəritədə seçilmiş nöqtə, Nərimanov', streetNotFound: false });
    expect(validateAddressDraft(out)).toBeNull();
    expect(addressState(out)).toBe('ready');
    expect(addressText(out)).toBe('Xəritədə seçilmiş nöqtə, Nərimanov');
    expect(addressInputFromDraft(out)).toEqual({
      lat: 40.44311,
      lng: 49.8607,
      formatted: 'Xəritədə seçilmiş nöqtə, Nərimanov',
      district: 'Nərimanov',
      floor: '4',
      apartment: '12',
    });
    expect(AddressInputSchema.safeParse(addressInputFromDraft(out)).success).toBe(true);

    // The geocoder failed, so there is no district either: the label alone.
    const bare = confirmPinAddress(markStreetNotFound(applyPin(emptyAddressDraft(), 40.44311, 49.8607)), 'Xəritədə seçilmiş nöqtə');
    expect(bare).toMatchObject({ formatted: 'Xəritədə seçilmiş nöqtə', streetNotFound: false });
    expect(addressState(bare)).toBe('ready');
    expect(validateAddressDraft(bare)).toBeNull();
  });

  it('saved addresses and request addresses convert to drafts with empty strings for nulls', () => {
    const d = savedAddressToDraft(ADDRESS);
    expect(d).toMatchObject({ lat: 40.4093, block: '', entrance: '2', apartment: '12', intercom: '' });
    expect(addressInputFromDraft(d)).toEqual({
      lat: 40.4093,
      lng: 49.8671,
      formatted: 'Atatürk pr. 45, Nərimanov',
      district: 'Nərimanov',
      street: 'Atatürk pr.',
      building: '45',
      entrance: '2',
      floor: '5',
      apartment: '12',
    });
  });

  it('validates the pin and field lengths against AddressInputSchema', () => {
    expect(validateAddressDraft(emptyAddressDraft())).toBe('request.errors.addressRequired');
    const ok = savedAddressToDraft(ADDRESS);
    expect(validateAddressDraft(ok)).toBeNull();
    expect(validateAddressDraft({ ...ok, apartment: 'x'.repeat(21) })).toBe('request.errors.addressTooLong');
    expect(validateAddressDraft({ ...ok, formatted: 'x'.repeat(301) })).toBe('request.errors.addressTooLong');
    expect(AddressInputSchema.safeParse(addressInputFromDraft(ok)).success).toBe(true);
    expect(() => addressInputFromDraft(emptyAddressDraft())).toThrow();
  });

  it('keeps Azerbaijani characters intact end to end', () => {
    const d = { ...emptyAddressDraft(), lat: 40.4, lng: 49.8, formatted: '', street: 'Şəhriyar küç.', building: '7ə', district: 'Xətai' };
    expect(composeFormatted(d)).toBe('Şəhriyar küç., 7ə, Xətai');
    expect(addressInputFromDraft(d).formatted).toBe('Şəhriyar küç., 7ə, Xətai');
  });

  it('detail line lists block, entrance, floor and apartment via the translator', () => {
    const t = (k: string, v?: Record<string, unknown>) => `${k.split('.')[1]}=${String(v?.value)}`;
    expect(addressDetails({ block: null, entrance: '2', floor: '5', apartment: '12' }, t)).toBe('entranceShort=2, floorShort=5, apartmentShort=12');
    expect(addressDetails({ block: null, entrance: null, floor: null, apartment: null }, t)).toBe('');
  });
});
