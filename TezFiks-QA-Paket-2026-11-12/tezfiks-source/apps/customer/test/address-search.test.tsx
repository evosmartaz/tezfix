import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import path from 'node:path';
import { boundsForRegion } from '@tezfiks/mobile';
import { IDS, detail } from './fixtures';
import { fail, flush, mapSettledAt, ok, on, resetApp, signedInCustomer } from './screen-helpers';

const APP_DIR = path.join(__dirname, '..', 'src', 'app');
const GEO = { lat: 40.4093, lng: 49.8671, formatted: 'Atatürk pr. 45, Bakı', placeId: null, district: 'Nərimanov', street: 'Atatürk pr.', building: '45', source: 'fallback' };
const SUGGESTIONS = {
  items: [
    { placeId: 'p-nizami-10', primary: 'Nizami küçəsi 10', secondary: 'Bakı, Azərbaycan' },
    { placeId: 'p-nizami-park', primary: 'Nizami parkı', secondary: null },
  ],
  source: 'google',
};
const PLACE = { lat: 40.3777, lng: 49.8445, formatted: 'Nizami küç. 10, Bakı', placeId: 'p-nizami-10', district: 'Səbail', street: 'Nizami küç.', building: '10', source: 'google' };
const SAVED = {
  id: '00000000-0000-4000-8000-0000000000a1',
  label: 'Ev',
  isSite: false,
  createdAt: '2026-10-20T10:00:00.000Z',
  lat: 40.39,
  lng: 49.85,
  formatted: 'Füzuli küç. 5, Bakı',
  placeId: null,
  district: 'Nəsimi',
  street: 'Füzuli küç.',
  building: '5',
  block: null,
  entrance: '2',
  floor: null,
  apartment: '7',
  intercom: null,
  note: null,
};

async function openSearch() {
  await renderRouter(APP_DIR, { initialUrl: `/request/new?categoryId=${IDS.plumbing}` });
  await waitFor(() => expect(screen.getByTestId('create-request-screen')).toBeTruthy());
  await waitFor(() => expect(screen.getByTestId('request-address-text').props.children).toBe('Atatürk pr. 45, Bakı'));
  await fireEvent.press(screen.getByTestId('request-address'));
  await waitFor(() => expect(screen.getByTestId('address-picker')).toBeTruthy());
  await fireEvent.press(screen.getByTestId('address-current'));
  expect(screen.getByTestId('address-search')).toBeTruthy();
}

const camera = () => jest.requireMock('@maplibre/maplibre-react-native').mapCamera as { fitBounds: jest.Mock; easeTo: jest.Mock };

