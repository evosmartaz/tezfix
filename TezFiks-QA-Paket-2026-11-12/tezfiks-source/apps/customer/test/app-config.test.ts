import type { ExpoConfig } from 'expo/config';

type PluginEntry = string | [string, Record<string, unknown>];

function load(env: Record<string, string | undefined> = {}): ExpoConfig {
  const saved = { ...process.env };
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    let cfg!: ExpoConfig;
    jest.isolateModules(() => {
      const mod = require('../app.config');
      cfg = (mod.default ?? mod)({ config: {}, projectRoot: __dirname, staticConfigPath: null, packageJsonPath: null });
    });
    return cfg;
  } finally {
    process.env = saved;
  }
}

function plugin(cfg: ExpoConfig, name: string): Record<string, unknown> | true | undefined {
  for (const p of (cfg.plugins ?? []) as PluginEntry[]) {
    if (p === name) return true;
    if (Array.isArray(p) && p[0] === name) return p[1];
  }
  return undefined;
}

describe('customer app.config', () => {
  it('identifies the customer app', () => {
    const cfg = load({ EXPO_PUBLIC_API_URL: undefined });
    expect(cfg.name).toBe('TezFiks');
    expect(cfg.scheme).toBe('tezfiks');
    expect(cfg.android?.package).toBe('az.tezfiks.app');
  });

  it('points to the host API from the Android emulator by default and honours EXPO_PUBLIC_API_URL', () => {
    expect(load({ EXPO_PUBLIC_API_URL: undefined }).extra?.apiUrl).toBe('http://10.0.2.2:3000/tezfix/api');
    expect(load({ EXPO_PUBLIC_API_URL: 'https://evosmart.az/tezfix/api' }).extra?.apiUrl).toBe('https://evosmart.az/tezfix/api');
  });

  it('draws the map with MapLibre: no Google Maps SDK, key or placeholder in the build (BUG-003)', () => {
    // With a placeholder key the Google Maps SDK drew nothing at all (black map), so the build must not depend on it.
    const cfg = load({ GOOGLE_MAPS_ANDROID_KEY: 'AIza-test' });
    expect(plugin(cfg, '@maplibre/maplibre-react-native')).toBe(true);
    expect(plugin(cfg, 'react-native-maps')).toBeUndefined();
    expect(cfg.android?.config?.googleMaps).toBeUndefined();
    expect(cfg.extra).not.toHaveProperty('hasGoogleMapsKey');
  });

  it('passes a Mapbox public token and style to the app and refuses a secret token', () => {
    const none = load({ EXPO_PUBLIC_MAPBOX_TOKEN: undefined, EXPO_PUBLIC_MAPBOX_STYLE: undefined });
    expect(none.extra?.mapboxToken).toBeNull();
    expect(none.extra?.mapboxStyle).toBeNull();
    const withToken = load({ EXPO_PUBLIC_MAPBOX_TOKEN: ' pk.test-token ', EXPO_PUBLIC_MAPBOX_STYLE: 'evosmart/brand-v2' });
    expect(withToken.extra?.mapboxToken).toBe('pk.test-token');
    expect(withToken.extra?.mapboxStyle).toBe('evosmart/brand-v2');
    // The vector map's tile server: unset means the default of packages/mobile (the public OpenFreeMap instance).
    const defaultTiles = load({ EXPO_PUBLIC_MAP_TILES_URL: undefined, EXPO_PUBLIC_MAP_GLYPHS_URL: undefined });
    expect(defaultTiles.extra?.mapTilesUrl).toBeNull();
    expect(defaultTiles.extra?.mapGlyphsUrl).toBeNull();
    const ownTiles = load({ EXPO_PUBLIC_MAP_TILES_URL: ' https://maps.tezfiks.test/azerbaijan ', EXPO_PUBLIC_MAP_GLYPHS_URL: 'https://maps.tezfiks.test/fonts/{fontstack}/{range}.pbf' });
    expect(ownTiles.extra?.mapTilesUrl).toBe('https://maps.tezfiks.test/azerbaijan');
    expect(ownTiles.extra?.mapGlyphsUrl).toBe('https://maps.tezfiks.test/fonts/{fontstack}/{range}.pbf');
    expect(() => load({ EXPO_PUBLIC_MAPBOX_TOKEN: 'sk.secret-token' })).toThrow(/public token/);
  });

  it('uses location only while the app is open: no background location, no location foreground service', () => {
    // Changed for Google Play: only TezFiks Usta tracks from a foreground service. A FOREGROUND_SERVICE_LOCATION
    // permission in the customer app would make Play ask for a foreground-service declaration and demo video.
    const cfg = load();
    expect(plugin(cfg, 'expo-location')).toMatchObject({ isAndroidForegroundServiceEnabled: false, isAndroidBackgroundLocationEnabled: false });
    expect(cfg.android?.blockedPermissions).toContain('android.permission.ACCESS_BACKGROUND_LOCATION');
    expect(cfg.android?.blockedPermissions).toContain('android.permission.FOREGROUND_SERVICE_LOCATION');
    expect(cfg.android?.permissions ?? []).not.toContain('android.permission.ACCESS_BACKGROUND_LOCATION');
  });

  it('adds the Firebase config for FCM push only when one is provided', () => {
    expect(load({ GOOGLE_SERVICES_JSON: undefined }).android?.googleServicesFile).toBeUndefined();
    expect(load({ GOOGLE_SERVICES_JSON: './secrets/google-services.json' }).android?.googleServicesFile).toBe(
      './secrets/google-services.json',
    );
  });

  it('blocks permissions the app does not use and Play review asks about (overlay, biometrics)', () => {
    const cfg = load();
    expect(cfg.android?.blockedPermissions).toEqual(
      expect.arrayContaining([
        'android.permission.SYSTEM_ALERT_WINDOW',
        'android.permission.USE_BIOMETRIC',
        'android.permission.USE_FINGERPRINT',
      ]),
    );
  });

  it('configures camera without audio, notifications, router, fonts and build properties', () => {
    const cfg = load();
    expect(plugin(cfg, 'expo-router')).toBe(true);
    expect(plugin(cfg, 'expo-font')).toBe(true);
    expect(plugin(cfg, '@tezfiks/mobile/plugins/with-windows-cmake')).toBe(true);
    expect(() => require.resolve('@tezfiks/mobile/plugins/with-windows-cmake')).not.toThrow();
    expect(plugin(cfg, 'expo-image-picker')).toBeTruthy();
    expect(plugin(cfg, 'expo-camera')).toMatchObject({ recordAudioAndroid: false });
    expect(cfg.android?.blockedPermissions).toContain('android.permission.RECORD_AUDIO');
    expect(plugin(cfg, 'expo-notifications')).toMatchObject({ defaultChannel: 'default_v1' });
    expect(plugin(cfg, 'expo-build-properties')).toEqual({
      android: expect.objectContaining({ targetSdkVersion: 36, minSdkVersion: 24 }),
    });
    expect(plugin(cfg, '@tezfiks/mobile/plugins/with-navigation-queries')).toBe(true);
    expect(() => require.resolve('@tezfiks/mobile/plugins/with-navigation-queries')).not.toThrow();
  });

  it('allows cleartext HTTP only for the dev API host, never globally', () => {
    // Plan M0: "Cleartext HTTP allowed for the dev API (http://10.0.2.2)". A global usesCleartextTraffic would let a
    // release build talk plain HTTP to any host.
    const dev = load({ EXPO_PUBLIC_API_URL: undefined });
    const props = plugin(dev, 'expo-build-properties') as { android: Record<string, unknown> };
    expect(props.android.usesCleartextTraffic).not.toBe(true);
    expect(plugin(dev, '@tezfiks/mobile/plugins/with-dev-cleartext')).toEqual({ apiUrl: 'http://10.0.2.2:3000/tezfix/api' });
    const nsc = require('@tezfiks/mobile/plugins/with-dev-cleartext') as { cleartextHosts(u: string): string[] };
    expect(nsc.cleartextHosts('http://10.0.2.2:3000/tezfix/api')).toContain('10.0.2.2');
    const prod = load({ EXPO_PUBLIC_API_URL: 'https://evosmart.az/tezfix/api' });
    const prodOpts = plugin(prod, '@tezfiks/mobile/plugins/with-dev-cleartext') as { apiUrl: string };
    expect(prodOpts.apiUrl).toBe('https://evosmart.az/tezfix/api');
    expect(nsc.cleartextHosts(prodOpts.apiUrl)).toEqual([]);
  });

  it('references brand icon and splash assets that exist', () => {
    const fs = require('node:fs') as typeof import('node:fs');
    const nodePath = require('node:path') as typeof import('node:path');
    const cfg = load();
    const splash = plugin(cfg, 'expo-splash-screen') as { image: string };
    for (const rel of [cfg.icon, cfg.android?.adaptiveIcon?.foregroundImage, splash.image]) {
      expect(typeof rel).toBe('string');
      expect(fs.existsSync(nodePath.join(__dirname, '..', rel as string))).toBe(true);
    }
  });

  it('signs release builds with the company release key plugin (BUG-003) and keeps the package id', () => {
    const cfg = load();
    expect(plugin(cfg, '@tezfiks/mobile/plugins/with-release-signing')).toBe(true);
    expect(cfg.android?.package).toBe('az.tezfiks.app');
    // 0.1.0 (versionCode 1) was signed with the debug key; every later build must carry a higher versionCode.
    expect(cfg.android?.versionCode).toBeGreaterThanOrEqual(2);
  });
});
