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
    android: {
      ...config.android,
      // google-services.json is git-ignored → EAS cloud builds get it as the secret FILE variable GOOGLE_SERVICES_JSON
      // (eas env:create --type file); locally the file next to app.json is used.
      googleServicesFile: process.env.GOOGLE_SERVICES_JSON || config.android?.googleServicesFile,
    },
    ios: {
      ...config.ios,
      infoPlist: {
        ...(config.ios?.infoPlist || {}),
        // Only standard HTTPS → no export-compliance question in App Store Connect for every build.
        ITSAppUsesNonExemptEncryption: false,
      },
    },
    plugins: [
      ...(config.plugins || []),
      [
        // Release APK/AAB crashed on start: R8 shrinking removed androidx.work's generated Room class
        // (WorkDatabase_Impl, used by Firebase / expo-notifications) → "Failed to create an instance of
        // class androidx.work.impl.WorkDatabase". Shrinking off; the keep rules guard a later re-enable.
        'expo-build-properties',
        {
          android: {
            enableMinifyInReleaseBuilds: false,
            enableShrinkResourcesInReleaseBuilds: false,
            extraProguardRules: [
              '-keep class androidx.work.** { *; }',
              '-keep class * extends androidx.room.RoomDatabase { <init>(); }',
              '-keep class **_Impl { *; }',
            ].join('\n'),
          },
        },
      ],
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
