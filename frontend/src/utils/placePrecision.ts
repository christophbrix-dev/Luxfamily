// How well we know where an event is — and what a map may therefore draw.
//
// Every event carries a lat and a lng, and both are always numbers, so a map
// has no way of telling a venue from a guess. It draws all of them the same:
// a pin, to the metre.
//
// For three quarters of the list that pin is a town's centroid. The address
// resolved only as far as the town, and the geocoder returned the middle of
// it. In Esch-sur-Alzette that middle is a car park beside a retirement home,
// and 55 events sat on it looking like a venue — which is how this was found,
// by somebody who knows the town and knew there was nothing there.
//
// The data was never wrong. `geocode_precision` has recorded this all along;
// it simply never left the database, because the list model did not carry it.
//
// No imports, so scripts/test-place-precision.mjs can run it under node.

/** What the geocoder managed to resolve. Unknown values are treated as a guess. */
export type Precision = string | null | undefined;

/**
 * A real place: a door, or at worst a street.
 *
 * "street" is in here after checking what it actually holds. The largest pile
 * of all — 165 events on one coordinate in Kirchberg — is street precision,
 * and it is the Philharmonie and the Mudam next door to each other. 165
 * concerts and exhibitions really do happen there. A cluster that size is the
 * truth, not a bug, and it should keep its pin.
 */
const PRECISE = new Set(["address", "street"]);

export function isPrecise(precision: Precision): boolean {
  return PRECISE.has(String(precision ?? ""));
}

/**
 * Roughly how far out we might be, in metres — the radius a map can draw to
 * say "somewhere in here" instead of pointing at a car park.
 *
 * These are orders of magnitude, not measurements, and they are deliberately
 * round. A Luxembourg locality is a village or a town quarter; a commune can
 * hold several. Anything precise gets no circle at all, because drawing one
 * around a known address would invent doubt that is not there.
 */
export function uncertaintyMetres(precision: Precision): number {
  switch (String(precision ?? "")) {
    case "address":
    case "street":
      return 0;
    case "locality":
      return 1200;
    case "commune":
      return 3000;
    case "canton":
      // Measured, not guessed. From each canton's centre to its furthest
      // commune centre: 8.5 km on average, 12.3 km for Esch-sur-Alzette,
      // 3.4 km for Vianden. Nine kilometres sits above the average and
      // below the worst, and the real edge is further still, because those
      // distances run to commune centres rather than to boundaries.
      //
      // It was missing from this table and fell to the default of 3,000 —
      // a circle claiming three times the precision we had. Five events in
      // the database are in this state, so the harm was small; the kind of
      // mistake was not, since the circle exists to stop exactly this.
      return 9000;
    default:
      // Nobody recorded a precision. That is not the same as knowing, so it
      // is drawn as a guess — and as the widest one we have a number for,
      // because an unrecorded value could be any of them.
      return 9000;
  }
}
