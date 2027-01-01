import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api } from '@tezfiks/shared';
import { createTestApp, type TestApp } from '../helpers/app';
import { createCustomer } from '../helpers/factories';
import { ENV, loadEnv, type Env } from '../../src/config/env';
import { Clock } from '../../src/infra/clock';
import { nearestBakuDistrict } from '../../src/modules/geo/baku-districts';
import { GEO_FETCH, GeoService } from '../../src/modules/geo/geo.service';
import { createFakeFetch, jsonResponse } from './helpers';

/** Address search and reverse geocoding via Mapbox Search Box when the server has no Google key (MAPBOX_SEARCH_TOKEN). */
const TOKEN = 'pk.test-mapbox-token';
const fake = createFakeFetch();
let t: TestApp;
let token: string;

beforeAll(async () => {
  t = await createTestApp((b) =>
    b
      .overrideProvider(ENV)
      .useValue({ ...loadEnv(), GOOGLE_MAPS_SERVER_KEY: undefined, MAPBOX_SEARCH_TOKEN: TOKEN })
      .overrideProvider(GEO_FETCH)
      .useValue(fake.fn),
  );
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  fake.reset();
  token = (await createCustomer(t)).token;
});

const suggestOk = {
  suggestions: [
    { mapbox_id: 'dXJuOm1ieHBvaTox', name: '28 Mall', feature_type: 'poi', place_formatted: 'Baku, AZ1014, Azerbaijan' },
    { mapbox_id: 'street-1', name: 'Nizami Street', feature_type: 'street', place_formatted: 'Baku, AZ1001, Azerbaijan' },
    { mapbox_id: 'addr-1', name: 'Nizami küçəsi 25', feature_type: 'address', full_address: 'Nizami küçəsi 25, Bakı' },
    // Not single points, or unusable: dropped.
    { mapbox_id: 'cat-1', name: 'Restaurants', feature_type: 'category' },
    { mapbox_id: 'country-1', name: 'Azerbaijan', feature_type: 'country' },
    { name: 'No id', feature_type: 'poi' },
    { mapbox_id: 'blank', name: '  ', feature_type: 'poi' },
  ],
};

