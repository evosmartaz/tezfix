import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import path from 'node:path';
import { emptyAddressDraft, type AddressDraft } from '../src/lib/address';
import { LAST_ADDRESS_KEY, START_LOCATION_WAIT_MS } from '../src/lib/lastAddress';
import { IDS, detail } from './fixtures';
import { secureStore } from './helpers';
import { flush, ok, on, resetApp, signedInCustomer } from './screen-helpers';

const APP_DIR = path.join(__dirname, '..', 'src', 'app');
// The device is at 40.4093, 49.8671 (test/setup.ts).
const GEO = { lat: 40.4093, lng: 49.8671, formatted: 'Atatürk pr. 45, Bakı', placeId: null, district: 'Nərimanov', street: 'Atatürk pr.', building: '45', source: 'fallback' };
/** Production without a Google key: reverse geocoding never finds a street. */
const NO_STREET = { ...GEO, formatted: '40.40930, 49.86710', street: null, building: null };

/** What a customer confirmed earlier, as stored for user u1 (me() in test/helpers.ts). */
function stored(over: Partial<AddressDraft> = {}, userId = 'u1'): string {
  const draft: AddressDraft = {
    ...emptyAddressDraft(),
    lat: 40.4111,
    lng: 49.8671,
    formatted: 'Füzuli küç. 12, Nəsimi',
    district: 'Nəsimi',
    street: 'Füzuli küç. 12',
    entrance: '2',
    apartment: '7',
    ...over,
  };
  return JSON.stringify({ v: 1, userId, draft });
}

async function openForm() {
  const r = await renderRouter(APP_DIR, { initialUrl: `/request/new?categoryId=${IDS.plumbing}` });
  await waitFor(() => expect(screen.getByTestId('create-request-screen')).toBeTruthy());
  return r;
}

