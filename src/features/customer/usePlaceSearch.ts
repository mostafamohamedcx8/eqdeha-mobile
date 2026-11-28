import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '@/api/client';
import { newPlacesSession, placeLocation, searchPlaces, type PlaceSuggestion } from '@/api/places';
import type { LatLng } from '@/components/map/types';

const MIN_LETTERS = 2;
const DEBOUNCE_MS = 350;

export type PickedPlace = LatLng & { title: string; subtitle: string };

const clean = (q: string) => q.trim().replace(/\s+/g, ' ');

/**
 * Search-as-you-type for the map (like delivery apps): suggestions from the backend (Google) after the user stops
 * typing for 350 ms, nearest to where the map is. `pick` resolves the chosen suggestion to a point.
 * `unavailable` = the server has no map search (503) → the screen falls back to the phone's geocoder on submit.
 */
export function usePlaceSearch(query: string, near: LatLng) {
  // the last answer and the text it answers; the list shows only while that is still the text in the box
  const [answer, setAnswer] = useState<{ q: string; items: PlaceSuggestion[] }>({ q: '', items: [] });
  const [unavailable, setUnavailable] = useState(false);
  // text the screen put in the box itself (the picked place's name) or a closed list → not shown / searched
  const [ignored, setIgnored] = useState<string | null>(null);
  const session = useRef(newPlacesSession());
  // the map point is read when the search runs, it is not a reason to search again
  const nearRef = useRef(near);
  useEffect(() => {
    nearRef.current = near;
  }, [near]);

  const q = clean(query);
  const wanted = q.length >= MIN_LETTERS && !unavailable && q !== ignored;

  useEffect(() => {
    if (!wanted) return;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      searchPlaces(q, nearRef.current, session.current, abort.signal)
        .then((items) => setAnswer({ q, items }))
        .catch((e) => {
          if (abort.signal.aborted) return;
          if (e instanceof ApiError && e.code === 'MAPS_UNAVAILABLE') setUnavailable(true);
          setAnswer({ q, items: [] });
        });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [q, wanted]);

  const items = wanted && answer.q === q ? answer.items : [];
  const loading = wanted && answer.q !== q;

  /** The chosen suggestion's point; ends the billing session (the next typing starts a new one). */
  const pick = useCallback(async (s: PlaceSuggestion): Promise<PickedPlace> => {
    const token = session.current;
    session.current = newPlacesSession();
    const p = await placeLocation(s.placeId, token);
    return {
      lat: p.lat,
      lng: p.lng,
      title: s.title,
      subtitle: [s.title, s.subtitle].filter(Boolean).join('، ') || p.shortAddress || p.address || s.title,
    };
  }, []);

  /** Hide the list. `shownText` = the text that is (or is about to be) in the box — not searched again. */
  const close = useCallback((shownText: string) => setIgnored(clean(shownText)), []);

  return { items, loading, unavailable, pick, close };
}
