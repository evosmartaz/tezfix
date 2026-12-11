import { createMemoryStorage } from '@tezfiks/mobile';
import { applyGeoAddress, applyPin, confirmPinAddress, emptyAddressDraft, type AddressDraft } from '../src/lib/address';
import {
  LAST_ADDRESS_KEY,
  REMEMBERED_ADDRESS_RADIUS_M,
  clearLastAddress,
  loadLastAddress,
  rememberableAddress,
  saveLastAddress,
  startAddressSource,
} from '../src/lib/lastAddress';

/** The API fallback when no street is found: coordinates as the text, a district, no street. */
const NO_STREET = { lat: 40.4093, lng: 49.8671, formatted: '40.40930, 49.86710', placeId: null, district: 'Nərimanov', street: null, building: null, source: 'fallback' as const };

/**
 * A pin the geocoder found a street for, with the flat and floor the customer typed. (Until 2026-12-11 the street was
 * typed on "Ünvanı təsdiqləyin"; that step has no fields any more, so the same draft now comes from the geocoder.)
 */
function confirmed(): AddressDraft {
  return applyGeoAddress(
    { ...emptyAddressDraft(), floor: '4', apartment: '12' },
    { ...NO_STREET, formatted: 'Atatürk pr. 45, Nərimanov', street: 'Atatürk pr. 45' },
  );
}

