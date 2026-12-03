import type { ConfigContext, ExpoConfig } from 'expo/config';

/** Android emulator → host machine API (spec §13: EXPO_PUBLIC_API_URL overrides). */
const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:3000/tezfix/api';
/** Mapbox public token for the map tiles (drawn by MapLibre, no Google key needed); empty = the app shows "map unavailable". */
const MAPBOX_TOKEN = process.env.EXPO_PUBLIC_MAPBOX_TOKEN?.trim() || null;
// Everything in an app build can be extracted from the APK, so only a public (pk.) token may go in.
if (MAPBOX_TOKEN && !MAPBOX_TOKEN.startsWith('pk.')) {
  throw new Error('EXPO_PUBLIC_MAPBOX_TOKEN must be a Mapbox public token (pk.*), never a secret sk.* token.');
}
const MAPBOX_STYLE = process.env.EXPO_PUBLIC_MAPBOX_STYLE?.trim() || null;
/** Terms of use and privacy pages; when both are set the login screen shows them as links (UX-C14), else plain text. */
const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL?.trim() || null;
const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL?.trim() || null;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'TezFiks Usta',
  slug: 'tezfiks-usta',
  scheme: 'tezfiksusta',
  version: '0.1.2',
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  icon: './assets/icon.png',
  backgroundColor: '#F5F5F5',
  platforms: ['android', 'ios'],
  android: {
    package: 'az.tezfiks.usta',
    versionCode: 3,
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: '#000000' },
    softwareKeyboardLayoutMode: 'resize',
    permissions: ['android.permission.INTERNET', 'android.permission.ACCESS_NETWORK_STATE'],
    blockedPermissions: ['android.permission.ACCESS_BACKGROUND_LOCATION', 'android.permission.RECORD_AUDIO'],
  },
  ios: { bundleIdentifier: 'az.tezfiks.usta', supportsTablet: false },
  plugins: [
    'expo-router',
    [
      'expo-location',
      {
        isAndroidForegroundServiceEnabled: true,
        isAndroidBackgroundLocationEnabled: false,
        isIosBackgroundLocationEnabled: false,
        locationAlwaysAndWhenInUsePermission: false,
        locationAlwaysPermission: false,
      },
    ],
    ['expo-camera', { recordAudioAndroid: false, microphonePermission: false }],
    ['expo-image-picker', { microphonePermission: false }],
    ['expo-notifications', { color: '#111111', defaultChannel: 'default_v1' }],
    '@maplibre/maplibre-react-native',
    [
      'expo-build-properties',
      {
        android: {
          targetSdkVersion: 36,
          minSdkVersion: 24,
          // Release builds are minified (R8); without these rules WorkManager's Room database is stripped and the app crashes at start.
          extraProguardRules: [
            '-keep class * extends androidx.room.RoomDatabase { <init>(); }',
            '-keep class androidx.work.impl.WorkDatabase_Impl { *; }',
          ].join('\n'),
        },
      },
    ],
    'expo-font',
    'expo-secure-store',
    'expo-localization',
    '@tezfiks/mobile/plugins/with-windows-cmake',
    // Cleartext HTTP only for the dev API host (network security config), never globally.
    ['@tezfiks/mobile/plugins/with-dev-cleartext', { apiUrl: API_URL }],
    '@tezfiks/mobile/plugins/with-navigation-queries',
    // BUG-003: release APKs are signed with the company release key (TEZFIKS_RELEASE_* env), never the debug key.
    '@tezfiks/mobile/plugins/with-release-signing',
    ['expo-splash-screen', { backgroundColor: '#000000', image: './assets/splash-icon.png', imageWidth: 120 }],
  ],
  experiments: { typedRoutes: false },
  extra: {
    apiUrl: API_URL,
    mapboxToken: MAPBOX_TOKEN,
    mapboxStyle: MAPBOX_STYLE,
    termsUrl: TERMS_URL,
    privacyUrl: PRIVACY_URL,
  },
});