describe('address search in the address picker (ride-hailing style)', () => {
  beforeEach(() => {
    resetApp();
    camera().fitBounds.mockClear();
  });

  it('typing lists suggestions near the pin; picking one moves the pin there with its address, without reverse geocoding', async () => {
    const api = signedInCustomer({
      extra: [
        on('GET', '/geo/reverse', () => ok(GEO)),
        on('GET', '/geo/autocomplete', () => ok(SUGGESTIONS)),
        on('GET', '/geo/place/:placeId', () => ok(PLACE)),
        on('POST', '/requests', () => ok(detail())),
        on('GET', '/requests/:id', () => ok(detail())),
      ],
    });
    await openSearch();

    await fireEvent.changeText(screen.getByTestId('address-search-input'), 'Nizami 10');
    // Waits for typing to pause.
    expect(api.find('GET', '/geo/autocomplete')).toHaveLength(0);
    await waitFor(() => expect(screen.getByTestId('address-search-item-p-nizami-10')).toBeTruthy());
    expect(screen.getByText('Bakı, Azərbaycan')).toBeTruthy();
    expect(screen.getByText('Nizami parkı')).toBeTruthy();
    const [ac] = api.find('GET', '/geo/autocomplete');
    expect(ac.query).toMatchObject({ q: 'Nizami 10', lat: '40.4093', lng: '49.8671' });
    expect(ac.query.sessionToken.length).toBeGreaterThanOrEqual(8);

    const reverseCalls = api.find('GET', '/geo/reverse').length;
    await fireEvent.press(screen.getByTestId('address-search-item-p-nizami-10'));
    await waitFor(() => expect(screen.queryByTestId('address-search')).toBeNull());
    const [place] = api.find('GET', '/geo/place/p-nizami-10');
    // One Places session for the typing and the place lookup.
    expect(place.query.sessionToken).toBe(ac.query.sessionToken);
    // The street and building reach the request body (checked at the end); the map step shows the address card only.
    expect(screen.getByTestId('address-current-text').props.children).toBe('Nizami küç. 10, Bakı');
    expect(camera().fitBounds).toHaveBeenLastCalledWith(
      boundsForRegion({ latitude: 40.3777, longitude: 49.8445, latitudeDelta: 0.01, longitudeDelta: 0.01 }),
      { duration: 400 },
    );

    // The map settles on the place: same pin, so no reverse geocoding overwrites the place address.
    await fireEvent(screen.getByTestId('tf-map'), 'regionDidChange', mapSettledAt(40.3777, 49.8445));
    await flush(1000);
    expect(api.find('GET', '/geo/reverse')).toHaveLength(reverseCalls);

    await fireEvent.press(screen.getByTestId('address-confirm'));
    await waitFor(() => expect(screen.getByTestId('request-address-text').props.children).toBe('Nizami küç. 10, Bakı'));
    await fireEvent.changeText(screen.getByTestId('request-description'), 'Kran damcılayır');
    await fireEvent.press(screen.getByTestId('request-submit'));
    await waitFor(() => expect(api.find('POST', '/requests')).toHaveLength(1));
    expect(api.find('POST', '/requests')[0].body).toMatchObject({
      address: { lat: 40.3777, lng: 49.8445, formatted: 'Nizami küç. 10, Bakı', placeId: 'p-nizami-10', district: 'Səbail', street: 'Nizami küç.', building: '10' },
    });
  });

  it('a Mapbox place without a street (a mall) becomes the address at once, with no street confirm step', async () => {
    const mall = { lat: 40.3791, lng: 49.8469, formatted: '28 Mall, Baku, AZ1014, Azerbaijan', placeId: 'mapbox:mall-28', district: 'Nəsimi rayonu', street: null, building: null, source: 'mapbox' };
    signedInCustomer({
      extra: [
        on('GET', '/geo/reverse', () => ok(GEO)),
        on('GET', '/geo/autocomplete', () => ok({ items: [{ placeId: 'mapbox:mall-28', primary: '28 Mall', secondary: 'Baku, AZ1014, Azerbaijan' }], source: 'mapbox' })),
        on('GET', '/geo/place/:placeId', () => ok(mall)),
      ],
    });
    await openSearch();
    await fireEvent.changeText(screen.getByTestId('address-search-input'), '28 Mall');
    await waitFor(() => expect(screen.getByTestId('address-search-item-mapbox:mall-28')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('address-search-item-mapbox:mall-28'));
    await waitFor(() => expect(screen.queryByTestId('address-search')).toBeNull());
    expect(screen.getByTestId('address-current-text').props.children).toBe('28 Mall, Baku, AZ1014, Azerbaijan');

    await fireEvent.press(screen.getByTestId('address-confirm'));
    // No "Ünvanı təsdiqləyin" step: the picker closes with the mall as the address.
    await waitFor(() => expect(screen.getByTestId('request-address-text').props.children).toBe('28 Mall, Baku, AZ1014, Azerbaijan'));
    expect(screen.queryByTestId('request-address-confirm')).toBeNull();
  });

  it('an empty query lists the saved addresses; without address search on the server it says so and the map stays usable', async () => {
    const api = signedInCustomer({
      extra: [
        on('GET', '/customer/addresses', () => ok({ items: [SAVED] })),
        on('GET', '/geo/reverse', () => ok(GEO)),
        on('GET', '/geo/autocomplete', () => ok({ items: [], source: 'fallback' })),
      ],
    });
    await openSearch();
    await waitFor(() => expect(screen.getByTestId(`address-search-saved-${SAVED.id}`)).toBeTruthy());

    // One character does not search.
    await fireEvent.changeText(screen.getByTestId('address-search-input'), 'N');
    await flush(1000);
    expect(api.find('GET', '/geo/autocomplete')).toHaveLength(0);
    expect(screen.getByTestId(`address-search-saved-${SAVED.id}`)).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('address-search-input'), 'Nizami');
    await waitFor(() => expect(screen.getByTestId('address-search-unavailable')).toBeTruthy());
    expect(screen.getByText('Ünvan axtarışı hazırda işləmir. Ünvanı xəritədə seçin.')).toBeTruthy();

    // "Xəritədə seçin" goes back to the map.
    await fireEvent.press(screen.getByTestId('address-search-on-map'));
    expect(screen.queryByTestId('address-search')).toBeNull();
    expect(screen.getByTestId('address-picker')).toBeTruthy();

    // A saved address from the search screen fills the pin and the flat details.
    await fireEvent.press(screen.getByTestId('address-current'));
    await fireEvent.press(screen.getByTestId(`address-search-saved-${SAVED.id}`));
    expect(screen.queryByTestId('address-search')).toBeNull();
    expect(screen.getByTestId('address-current-text').props.children).toBe('Füzuli küç. 5, Bakı');
    // QA 1.0.0 DT-01 (2026-12-11): the picker has no flat field any more, so the saved flat details are checked where
    // they are still shown, under the address on the order form.
    expect(screen.queryByTestId('address-apartment')).toBeNull();
    await fireEvent.press(screen.getByTestId('address-confirm'));
    await waitFor(() => expect(screen.getByTestId('request-address-text').props.children).toBe('Füzuli küç. 5, Bakı'));
    expect(screen.getByText('giriş 2, mənzil 7')).toBeTruthy();
  });

  it('a failed search offers a retry, a failed place keeps the search open, and Android back closes only the search', async () => {
    let failSearch = true;
    signedInCustomer({
      extra: [
        on('GET', '/geo/reverse', () => ok(GEO)),
        on('GET', '/geo/autocomplete', () => (failSearch ? fail(503, 'INTERNAL') : ok(SUGGESTIONS))),
        on('GET', '/geo/place/:placeId', () => fail(404, 'NOT_FOUND')),
      ],
    });
    await openSearch();
    await fireEvent.changeText(screen.getByTestId('address-search-input'), 'Nizami');
    await waitFor(() => expect(screen.getByTestId('address-search-error')).toBeTruthy());

    failSearch = false;
    await fireEvent.press(screen.getByTestId('address-search-retry'));
    await waitFor(() => expect(screen.getByTestId('address-search-item-p-nizami-park')).toBeTruthy());

    await fireEvent.press(screen.getByTestId('address-search-item-p-nizami-park'));
    await waitFor(() => expect(screen.getByTestId('address-search-place-error')).toBeTruthy());
    expect(screen.getByTestId('address-search')).toBeTruthy();
    expect(screen.getByTestId('address-current-text').props.children).toBe('Atatürk pr. 45, Bakı');

    // Android back.
    await fireEvent(screen.getByTestId('address-picker-modal'), 'requestClose');
    expect(screen.queryByTestId('address-search')).toBeNull();
    expect(screen.getByTestId('address-picker')).toBeTruthy();
  });

  it('a tap on the map says "finding the address" at once and blocks confirm until the new address is known', async () => {
    signedInCustomer({
      extra: [
        on('GET', '/geo/reverse', (c) =>
          ok({ ...GEO, lat: Number(c.query.lat), lng: Number(c.query.lng), formatted: 'Şəhriyar küç. 7, Xətai', district: 'Xətai', street: 'Şəhriyar küç.', building: '7' }),
        ),
      ],
    });
    // The form pins the device position first; its reverse geocode gives "Şəhriyar küç. 7" too, so wait on the picker text.
    await renderRouter(APP_DIR, { initialUrl: `/request/new?categoryId=${IDS.plumbing}` });
    await waitFor(() => expect(screen.getByTestId('request-address-text').props.children).toBe('Şəhriyar küç. 7, Xətai'));
    await fireEvent.press(screen.getByTestId('request-address'));
    await waitFor(() => expect(screen.getByTestId('address-picker')).toBeTruthy());

    await fireEvent(screen.getByTestId('tf-map'), 'press', { nativeEvent: { lngLat: [49.9002, 40.3801], point: [180, 320] } });
    expect(screen.getByText('Ünvan müəyyən edilir...')).toBeTruthy();
    expect(screen.getByTestId('address-confirm')).toBeDisabled();
    await waitFor(() => expect(screen.queryByText('Ünvan müəyyən edilir...')).toBeNull(), { timeout: 3000 });
    expect(screen.getByTestId('address-confirm')).not.toBeDisabled();
  });
});
