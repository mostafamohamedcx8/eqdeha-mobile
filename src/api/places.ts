import { api } from './client';

/*
 * Map search through OUR backend (/api/v1/places/*). The backend talks to Google with its own server key —
 * the app never holds a Google key. Errors: 503 MAPS_UNAVAILABLE (no Google on the server),
 * 429 MAPS_RATE_LIMIT (too many searches in a minute) → the callers fall back to the phone's own geocoder.
 */

/** One suggestion while typing. `distanceKm` = from the point the map is on (may be null). */
export type PlaceSuggestion = {
  placeId: string;
  title: string;
  subtitle: string | null;
  distanceKm: number | null;
};

export type PlaceLocation = {
  placeId: string;
  lat: number;
  lng: number;
  address: string | null;
  shortAddress: string | null;
};

export type StreetAddress = { street: string | null; area: string | null; address: string | null };

type Near = { lat: number; lng: number } | null | undefined;

/**
 * Suggestions as the user types (2+ letters). `session` = one token for the whole typing + the pick
 * (Google bills the typing and the picked place together as one session).
 */
export async function searchPlaces(q: string, near: Near, session: string, signal?: AbortSignal): Promise<PlaceSuggestion[]> {
  const { data } = await api.get<{ items: PlaceSuggestion[] }>('/api/v1/places/autocomplete', {
    params: { q, session, ...(near ? { lat: near.lat.toFixed(6), lng: near.lng.toFixed(6) } : {}) },
    signal,
  });
  return data.items;
}

/** The picked suggestion's point. Send the SAME session as the typing. */
export async function placeLocation(placeId: string, session: string): Promise<PlaceLocation> {
  const { data } = await api.get<PlaceLocation>('/api/v1/places/location', { params: { placeId, session } });
  return data;
}

/** Street + area under a point (call it when the map stops, not while dragging). */
export async function streetAt(lat: number, lng: number): Promise<StreetAddress> {
  const { data } = await api.get<StreetAddress>('/api/v1/places/street', {
    params: { lat: lat.toFixed(6), lng: lng.toFixed(6) },
  });
  return data;
}

/** A fresh search-session token (letters, digits, _ and -; the backend ignores anything else). */
export function newPlacesSession(): string {
  const abc = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let s = '';
  for (let i = 0; i < 32; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return s;
}

/* ---------------------------------------------------------------- where the map opens */

type Point = { lat: number; lng: number };
let areaCenter: Point | null = null;
let areaLoading: Promise<Point | null> | null = null;

/**
 * The service-area center from the backend (GET /api/v1/places/area — admin config, no Google call), loaded once per
 * app run. null = not set on the server / no connection (the screen keeps its fallback).
 */
export function serviceAreaCenter(): Promise<Point | null> {
  if (areaCenter) return Promise.resolve(areaCenter);
  areaLoading ??= api
    .get<{ lat: number | null; lng: number | null }>('/api/v1/places/area')
    .then(({ data }) => {
      areaCenter = data.lat != null && data.lng != null ? { lat: data.lat, lng: data.lng } : null;
      return areaCenter;
    })
    .catch(() => null)
    .finally(() => {
      areaLoading = null;
    });
  return areaLoading;
}

/** The center if already loaded (instant), else null. */
export function cachedServiceAreaCenter(): Point | null {
  return areaCenter;
}
