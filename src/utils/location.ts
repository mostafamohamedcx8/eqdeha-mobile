import * as Location from 'expo-location';
import { Platform } from 'react-native';

import { ApiError } from '@/api/client';
import { streetAt } from '@/api/places';
import type { LatLng } from '@/components/map/types';
import { pinPlaceResponse } from '@/mocks/customer';
import type { MapPlace } from '@/mocks/types';

import { askToOpenSettings, showErrorPopup } from './alert';

/**
 * Current position, asking for permission first. null if refused / unavailable.
 * `silent` = no popup (the caller can do without it); `precise` = GPS accuracy (invoice photos, delivery).
 */
export async function getMyLocation({ silent = false, precise = false } = {}): Promise<LatLng | null> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (!perm.granted) {
    if (!silent) {
      const msg = 'افتح إذن الموقع من الإعدادات عشان نحدد مكانك.';
      if (perm.canAskAgain || Platform.OS === 'web') showErrorPopup(msg, 'محتاجين الموقع');
      else askToOpenSettings('محتاجين الموقع', msg);
    }
    return null;
  }
  if (!(await ensureServicesOn())) {
    if (!silent) showErrorPopup('شغّل خدمة الموقع (GPS) في الموبايل وجرّب تاني.', 'الموقع مقفول');
    return null;
  }
  try {
    const pos = await Location.getCurrentPositionAsync({ accuracy: precise ? Location.Accuracy.High : Location.Accuracy.Balanced });
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  } catch {
    if (!silent) showErrorPopup('مقدرناش نحدد مكانك دلوقتي، جرّب تاني.');
    return null;
  }
}

/**
 * Location services on? On Android, if they're off, shows the system "turn on location" dialog (one tap).
 * false = still off (user said no, or iOS where the app can't turn them on).
 */
async function ensureServicesOn(): Promise<boolean> {
  if (Platform.OS === 'web') return true; // the browser asks by itself
  try {
    if (await Location.hasServicesEnabledAsync()) return true;
    if (Platform.OS !== 'android') return false;
    await Location.enableNetworkProviderAsync(); // throws if the user declines
    return true;
  } catch {
    return false;
  }
}

const FIX_TIMEOUT_MS = 15_000;
const LAST_KNOWN_MAX_AGE_MS = 5 * 60_000;

/**
 * Finds the user without bothering them: fast first, then accurate.
 * `onFix` is called up to twice — the phone's last known position at once (if recent), then a fresh GPS fix.
 * Never shows a popup: permission refused, location off or no signal → nothing happens (the map stays put).
 * Asks for the permission only if it was never refused for good; on Android offers to turn location on.
 * Stop calling `onFix` by returning true from `cancelled()` (e.g. the user started moving the map).
 */
export async function autoLocate(onFix: (p: LatLng) => void, cancelled: () => boolean): Promise<void> {
  try {
    let perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted || cancelled()) return;
    if (!(await ensureServicesOn()) || cancelled()) return;

    const last = await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS }).catch(() => null);
    if (last && !cancelled()) onFix({ lat: last.coords.latitude, lng: last.coords.longitude });

    const fresh = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), FIX_TIMEOUT_MS)),
    ]).catch(() => null);
    if (fresh && !cancelled()) onFix({ lat: fresh.coords.latitude, lng: fresh.coords.longitude });
  } catch {
    // no location → the user searches or drags the map
  }
}

/**
 * Position for information only (e.g. where an invoice photo was taken): never asks for anything — no permission
 * prompt, no "turn on location" dialog, no popup. null when not already allowed / available within 5 s.
 */
export async function quietLocation(): Promise<LatLng | null> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted) return null;
    if (Platform.OS !== 'web' && !(await Location.hasServicesEnabledAsync())) return null;
    const last = await Location.getLastKnownPositionAsync({ maxAge: 2 * 60_000 }).catch(() => null);
    const pos =
      last ??
      (await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 5_000)),
      ]).catch(() => null));
    return pos ? { lat: pos.coords.latitude, lng: pos.coords.longitude } : null;
  } catch {
    return null;
  }
}

// the backend said "no map search" / "too many" → use the phone's geocoder until then
let serverStreetOffUntil = 0;

/** Street name from the backend (Google, Arabic). null = not available → the caller uses the device geocoder. */
async function serverPlaceAt(p: LatLng): Promise<MapPlace | null> {
  if (Date.now() < serverStreetOffUntil) return null;
  try {
    const a = await streetAt(p.lat, p.lng);
    const title = a.street ?? a.area;
    if (!title) return null;
    return { title, subtitle: [a.street, a.area].filter(Boolean).join('، '), ...p };
  } catch (e) {
    if (e instanceof ApiError && e.code === 'MAPS_UNAVAILABLE') serverStreetOffUntil = Date.now() + 5 * 60_000;
    else if (e instanceof ApiError && e.code === 'MAPS_RATE_LIMIT') serverStreetOffUntil = Date.now() + 60_000;
    return null;
  }
}

/** Street name under the pin: the backend (Google) first, then the device geocoder, then sample data. */
export async function placeAt(p: LatLng): Promise<MapPlace> {
  const fromServer = await serverPlaceAt(p);
  if (fromServer) return fromServer;
  if (Platform.OS === 'web') return { ...pinPlaceResponse.data, ...p };
  try {
    const [a] = await Location.reverseGeocodeAsync({ latitude: p.lat, longitude: p.lng });
    if (!a) return { ...pinPlaceResponse.data, ...p };
    const street = a.street ?? a.name ?? pinPlaceResponse.data.title;
    const area = a.district ?? a.subregion ?? a.city ?? '';
    return { title: street, subtitle: [street, area].filter(Boolean).join('، '), ...p };
  } catch {
    return { ...pinPlaceResponse.data, ...p };
  }
}

/** Search a street / place name. */
export async function findPlace(query: string): Promise<LatLng | null> {
  if (Platform.OS === 'web' || !query.trim()) return null;
  try {
    const [r] = await Location.geocodeAsync(query);
    return r ? { lat: r.latitude, lng: r.longitude } : null;
  } catch {
    return null;
  }
}
