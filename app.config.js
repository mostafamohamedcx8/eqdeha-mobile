/**
 * Adds Google's map to the app config (app.json stays the base). The keys come from environment variables, never
 * from git:
 * - on this computer: `.env.local` (git-ignored; Expo loads it for `npx expo start` / `npx expo run:*` / local builds);
 * - EAS cloud builds: EAS environment variables (`.env.local` is NOT uploaded) — see README "Google Maps".
 *
 * GOOGLE_MAPS_ANDROID_KEY = Android key (restricted to package com.eqdeha.app + the build's SHA-1, Maps SDK for Android)
 * GOOGLE_MAPS_IOS_KEY     = iOS key (restricted to bundle com.eqdeha.app, Maps SDK for iOS)
 * Never the backend's SERVER key. Without a key the app draws the free MapLibre map instead (extra.googleMaps).
 */
module.exports = ({ config }) => {
  const android = (process.env.GOOGLE_MAPS_ANDROID_KEY || '').trim();
  const ios = (process.env.GOOGLE_MAPS_IOS_KEY || '').trim();
  return {
    ...config,
    plugins: [
      ...(config.plugins || []),
      [
        'react-native-maps',
        {
          ...(android ? { androidGoogleMapsApiKey: android } : {}),
          ...(ios ? { iosGoogleMapsApiKey: ios } : {}),
        },
      ],
    ],
    extra: {
      ...(config.extra || {}),
      // which platforms got a key in THIS build → the map component picks Google or the free map
      googleMaps: { android: android.length > 0, ios: ios.length > 0 },
    },
  };
};
