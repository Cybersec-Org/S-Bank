import type { ExpoConfig } from 'expo/config';

const APPLICATION_ID = 'pl.sbank.app';
const NEUTRAL_BACKGROUND = '#FFFFFF';

/**
 * Domain that serves `https://<domain>/pay/{id}` links (set `EXPO_PUBLIC_APP_LINK_DOMAIN` at build time; it is not
 * a secret). The app reads the same variable (src/shared/config/env.ts, P-21), so the intent filter, the iOS
 * associated domains and the QR parser agree. `APP_LINK_DOMAIN` is still read as a fallback. Empty means only the
 * `sbank://pay/{id}` scheme opens the app. Both forms map to the `pay/[requestId]` route and carry nothing but the
 * request id.
 */
const APP_LINK_DOMAIN = (
  process.env.EXPO_PUBLIC_APP_LINK_DOMAIN ??
  process.env.APP_LINK_DOMAIN ??
  ''
)
  .trim()
  .toLowerCase();
const hasLinkDomain = APP_LINK_DOMAIN !== '';

/**
 * Static, non-secret app configuration. Runtime values come from `EXPO_PUBLIC_*` variables
 * (see src/shared/config/env.ts); nothing secret belongs here because the manifest ships in the bundle.
 */
const config: ExpoConfig = {
  name: 'S-Bank',
  slug: 'sbank',
  scheme: 'sbank',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: APPLICATION_ID,
    ...(hasLinkDomain ? { associatedDomains: [`applinks:${APP_LINK_DOMAIN}`] } : {}),
  },
  android: {
    package: APPLICATION_ID,
    // MASVS-STORAGE: no app data (and therefore no tokens) in cloud or adb backups.
    allowBackup: false,
    // P-22 / SR-12: ATMs need an approximate location only – the precise one is never requested.
    blockedPermissions: ['android.permission.ACCESS_FINE_LOCATION'],
    ...(hasLinkDomain
      ? {
          intentFilters: [
            {
              action: 'VIEW',
              autoVerify: true,
              data: [{ scheme: 'https', host: APP_LINK_DOMAIN, pathPrefix: '/pay' }],
              category: ['BROWSABLE', 'DEFAULT'],
            },
          ],
        }
      : {}),
    predictiveBackGestureEnabled: false,
    adaptiveIcon: {
      backgroundColor: NEUTRAL_BACKGROUND,
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
  },
  web: {
    bundler: 'metro',
    // SPA: session state lives in memory only, so every route is served by one index.html.
    output: 'single',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        backgroundColor: NEUTRAL_BACKGROUND,
        image: './assets/images/splash-icon.png',
        imageWidth: 76,
      },
    ],
    'expo-web-browser',
    [
      'expo-secure-store',
      {
        faceIDPermission: 'Aplikacja S-Bank używa Face ID do odblokowania zapisanej sesji.',
      },
    ],
    [
      'expo-local-authentication',
      {
        faceIDPermission: 'Aplikacja S-Bank używa Face ID do odblokowania aplikacji.',
      },
    ],
    [
      // B-23 (P-06): the QR scanner only. No microphone – the app never records audio or video.
      'expo-camera',
      {
        cameraPermission:
          'Aplikacja S-Bank używa aparatu tylko do zeskanowania kodu QR płatności. Obraz nie jest zapisywany ani wysyłany.',
        microphonePermission: false,
        recordAudioAndroid: false,
      },
    ],
    [
      // B-30 / P-22: nearest ATMs only, while the app is in use; the position stays on the phone.
      'expo-location',
      {
        locationWhenInUsePermission:
          'Aplikacja S-Bank używa przybliżonej lokalizacji tylko do pokazania najbliższych bankomatów. Lokalizacja nie jest zapisywana ani wysyłana do banku.',
        isIosBackgroundLocationEnabled: false,
        isAndroidBackgroundLocationEnabled: false,
        isAndroidForegroundServiceEnabled: false,
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
};

export default config;