describe('remembered address (last confirmed, kept across restarts)', () => {
  it('only a real address is remembered: never a pin waiting for its street or coordinates text (UX-C02)', () => {
    expect(rememberableAddress(emptyAddressDraft())).toBeNull();
    expect(rememberableAddress(applyPin(emptyAddressDraft(), 40.4093, 49.8671))).toBeNull();
    // No street found: district only, the customer has not confirmed it yet.
    expect(rememberableAddress(applyGeoAddress(emptyAddressDraft(), NO_STREET))).toBeNull();
    // Coordinates as the only text.
    expect(rememberableAddress({ ...applyPin(emptyAddressDraft(), 40.4093, 49.8671), formatted: '40.40930, 49.86710' })).toBeNull();
    expect(rememberableAddress({ ...applyPin(emptyAddressDraft(), 40.4093, 49.8671), formatted: '40.4093,49.8671' })).toBeNull();
    expect(rememberableAddress({ ...applyPin(emptyAddressDraft(), 40.4093, 49.8671), street: '40.40930, 49.86710' })).toBeNull();
  });

  it('a confirmed street is remembered with the flat details; coordinates text next to a street is dropped', () => {
    const out = rememberableAddress(confirmed());
    expect(out).toEqual({
      ...emptyAddressDraft(),
      lat: 40.4093,
      lng: 49.8671,
      formatted: 'Atatürk pr. 45, Nərimanov',
      district: 'Nərimanov',
      street: 'Atatürk pr. 45',
      floor: '4',
      apartment: '12',
    });
    expect(out).not.toHaveProperty('streetNotFound');

    const withCoords = rememberableAddress({ ...confirmed(), formatted: '40.40930, 49.86710' });
    expect(withCoords?.formatted).toBe('');
    expect(withCoords?.street).toBe('Atatürk pr. 45');
  });

  it('a pin confirmed without a street is remembered under its label, never its coordinates', () => {
    const pinned = applyGeoAddress({ ...emptyAddressDraft(), floor: '4' }, NO_STREET);
    const out = rememberableAddress(confirmPinAddress(pinned, 'Xəritədə seçilmiş nöqtə'));
    expect(out).toMatchObject({ lat: 40.4093, lng: 49.8671, formatted: 'Xəritədə seçilmiş nöqtə, Nərimanov', district: 'Nərimanov', street: '', floor: '4' });
    expect(out).not.toHaveProperty('streetNotFound');
    expect(JSON.stringify(out)).not.toContain('40.40930');
  });

  it('is stored per signed-in user and read back after a restart; other users and signed-out sessions get nothing', async () => {
    const storage = createMemoryStorage();
    await saveLastAddress(storage, 'u1', confirmed());
    const raw = storage.data.get(LAST_ADDRESS_KEY) as string;
    expect(JSON.parse(raw)).toMatchObject({ v: 1, userId: 'u1', draft: { formatted: 'Atatürk pr. 45, Nərimanov', apartment: '12' } });
    expect(raw).not.toContain('40.40930');

    expect(await loadLastAddress(storage, 'u1')).toEqual(rememberableAddress(confirmed()));
    expect(await loadLastAddress(storage, 'u2')).toBeNull();
    expect(await loadLastAddress(storage, null)).toBeNull();

    // No user: nothing is written.
    const empty = createMemoryStorage();
    await saveLastAddress(empty, null, confirmed());
    expect(empty.data.size).toBe(0);
  });

  it('an unconfirmed pin does not replace the remembered address', async () => {
    const storage = createMemoryStorage();
    await saveLastAddress(storage, 'u1', confirmed());
    await saveLastAddress(storage, 'u1', applyGeoAddress(emptyAddressDraft(), { ...NO_STREET, lat: 40.38, lng: 49.9 }));
    expect((await loadLastAddress(storage, 'u1'))?.street).toBe('Atatürk pr. 45');
  });

  it('broken or tampered storage is ignored, including a stored coordinates-only address', async () => {
    expect(await loadLastAddress(createMemoryStorage({ [LAST_ADDRESS_KEY]: '{not json' }), 'u1')).toBeNull();
    expect(await loadLastAddress(createMemoryStorage({ [LAST_ADDRESS_KEY]: JSON.stringify({ v: 2, userId: 'u1', draft: confirmed() }) }), 'u1')).toBeNull();
    expect(await loadLastAddress(createMemoryStorage({ [LAST_ADDRESS_KEY]: JSON.stringify({ v: 1, userId: 'u1', draft: { lat: '40', lng: 49 } }) }), 'u1')).toBeNull();
    const coordsOnly = { ...emptyAddressDraft(), lat: 40.4093, lng: 49.8671, formatted: '40.40930, 49.86710' };
    expect(await loadLastAddress(createMemoryStorage({ [LAST_ADDRESS_KEY]: JSON.stringify({ v: 1, userId: 'u1', draft: coordsOnly }) }), 'u1')).toBeNull();
    // A failing store never throws into the form.
    const failing = { getItem: async () => Promise.reject(new Error('keystore')), setItem: async () => Promise.reject(new Error('keystore')), removeItem: async () => Promise.reject(new Error('keystore')) };
    await expect(loadLastAddress(failing, 'u1')).resolves.toBeNull();
    await expect(saveLastAddress(failing, 'u1', confirmed())).resolves.toBeUndefined();
    await expect(clearLastAddress(failing)).resolves.toBeUndefined();
  });

  it('clearLastAddress forgets it (sign-out)', async () => {
    const storage = createMemoryStorage();
    await saveLastAddress(storage, 'u1', confirmed());
    await clearLastAddress(storage);
    expect(storage.data.has(LAST_ADDRESS_KEY)).toBe(false);
    expect(await loadLastAddress(storage, 'u1')).toBeNull();
  });

  it('start address: the remembered one while the device is near it or has no position, else the device position', () => {
    const home = rememberableAddress(confirmed());
    expect(REMEMBERED_ADDRESS_RADIUS_M).toBe(500);
    // No position (no permission or no fix).
    expect(startAddressSource(home, null)).toBe('remembered');
    // Same spot and ~200 m away: still home.
    expect(startAddressSource(home, { lat: 40.4093, lng: 49.8671 })).toBe('remembered');
    expect(startAddressSource(home, { lat: 40.4111, lng: 49.8671 })).toBe('remembered');
    // ~1 km and ~4 km away: somewhere else.
    expect(startAddressSource(home, { lat: 40.4183, lng: 49.8671 })).toBe('device');
    expect(startAddressSource(home, { lat: 40.3707, lng: 49.8352 })).toBe('device');
    // Nothing remembered.
    expect(startAddressSource(null, { lat: 40.4093, lng: 49.8671 })).toBe('device');
    expect(startAddressSource(null, null)).toBe('none');
  });
});
