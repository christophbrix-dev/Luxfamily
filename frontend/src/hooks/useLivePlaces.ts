// Shared loader for the event list, in the shape the screens already render.
//
// Home, Saved and Calendar all want the same list. Each fetching separately
// would mean three requests for one dataset on every tab switch, so the result
// is held in a module-level cache and handed to whoever asks. A pull-to-refresh
// on any screen refreshes it for all of them.

import { useCallback, useEffect, useMemo, useState } from "react";

import type { Place } from "@/src/data/places";
import { distanceKm, useUserLocation } from "@/src/hooks/useUserLocation";
import { api } from "@/src/utils/api";
import { EVENTS, isOld, onChange } from "@/src/utils/offline";
import { lastDay } from "@/src/utils/eventDates";
import { toPlaces } from "@/src/utils/toPlace";

type State = {
  places: Place[] | null;
  error: string | null;
};

let cache: State = { places: null, error: null };
let inFlight: Promise<void> | null = null;
const listeners = new Set<(s: State) => void>();

function publish(next: State) {
  cache = next;
  listeners.forEach((notify) => notify(next));
}

async function load(force = false): Promise<void> {
  // An old answer is asked for again, by every screen that shows it.
  if (!force && cache.places && !isOld(EVENTS)) return;
  // Several screens mounting at once must not trigger several requests.
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      const events = await api.publicEvents();
      // A night with two dates is one evening on every screen that shows it.
      publish({ places: toPlaces(events.map((e) => ({ ...e, end_date: lastDay(e) }))), error: null });
    } catch (e: unknown) {
      publish({
        places: cache.places, // keep what we had rather than blanking the screen
        error: e instanceof Error ? e.message : "Failed to load",
      });
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/**
 * The live event list.
 *
 * `places` is null while the first load is running, so a screen can tell
 * "loading" from "loaded and genuinely empty" — the two deserve different
 * messages.
 */
export function usePlaces() {
  const [state, setState] = useState<State>(cache);
  const { coords } = useUserLocation();

  useEffect(() => {
    listeners.add(setState);
    void load();
    // The connection comes back while the list is on the screen.
    const again = setInterval(() => { if (isOld(EVENTS)) void load(); }, 60_000);
    // Another screen has just read them: this one holds its own copy.
    let old = isOld(EVENTS);
    const stop = onChange(() => {
      if (old && !isOld(EVENTS)) void load(true);
      old = isOld(EVENTS);
    });
    return () => {
      listeners.delete(setState);
      clearInterval(again);
      stop();
    };
  }, []);

  const refresh = useCallback(() => load(true), []);

  // Distance is filled in only once the user has shared a position. Without one
  // the field stays undefined and the screens hide it, rather than showing a
  // number that means nothing.
  const places = useMemo(() => {
    if (!state.places || !coords) return state.places;
    return state.places.map((p) =>
      p.lat && p.lng
        ? { ...p, distanceKm: distanceKm(coords, { lat: p.lat, lng: p.lng }) }
        : p,
    );
  }, [state.places, coords]);

  return {
    places,
    error: state.error,
    loading: state.places === null && state.error === null,
    hasLocation: coords !== null,
    refresh,
  };
}

/** Drop the cache — for tests, and after an admin edit. */
export function resetPlacesCache() {
  publish({ places: null, error: null });
}