describe('address search via Mapbox Search Box', () => {
  it('asks Search Box in Azerbaijan near the pin with the session token and maps the suggestions to "mapbox:" ids', async () => {
    fake.respond(() => jsonResponse(suggestOk));
    const out = await t.client(token, 'az').call(api.geo.autocomplete, { query: { q: 'Gənclik', sessionToken: 'sess-token-123', lat: 40.4, lng: 49.85 } });
    // TZ-013: the street and the address go before the business, and the Azerbaijani app gets Azerbaijani place names.
    expect(out).toEqual({
      items: [
        { placeId: 'mapbox:street-1', primary: 'Nizami Street', secondary: 'Bakı, AZ1001, Azərbaycan' },
        { placeId: 'mapbox:addr-1', primary: 'Nizami küçəsi 25', secondary: 'Nizami küçəsi 25, Bakı' },
        { placeId: 'mapbox:dXJuOm1ieHBvaTox', primary: '28 Mall', secondary: 'Bakı, AZ1014, Azərbaycan' },
      ],
      source: 'mapbox',
    });
    expect(fake.calls).toHaveLength(1);
    const call = fake.calls[0]!;
    const url = new URL(call.url);
    expect(`${url.origin}${url.pathname}`).toBe('https://api.mapbox.com/search/searchbox/v1/suggest');
    // Search Box has no Azerbaijani (language=az is refused with HTTP 400): no language for az, the answer is in English.
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: 'Gənclik',
      country: 'az',
      proximity: '49.85,40.4',
      origin: '49.85,40.4',
      limit: '8',
      session_token: 'sess-token-123',
      access_token: TOKEN,
    });
    expect(call.method).toBe('GET');
    expect(call.signal).toBeInstanceOf(AbortSignal);
  });

  it('sends ru/en as the language and biases to the Baku centre without a pin', async () => {
    fake.respond(() => jsonResponse({ suggestions: [] }));
    const out = await t.client(token, 'ru').call(api.geo.autocomplete, { query: { q: 'Нариманов', sessionToken: 'sess-token-123' } });
    expect(out).toEqual({ items: [], source: 'mapbox' });
    const url = new URL(fake.calls[0]!.url);
    expect(url.searchParams.get('language')).toBe('ru');
    expect(url.searchParams.get('proximity')).toBe('49.8531,40.3777');
    await t.client(token, 'en').call(api.geo.autocomplete, { query: { q: 'Narimanov', sessionToken: 'sess-token-123' } });
    expect(new URL(fake.calls[1]!.url).searchParams.get('language')).toBe('en');
  });

  it('lists places within 30 km of the pin before far ones ("Nizami" the village 106 km away goes last)', async () => {
    fake.respond(() =>
      jsonResponse({
        suggestions: [
          { mapbox_id: 'village', name: 'Nizami', feature_type: 'place', place_formatted: 'Sabirabad, Azerbaijan', distance: 106_169 },
          { mapbox_id: 'metro', name: 'Nizami', feature_type: 'poi', place_formatted: 'Baku, AZ1009, Azerbaijan', distance: 1_448 },
          { mapbox_id: 'ganja', name: 'Nizami Street', feature_type: 'street', place_formatted: 'Ganja, Azerbaijan', distance: 300_000 },
          { mapbox_id: 'street', name: 'Nizami St', feature_type: 'poi', place_formatted: 'AZ 1005, Azerbaijan', distance: 1_092 },
          { mapbox_id: 'nodist', name: 'Nizami Cinema', feature_type: 'poi', place_formatted: 'Baku, 1001, Azerbaijan' },
        ],
      }),
    );
    const out = await t.client(token, 'az').call(api.geo.autocomplete, { query: { q: 'Nizami', sessionToken: 'sess-token-123', lat: 40.3791, lng: 49.8469 } });
    expect(out.items.map((i) => i.placeId)).toEqual(['mapbox:metro', 'mapbox:street', 'mapbox:nodist', 'mapbox:village', 'mapbox:ganja']);
  });

  it('nearby addresses and streets go before businesses and areas, each kind in the order Mapbox sent (TZ-013)', async () => {
    fake.respond(() =>
      jsonResponse({
        suggestions: [
          { mapbox_id: 'salon', name: 'Nizami Küçəsi Masaj Salonu', feature_type: 'poi', place_formatted: 'Baku, 1065, Azerbaijan', distance: 2_048 },
          { mapbox_id: 'street', name: 'Nizami küçəsi', feature_type: 'street', place_formatted: 'Baku, Azerbaijan', distance: 1_408 },
          { mapbox_id: 'cafe', name: 'Özsüt Nizami küçəsi', feature_type: 'poi', place_formatted: 'Baku, 1005, Azerbaijan' },
          { mapbox_id: 'area', name: 'Nizami', feature_type: 'neighborhood', place_formatted: 'Baku, Azerbaijan', distance: 9_000 },
          { mapbox_id: 'house', name: 'Nizami küçəsi 25', feature_type: 'address', place_formatted: 'Baku, Azerbaijan', distance: 11_906 },
          { mapbox_id: 'far-street', name: 'Nizami küçəsi', feature_type: 'street', place_formatted: 'Ganja, Azerbaijan', distance: 296_712 },
          { mapbox_id: 'far-shop', name: 'Nizami kucesi', feature_type: 'poi', place_formatted: 'AZ2000, Azerbaijan', distance: 296_800 },
        ],
      }),
    );
    const out = await t.client(token, 'en').call(api.geo.autocomplete, { query: { q: 'Nizami kucesi', sessionToken: 'sess-token-123' } });
    expect(out.items.map((i) => i.placeId)).toEqual([
      'mapbox:street',
      'mapbox:house',
      'mapbox:salon',
      'mapbox:cafe',
      'mapbox:area',
      'mapbox:far-street',
      'mapbox:far-shop',
    ]);
  });

  it('Azerbaijani: the English place names of Search Box are put into Azerbaijani; ru and en stay as Mapbox sent them (TZ-013)', async () => {
    // Shapes of real answers (2026-12): without a language Search Box writes "Baku, 1005, Azerbaijan".
    const suggestions = [
      { mapbox_id: 'cafe', name: 'Özsüt Nizami küçəsi', feature_type: 'poi', place_formatted: 'Baku, 1005, Azerbaijan', full_address: '48 ул. Низами, Baku, 1005, Azerbaijan' },
      { mapbox_id: 'bazar', name: 'Bazarstore Sumqayıt 2', feature_type: 'poi', place_formatted: 'Sumgait, 5001, Azerbaijan' },
      { mapbox_id: 'ganja', name: 'Nizami kucesi', feature_type: 'poi', place_formatted: 'AZ2000, Azerbaijan', full_address: 'Ganja, AZ2000, Azerbaijan' },
      { mapbox_id: 'bare', name: 'Nizami küçəsi 25', feature_type: 'poi', place_formatted: 'Azerbaijan' },
      { mapbox_id: 'full', name: 'Gəncə Mall', feature_type: 'poi', full_address: 'H. Aliyev pr. 433, Ganja, Azerbaijan' },
      { mapbox_id: 'unknown', name: 'Qala', feature_type: 'poi', place_formatted: 'Qala, Azerbaijan' },
    ];
    fake.respond(() => jsonResponse({ suggestions }));
    const az = await t.client(token, 'az').call(api.geo.autocomplete, { query: { q: 'Nizami kucesi', sessionToken: 'sess-token-123' } });
    expect(az.items.map((i) => i.secondary)).toEqual([
      'Bakı, 1005, Azərbaycan',
      'Sumqayıt, 5001, Azərbaycan',
      'AZ2000, Azərbaycan',
      'Azərbaycan',
      'H. Aliyev pr. 433, Gəncə, Azərbaycan',
      'Qala, Azərbaycan',
    ]);
    // the names of the places themselves are never touched
    expect(az.items.map((i) => i.primary)).toEqual(suggestions.map((s) => s.name));
    expect(new URL(fake.calls[0]!.url).searchParams.has('language')).toBe(false);

    const en = await t.client(token, 'en').call(api.geo.autocomplete, { query: { q: 'Nizami kucesi', sessionToken: 'sess-token-123' } });
    expect(en.items.map((i) => i.secondary)).toEqual(suggestions.map((s) => s.place_formatted ?? s.full_address));
    fake.respond(() => jsonResponse({ suggestions: [{ mapbox_id: 'cafe', name: 'Özsüt Nizami küçəsi', feature_type: 'poi', place_formatted: 'Баку, 1005, Азербайджан' }] }));
    const ru = await t.client(token, 'ru').call(api.geo.autocomplete, { query: { q: 'Nizami kucesi', sessionToken: 'sess-token-123' } });
    expect(ru.items[0]!.secondary).toBe('Баку, 1005, Азербайджан');
  });

  it('answers "fallback" with no items when Mapbox fails, so the app says search is unavailable', async () => {
    fake.respond(() => jsonResponse({ message: 'Not Authorized - Invalid Token' }, 401));
    const out = await t.client(token).call(api.geo.autocomplete, { query: { q: 'Nərimanov', sessionToken: 'sess-token-123' } });
    expect(out).toEqual({ items: [], source: 'fallback' });
  });

  it('retrieves a place: coordinates, name + place text, capitalised street and number, district from the table', async () => {
    fake.respond(() =>
      jsonResponse({
        features: [
          {
            geometry: { coordinates: [49.84686, 40.37909] },
            properties: {
              mapbox_id: 'dXJuOm1ieHBvaTox',
              name: '28 Mall',
              feature_type: 'poi',
              place_formatted: 'Baku, AZ1014, Azerbaijan',
              full_address: '1014 15a, Baku, AZ1014, Azerbaijan',
              context: { address: { address_number: '4', street_name: 'azadliq ave' }, street: { name: 'azadliq ave' } },
            },
          },
        ],
      }),
    );
    const out = await t.client(token, 'en').call(api.geo.place, { params: { placeId: 'mapbox:dXJuOm1ieHBvaTox' }, query: { sessionToken: 'sess-token-123' } });
    expect(out).toEqual({
      lat: 40.37909,
      lng: 49.84686,
      formatted: '28 Mall, Baku, AZ1014, Azerbaijan',
      placeId: 'mapbox:dXJuOm1ieHBvaTox',
      district: nearestBakuDistrict({ lat: 40.37909, lng: 49.84686 })!.names.en,
      street: 'Azadliq Ave',
      building: '4',
      source: 'mapbox',
    });
    const url = new URL(fake.calls[0]!.url);
    expect(`${url.origin}${url.pathname}`).toBe('https://api.mapbox.com/search/searchbox/v1/retrieve/dXJuOm1ieHBvaTox');
    expect(Object.fromEntries(url.searchParams)).toEqual({ session_token: 'sess-token-123', access_token: TOKEN, language: 'en' });
  });

  it('a street keeps its own name, and a lookup without a session token gets a fresh one', async () => {
    fake.respond(() =>
      jsonResponse({
        features: [
          {
            geometry: { coordinates: [49.8465, 40.3747] },
            properties: { name: 'Nizami Street', feature_type: 'street', place_formatted: 'Baku, AZ1001, Azerbaijan', context: { street: { name: 'nizami st' } } },
          },
        ],
      }),
    );
    const out = await t.client(token, 'az').call(api.geo.place, { params: { placeId: 'mapbox:street-1' } });
    // TZ-013: for Azerbaijani the English "Baku, ..., Azerbaijan" of Search Box is put into Azerbaijani.
    expect(out).toMatchObject({ formatted: 'Nizami Street, Bakı, AZ1001, Azərbaycan', placeId: 'mapbox:street-1', street: 'Nizami Street', building: null, source: 'mapbox' });
    const url = new URL(fake.calls[0]!.url);
    expect(url.searchParams.get('session_token')).toMatch(/^[0-9a-f-]{36}$/);
    expect(url.searchParams.has('language')).toBe(false);
  });

  it('NOT_FOUND when Mapbox fails or has no coordinates; the id is encoded in the path', async () => {
    fake.respond(() => jsonResponse({ message: 'Not Found' }, 404));
    await expect(t.client(token).call(api.geo.place, { params: { placeId: 'mapbox:a/b?x=1' } })).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
    expect(new URL(fake.calls[0]!.url).pathname).toBe('/search/searchbox/v1/retrieve/a%2Fb%3Fx%3D1');
    fake.respond(() => jsonResponse({ features: [{ properties: { name: 'x' } }] }));
    await expect(t.client(token).call(api.geo.place, { params: { placeId: 'mapbox:nocoords' } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

});

/**
 * TZ-008. Mapbox has no street or address features in Azerbaijan (checked 2026-12): a reverse lookup answers with the
 * businesses around the pin, each with the street it gave as its address. The fixtures follow real answers.
 */
describe('reverse geocoding via Mapbox Search Box when there is no Google key', () => {
  /** A business `metresNorth` of the pin, as Search Box reverse sends it. */
  function placeNear(pin: { lat: number; lng: number }, metresNorth: number, name: string, context: Record<string, unknown> = {}, city = 'Baku') {
    return {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [pin.lng, pin.lat + metresNorth / 111_195] },
      properties: { mapbox_id: `id-${name}`, name, feature_type: 'poi', context: { country: { name: 'Azerbaijan' }, place: { name: city }, ...context } },
    };
  }
  const onStreet = (street: string, number?: string) => ({
    street: { name: street },
    ...(number ? { address: { address_number: number, street_name: street, name: `${number} ${street}` } } : {}),
  });
  const reverse = (pin: { lat: number; lng: number }, locale: 'az' | 'ru' | 'en' = 'az') => t.client(token, locale).call(api.geo.reverse, { query: pin });
  const fallbackOf = (pin: { lat: number; lng: number }, locale: 'az' | 'ru' | 'en' = 'az') => ({
    ...pin,
    formatted: `${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)}`,
    placeId: null,
    district: nearestBakuDistrict(pin)?.names[locale] ?? null,
    street: null,
    building: null,
    source: 'fallback',
  });

  const NIZAMI = { lat: 40.3747, lng: 49.8465 };
  const YASAMAL = { lat: 40.3869, lng: 49.8098 };
  const GANJA = { lat: 40.6828, lng: 46.3606 };

  it('asks Search Box for the places at the pin and answers with their street, the house number and the district', async () => {
    fake.respond(() =>
      jsonResponse({
        type: 'FeatureCollection',
        features: [
          placeNear(NIZAMI, 2, 'Mono Market', onStreet('Nizami Kucesi')),
          placeNear(NIZAMI, 3, 'Pro-Xid', onStreet('Nizami St', '103-14')),
          placeNear(NIZAMI, 3, 'Bubble cup', onStreet('Nizami St')),
          placeNear(NIZAMI, 4, 'Modern Luxury in Nizami Street'),
        ],
      }),
    );
    const out = await reverse(NIZAMI, 'ru');
    expect(out).toEqual({
      lat: 40.3747,
      lng: 49.8465,
      formatted: 'Nizami St 103-14, Сабаильский район',
      placeId: null,
      district: 'Сабаильский район',
      street: 'Nizami St',
      building: '103-14',
      source: 'mapbox',
    });
    expect(fake.calls).toHaveLength(1);
    const call = fake.calls[0]!;
    const url = new URL(call.url);
    expect(`${url.origin}${url.pathname}`).toBe('https://api.mapbox.com/search/searchbox/v1/reverse');
    expect(Object.fromEntries(url.searchParams)).toEqual({ longitude: '49.8465', latitude: '40.3747', limit: '10', language: 'ru', access_token: TOKEN });
    expect(call.method).toBe('GET');
    expect(call.signal).toBeInstanceOf(AbortSignal);
  });

  it('Azerbaijani: no language is sent (Search Box answers language=az with nothing); the district comes from the table', async () => {
    fake.respond(() =>
      jsonResponse({
        features: [
          placeNear(YASAMAL, 44, 'Wentto Electronics Əsas Ofis', onStreet('Zahid Xəlilov', '65')),
          // a postcode in the street field, as some businesses have it
          placeNear(YASAMAL, 47, 'Greenlight Media', onStreet('Az1141', '99')),
          placeNear(YASAMAL, 70, 'Lake View Apartment'),
          placeNear(YASAMAL, 78, 'Kadi Estetik Merkezi', onStreet('Zahid Xəlilov Küçəsi', '206a')),
          placeNear(YASAMAL, -78, 'Lake Palace Hotel', onStreet('Zahid Xəlilov Küçəsi', '63a')),
          placeNear(YASAMAL, -89, "Ronaldo Macdonald's", onStreet('Akim Abbasov St', '119')),
        ],
      }),
    );
    const out = await reverse(YASAMAL, 'az');
    // The street most of the places name, in its most common spelling; no house number: the nearest place is 44 m away.
    expect(out).toEqual({
      ...YASAMAL,
      formatted: 'Zahid Xəlilov Küçəsi, Yasamal rayonu',
      placeId: null,
      district: 'Yasamal rayonu',
      street: 'Zahid Xəlilov Küçəsi',
      building: null,
      source: 'mapbox',
    });
    const params = new URL(fake.calls[0]!.url).searchParams;
    expect(params.has('language')).toBe(false);
    expect(params.get('limit')).toBe('10');
  });

  it('a street that only one place names counts when the place is within 50 m; lower-case names are capitalised', async () => {
    fake.respond(() => jsonResponse({ features: [placeNear(NIZAMI, 29, '28 Mall', onStreet('azadliq ave', '15a')), placeNear(NIZAMI, 60, 'Kafe')] }));
    expect(await reverse(NIZAMI, 'en')).toMatchObject({ source: 'mapbox', street: 'Azadliq Ave', building: '15a', formatted: 'Azadliq Ave 15a, Sabail district' });

    fake.respond(() => jsonResponse({ features: [placeNear(NIZAMI, 84, 'Kurs', onStreet('5-ci Döngə'))] }));
    expect(await reverse(NIZAMI)).toEqual(fallbackOf(NIZAMI));
  });

  it('places further than 100 m from the pin say nothing about its street', async () => {
    fake.respond(() =>
      jsonResponse({ features: [placeNear(NIZAMI, 150, 'Araz Market', onStreet('Füzuli küçəsi', '12')), placeNear(NIZAMI, -160, 'Aptek', onStreet('Füzuli küçəsi', '14'))] }),
    );
    expect(await reverse(NIZAMI)).toEqual(fallbackOf(NIZAMI));
    // two places inside the radius agree: enough even when neither is next to the pin
    fake.respond(() =>
      jsonResponse({ features: [placeNear(NIZAMI, 70, 'Araz Market', onStreet('Füzuli küçəsi', '12')), placeNear(NIZAMI, -90, 'Aptek', onStreet('Fuzuli St', '14'))] }),
    );
    expect(await reverse(NIZAMI)).toMatchObject({ source: 'mapbox', street: 'Füzuli küçəsi', building: null, formatted: 'Füzuli küçəsi, Səbail rayonu' });
  });

  it('streets named after a date keep their number: "54 28" + "May St" is house 54 on 28 May St', async () => {
    const center = { lat: 40.3777, lng: 49.8531 };
    fake.respond(() =>
      jsonResponse({
        features: [
          placeNear(center, 14, 'Апартаменты на Пушкина'),
          placeNear(center, 29, 'Notebooks.az', { street: { name: 'May St' }, address: { address_number: '54 28', street_name: 'May St', name: '54 28 May St' } }),
        ],
      }),
    );
    expect(await reverse(center)).toMatchObject({ source: 'mapbox', street: '28 May St', building: '54', formatted: '28 May St 54, Səbail rayonu' });
  });

  it('outside Baku the city stands in for the district, in Azerbaijani for the Azerbaijani app', async () => {
    const features = (city: string) => [
      placeNear(GANJA, 14, 'Nagi Bey Seyxzamanovun Ev Muzeyi', {}, city),
      placeNear(GANJA, 77, 'Elgün Telecom', onStreet('Nizami Ganjavi St', '50'), city),
      placeNear(GANJA, -84, 'Backmoney.pro', onStreet('Nizami Ganjavi St', '50'), city),
    ];
    fake.respond(() => jsonResponse({ features: features('Ganja') }));
    expect(await reverse(GANJA, 'az')).toEqual({
      ...GANJA,
      formatted: 'Nizami Ganjavi St, Gəncə',
      placeId: null,
      district: null,
      street: 'Nizami Ganjavi St',
      building: null,
      source: 'mapbox',
    });
    expect((await reverse(GANJA, 'en')).formatted).toBe('Nizami Ganjavi St, Ganja');
    fake.respond(() => jsonResponse({ features: features('Гянджа') }));
    expect((await reverse(GANJA, 'ru')).formatted).toBe('Nizami Ganjavi St, Гянджа');
  });

  it('uses street and address features where Mapbox has them', async () => {
    fake.respond(() =>
      jsonResponse({
        features: [
          {
            geometry: { coordinates: [NIZAMI.lng, NIZAMI.lat + 6 / 111_195] },
            properties: {
              mapbox_id: 'addr',
              name: '25 Nizami küçəsi',
              feature_type: 'address',
              context: { place: { name: 'Baku' }, address: { address_number: '25', street_name: 'Nizami küçəsi' } },
            },
          },
          { geometry: { coordinates: [NIZAMI.lng, NIZAMI.lat + 9 / 111_195] }, properties: { mapbox_id: 'st', name: 'Nizami küçəsi', feature_type: 'street', context: { place: { name: 'Baku' } } } },
        ],
      }),
    );
    expect(await reverse(NIZAMI)).toMatchObject({ source: 'mapbox', street: 'Nizami küçəsi', building: '25', formatted: 'Nizami küçəsi 25, Səbail rayonu' });
  });

  it('falls back to the coordinates and the district when Mapbox knows no street, fails or answers nonsense', async () => {
    const answers: Array<() => Response | Promise<Response>> = [
      () => jsonResponse({ type: 'FeatureCollection', features: [] }, 206),
      () => jsonResponse({ features: [placeNear(NIZAMI, 5, 'Kafe'), { properties: { name: 'no coordinates', context: onStreet('Nizami St') } }] }),
      () => jsonResponse({ features: [placeNear(NIZAMI, 5, 'Melek cake house', onStreet('M/st')), placeNear(NIZAMI, 6, 'Ofis', onStreet('1005'))] }),
      () => jsonResponse({}),
      () => jsonResponse({ message: 'Not Authorized - Invalid Token' }, 401),
      () => {
        throw new TypeError('fetch failed');
      },
      () => new Response('not json', { status: 200 }),
    ];
    for (const answer of answers) {
      fake.respond(answer);
      expect(await reverse(NIZAMI)).toEqual(fallbackOf(NIZAMI));
    }
    expect(fake.calls).toHaveLength(answers.length);
  });
});

describe('address search provider choice', () => {
  it('Google wins when both are configured; with neither the search is "fallback" and places are NOT_FOUND', async () => {
    const clock = t.app.get(Clock);
    const both = new GeoService({ ...loadEnv(), GOOGLE_MAPS_SERVER_KEY: 'g-key', MAPBOX_SEARCH_TOKEN: TOKEN } as Env, fake.fn, clock);
    fake.respond(() => jsonResponse({ suggestions: [] }));
    await both.autocomplete('Nizami', 'sess-token-123', null, 'az');
    expect(fake.calls[0]!.url).toBe('https://places.googleapis.com/v1/places:autocomplete');

    fake.reset();
    const none = new GeoService({ ...loadEnv(), GOOGLE_MAPS_SERVER_KEY: undefined, MAPBOX_SEARCH_TOKEN: undefined } as Env, fake.fn, clock);
    expect(await none.autocomplete('Nizami', 'sess-token-123', null, 'az')).toEqual({ items: [], source: 'fallback' });
    await expect(none.place('mapbox:x', null, 'az')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(fake.calls).toHaveLength(0);
  });

  it('reverse: Google wins when both are configured and Mapbox is not asked after it; with neither nothing is asked', async () => {
    const clock = t.app.get(Clock);
    const both = new GeoService({ ...loadEnv(), GOOGLE_MAPS_SERVER_KEY: 'g-key', MAPBOX_SEARCH_TOKEN: TOKEN } as Env, fake.fn, clock);
    fake.respond(() => jsonResponse({ status: 'ZERO_RESULTS', results: [] }));
    expect((await both.reverse(40.3747, 49.8465, 'az')).source).toBe('fallback');
    expect(fake.calls.map((c) => new URL(c.url).host)).toEqual(['maps.googleapis.com']);

    fake.reset();
    const none = new GeoService({ ...loadEnv(), GOOGLE_MAPS_SERVER_KEY: undefined, MAPBOX_SEARCH_TOKEN: undefined } as Env, fake.fn, clock);
    expect(await none.reverse(40.3747, 49.8465, 'az')).toMatchObject({ source: 'fallback', formatted: '40.37470, 49.84650', street: null });
    expect(fake.calls).toHaveLength(0);
  });
});
