// Which entries belong to the part of the map you are looking at.
//
// The places layer has followed the map since it was written: pan, and the
// pins for the new view are fetched. The event list did not. It was one
// request for the whole country, filtered afterwards by canton and search box
// only — so zooming to Esch-sur-Alzette left Vianden at the top of the list,
// sixty kilometres away and on nobody's screen.
//
// Nothing is re-fetched for this. The app already holds every event: the list
// is paged through to the end on load, so the whole calendar is in memory and
// the filter is arithmetic, not a round trip.
//
// No imports, so scripts/test-viewport.mjs can run it under plain node.

export type Coords = { lat: number; lng: number };

export type View = {
  lat: number;
  lng: number;
  zoom: number;
  /** Half the diagonal of the visible area. */
  radiusKm: number;
  /** The app framed its markers; the reader has not touched the map since. */
  framed?: boolean;
};

/**
 * Below this, the list shows everything.
 *
 * The country view sits at zoom 9 and its circle does not cover the whole of
 * Luxembourg — the country is about 82 km tall and half a diagonal is less
 * than that. Filtering there would quietly drop Clervaux and Esch from a list
 * the reader has not narrowed in any way, which is the opposite of helpful.
 * From 10 upwards the reader has chosen a region, and the list follows —
 * unless it was the app that zoomed there to frame its own markers.
 */
export const FOLLOW_FROM_ZOOM = 10;

export function followsView(view: View | null): view is View {
  return view !== null && !view.framed && view.zoom >= FOLLOW_FROM_ZOOM;
}

/** Close enough to see one town and its neighbours, too far to see a street. */
export const TOWN_ZOOM = 12;

/** The same for somebody who named their canton, not their town. */
export const CANTON_ZOOM = 11;

/** Still where the app put it when it opened on a canton. */
export function untouched(view: View, at: Coords): boolean {
  return view.zoom <= CANTON_ZOOM && distanceKm(view, at) < 1;
}

/** Fewer than this, and home is seen from a little further away. */
const ENOUGH_NEARBY = 3;

/**
 * How closely to look at the reader's own town.
 *
 * Town height, unless next to nothing is on there. In the north there usually
 * is not: in December 2026 no event at all lay within five kilometres of
 * Clervaux, Wiltz, Troisvierges or Echternach, and the app would have greeted
 * all four with "0 results". A step or two out there were a dozen.
 *
 * Never further than the zoom at which the list stops following the map.
 *
 * `reachAtTown` is how far it is to the nearest edge at TOWN_ZOOM. Not the
 * radius: on a tablet the map is wide and low, and that reaches far beyond the
 * upper edge.
 */
export function homeZoom(here: Coords, events: readonly Coords[], reachAtTown: number): number {
  for (let zoom = TOWN_ZOOM; zoom > FOLLOW_FROM_ZOOM; zoom -= 0.5) {
    // A bubble cut in half by the edge does not count as shown.
    const visible = reachAtTown * 2 ** (TOWN_ZOOM - zoom) * 0.9;
    if (events.filter((e) => distanceKm(here, e) <= visible).length >= ENOUGH_NEARBY) return zoom;
  }
  return FOLLOW_FROM_ZOOM;
}

/**
 * Is this position in or right beside Luxembourg?
 *
 * A box, not the border: somebody in Trier or Arlon is served better by the
 * map around them than by nothing. Somebody on holiday in Spain is not — there
 * is no event there, so the map stays on the country.
 */
export function nearLuxembourg(c: Coords): boolean {
  return c.lat >= 49.4 && c.lat <= 50.25 && c.lng >= 5.65 && c.lng <= 6.7;
}

/**
 * Should the map move to show all the markers it was just given?
 *
 * `narrowed` means a canton or a search is set. That is a question about the
 * whole country, so its answer is always brought into the picture. Otherwise
 * the reader's own view wins: a map they zoomed, or one that opened on their
 * town, must not jump away because the events finished loading.
 */
export function shouldFrame(s: {
  changed: boolean; narrowed: boolean; centred: boolean; view: View | null;
}): boolean {
  return s.changed && (s.narrowed || (!s.centred && !followsView(s.view)));
}

/**
 * Great-circle distance in kilometres.
 *
 * The haversine formula, which treats the earth as a sphere. Across Luxembourg
 * that is accurate to a few metres — far below the accuracy of anything it is
 * given here.
 */
export function distanceKm(a: Coords, b: Coords): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Is this coordinate inside the view?
 *
 * The circle is drawn a little wider than the visible rectangle — the radius
 * is half the diagonal, so the corners are inside it and a pin just past the
 * edge is kept. Erring outward is the right way round: a list that drops
 * something the reader can see on the map is a bug they will notice, and one
 * that keeps something just off-screen is not.
 *
 * An entry with no coordinates stays in the list. We do not know where it is,
 * and dropping it would be a decision made on missing data.
 */
export function withinView(view: View, lat?: number | null, lng?: number | null): boolean {
  if (typeof lat !== "number" || typeof lng !== "number") return true;
  if (lat === 0 && lng === 0) return true;  // Null Island: never a real place
  return distanceKm({ lat: view.lat, lng: view.lng }, { lat, lng }) <= view.radiusKm;
}