describe('create request remembers the last confirmed address (BUG-008 follow-up)', () => {
  beforeEach(() => resetApp());

  it('an address confirmed on "Ünvanı təsdiqləyin" is still in the form after an app restart', async () => {
    signedInCustomer({ extra: [on('GET', '/geo/reverse', () => ok(NO_STREET))] });
    const first = await openForm();
    await waitFor(() => expect(screen.getByTestId('request-address-text').props.children).toBe('Ünvanı təsdiqləyin'));
    await fireEvent.press(screen.getByTestId('request-address'));
    await waitFor(() => expect(screen.getByTestId('address-street-step')).toBeTruthy());
    // 2026-12-11 (founder's request and QA 1.0.0 DT-01): the picker has no street, apartment or floor fields any more,
    // so nothing is typed; the confirmed point itself is the address.
    await fireEvent.press(screen.getByTestId('address-street-confirm'));
    await waitFor(() => expect(screen.getByTestId('request-address-text').props.children).toBe('Xəritədə seçilmiş nöqtə, Nərimanov'));
    await waitFor(() => expect(secureStore().get(LAST_ADDRESS_KEY)).toBeTruthy());
    const kept = secureStore().get(LAST_ADDRESS_KEY) as string;
    expect(JSON.parse(kept)).toMatchObject({
      userId: 'u1',
      draft: { formatted: 'Xəritədə seçilmiş nöqtə, Nərimanov', district: 'Nərimanov', street: '', floor: '', apartment: '' },
    });
    // UX-C02: the coordinates never become the stored address.
    expect(kept).not.toContain('40.40930');

    // Restart: a new process (fresh session and caches) with the same device storage.
    await first.unmount();
    resetApp();
    secureStore().set(LAST_ADDRESS_KEY, kept);
    const api = signedInCustomer({
      extra: [on('GET', '/geo/reverse', () => ok(NO_STREET)), on('POST', '/requests', () => ok(detail())), on('GET', '/requests/:id', () => ok(detail()))],
    });
    await openForm();
    await waitFor(() => expect(screen.getByTestId('request-address-text').props.children).toBe('Xəritədə seçilmiş nöqtə, Nərimanov'));
    await waitFor(() => expect(screen.getAllByText('Santexnik').length).toBeGreaterThan(0));
    await flush(10);
    expect(screen.queryByTestId('request-address-confirm')).toBeNull();
    expect(screen.queryByText('Küçə ünvanı tapılmadı')).toBeNull();
    // The customer is still there: the remembered address wins, the device position is not geocoded again.
    expect(api.find('GET', '/geo/reverse')).toHaveLength(0);

    await fireEvent.changeText(screen.getByTestId('request-description'), 'Kran damcılayır');
    await fireEvent.press(screen.getByTestId('request-submit'));
    await waitFor(() => expect(api.find('POST', '/requests')).toHaveLength(1));
    expect(api.find('POST', '/requests')[0].body).toMatchObject({
      address: { lat: 40.4093, lng: 49.8671, formatted: 'Xəritədə seçilmiş nöqtə, Nərimanov', district: 'Nərimanov' },
    });
  });

  it('a remembered address about 200 m from the device opens the form; the picker starts from it', async () => {
    secureStore().set(LAST_ADDRESS_KEY, stored());
    const api = signedInCustomer({ extra: [on('GET', '/geo/reverse', () => ok(GEO))] });
    await openForm();
    await waitFor(() => expect(screen.getByTestId('request-address-text').props.children).toBe('Füzuli küç. 12, Nəsimi'));
    expect(screen.getByText('giriş 2, mənzil 7')).toBeTruthy();
    await flush(10);
    expect(api.find('GET', '/geo/reverse')).toHaveLength(0);
    await fireEvent.press(screen.getByTestId('request-address'));
    await waitFor(() => expect(screen.getByTestId('address-picker')).toBeTruthy());
    // DT-01 (2026-12-11): the picker has no flat field to look at any more; its address card shows where it starts.
    expect(screen.getByTestId('address-current-text').props.children).toBe('Füzuli küç. 12, Nəsimi');
  });

  it('far from the remembered address the device position wins, without the remembered flat details', async () => {
    // About 4 km from the device.
    secureStore().set(LAST_ADDRESS_KEY, stored({ lat: 40.3707, lng: 49.8352 }));
    signedInCustomer({ extra: [on('GET', '/geo/reverse', () => ok(GEO))] });
    await openForm();
    await waitFor(() => expect(screen.getByTestId('request-address-text').props.children).toBe('Atatürk pr. 45, Bakı'));
    expect(screen.queryByText('giriş 2, mənzil 7')).toBeNull();
    // Only a new confirmation replaces what is remembered.
    expect(JSON.parse(secureStore().get(LAST_ADDRESS_KEY) as string).draft.street).toBe('Füzuli küç. 12');
  });

  it('without location permission the remembered address is used', async () => {
    const Location = require('expo-location') as { requestForegroundPermissionsAsync: jest.Mock };
    Location.requestForegroundPermissionsAsync.mockResolvedValueOnce({ granted: false, status: 'denied', canAskAgain: true });
    secureStore().set(LAST_ADDRESS_KEY, stored({ lat: 40.3707, lng: 49.8352 }));
    signedInCustomer();
    await openForm();
    await waitFor(() => expect(screen.getByTestId('request-address-text').props.children).toBe('Füzuli küç. 12, Nəsimi'));
  });

  // Seen on the emulator (2026-12-02): with no GPS fix the position request never settles; the form stayed on "locating".
  it('no GPS fix: the remembered address opens the form after START_LOCATION_WAIT_MS instead of waiting forever', async () => {
    const Location = require('expo-location') as { getLastKnownPositionAsync: jest.Mock; getCurrentPositionAsync: jest.Mock };
    Location.getLastKnownPositionAsync.mockResolvedValueOnce(null);
    Location.getCurrentPositionAsync.mockReturnValueOnce(new Promise(() => undefined));
    secureStore().set(LAST_ADDRESS_KEY, stored());
    const api = signedInCustomer({ extra: [on('GET', '/geo/reverse', () => ok(GEO))] });
    await openForm();
    await flush(10);
    expect(screen.getByTestId('request-address-text').props.children).not.toBe('Füzuli küç. 12, Nəsimi');
    await flush(START_LOCATION_WAIT_MS);
    await waitFor(() => expect(screen.getByTestId('request-address-text').props.children).toBe('Füzuli küç. 12, Nəsimi'));
    expect(screen.getByText('giriş 2, mənzil 7')).toBeTruthy();
    expect(api.find('GET', '/geo/reverse')).toHaveLength(0);
  });

  it("another account's remembered address is never shown", async () => {
    secureStore().set(LAST_ADDRESS_KEY, stored({}, 'someone-else'));
    signedInCustomer({ extra: [on('GET', '/geo/reverse', () => ok(GEO))] });
    await openForm();
    await waitFor(() => expect(screen.getByTestId('request-address-text').props.children).toBe('Atatürk pr. 45, Bakı'));
    expect(screen.queryByText('Füzuli küç. 12, Nəsimi')).toBeNull();
  });

  it('logout forgets the remembered address', async () => {
    secureStore().set(LAST_ADDRESS_KEY, stored());
    signedInCustomer({ extra: [on('POST', '/auth/logout', () => ok({ ok: true }))] });
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    await waitFor(() => expect(screen.getByTestId('logout')).toBeTruthy());
    expect(secureStore().has(LAST_ADDRESS_KEY)).toBe(true);
    await fireEvent.press(screen.getByTestId('logout'));
    await waitFor(() => expect(secureStore().has('tf.refreshToken')).toBe(false));
    await waitFor(() => expect(secureStore().has(LAST_ADDRESS_KEY)).toBe(false));
  });
});
