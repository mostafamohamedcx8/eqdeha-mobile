import Constants from 'expo-constants';
import { forwardRef } from 'react';
import { Platform, TurboModuleRegistry } from 'react-native';

import { StaticMap } from './StaticMap';
import type { MapCanvasHandle, MapCanvasProps } from './types';

/*
 * Which map this build can draw, best first:
 * 1. Google's map — the build includes react-native-maps AND got a Google key for this platform (app.config.js →
 *    extra.googleMaps). Without a key Google's SDK shows a blank grey map, so the key decides, not just the module.
 * 2. MapLibre + free OpenFreeMap tiles — no key needed.
 * 3. A drawn map with a note — Expo Go / an old build without either native module (GPS, search and the typed
 *    address still work).
 * Native modules are loaded only when present: importing one missing from the build would crash the screen.
 */
const googleKeys = (Constants.expoConfig?.extra?.googleMaps ?? {}) as { android?: boolean; ios?: boolean };
const hasGoogleKey = Platform.OS === 'android' ? !!googleKeys.android : Platform.OS === 'ios' ? !!googleKeys.ios : false;
const hasGoogleMaps = hasGoogleKey && TurboModuleRegistry.get('RNMapsAirModule') != null;
const hasMapLibre = TurboModuleRegistry.get('MLRNCameraModule') != null;

function loadReal() {
  /* eslint-disable @typescript-eslint/no-require-imports */
  if (hasGoogleMaps) return (require('./GoogleMapCanvas') as typeof import('./GoogleMapCanvas')).GoogleMapCanvas;
  if (hasMapLibre) return (require('./MapLibreCanvas') as typeof import('./MapLibreCanvas')).MapLibreCanvas;
  /* eslint-enable @typescript-eslint/no-require-imports */
  return null;
}

const Real = loadReal();

const NOTE = 'الخريطة محتاجة آخر نسخة من التطبيق. لسه تقدر تستخدم ⌖ أو البحث أو تكتب العنوان';

export const MapCanvas = forwardRef<MapCanvasHandle, MapCanvasProps>(function MapCanvas(props, ref) {
  return Real ? <Real ref={ref} {...props} /> : <StaticMap ref={ref} {...props} note={NOTE} />;
});
