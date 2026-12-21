import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api } from '@tezfiks/shared';
import { createTestApp, type TestApp } from '../helpers/app';
import { createCustomer } from '../helpers/factories';
import { ENV, loadEnv, type Env } from '../../src/config/env';
import { Clock } from '../../src/infra/clock';
import { nearestBakuDistrict } from '../../src/modules/geo/baku-districts';
import { GEO_FETCH, GeoService } from '../../src/modules/geo/geo.service';
import { createFakeFetch, jsonResponse } from './helpers';

/** Address search via Mapbox Search Box when the server has no Google key (MAPBOX_SEARCH_TOKEN). */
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
    // TZ-013 (QA 1.0.0): streets and addresses come before places, and for az the English "Baku" / "Azerbaijan" of
    // the place text are written in Azerbaijani. This expectation changed with that fix.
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
    // Search Box has no Azerbaijani: no language for az (it answers with the local names).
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
    // TZ-013 (QA 1.0.0): for az the English city and country names are written in Azerbaijani.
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

  it('reverse geocoding stays on the district table: Mapbox has no Baku street data', async () => {
    const out = await t.client(token).call(api.geo.reverse, { query: { lat: 40.4093, lng: 49.8671 } });
    expect(out.source).toBe('fallback');
    expect(fake.calls).toHaveLength(0);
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
});
