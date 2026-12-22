// The URL that opens a route to a point, per platform.
//
// Deliberately free of any react-native import: the platform arrives as an
// argument, so this can be exercised for iOS, Android and the web from a plain
// node script. The side effect — actually opening the link — lives next door in
// openMaps.ts, which is three lines and has nothing to get wrong.
//
// What this replaces: all four "open in maps" buttons built the same
// openstreetmap.org/?mlat=… link, which is a web page with a pin on it. On a
// phone that is a browser tab, not Apple Maps and not Google Maps, and there is
// no route in it. The button promised navigation and delivered a picture.

/** "ios" | "android" | anything else, which is treated as the web. */
export type MapsPlatform = string;

export function mapsUrl(
  lat: number,
  lng: number,
  label: string | undefined,
  os: MapsPlatform,
  /**
   * Go to this address instead of the point. For when the source gave us the
   * street but our coordinate is only the middle of the commune: the maps app
   * knows where "5, route de Garnich" is, and a point in a field does not.
   */
  address?: string,
): string {
  if (address) {
    const to = encodeURIComponent(address);
    if (os === "ios") return `https://maps.apple.com/?daddr=${to}`;
    if (os === "android") return `geo:0,0?q=${to}`;
    return `https://www.google.com/maps/dir/?api=1&destination=${to}`;
  }

  const point = `${lat},${lng}`;

  if (os === "ios") {
    // `daddr` is the destination; Apple Maps fills in the start itself, which
    // is what turns this from a pin into a route. `maps://` would work too,
    // but only when the scheme is declared in LSApplicationQueriesSchemes, and
    // a link that silently fails is worse than one that goes the long way.
    const named = label ? `&q=${encodeURIComponent(label)}` : "";
    return `https://maps.apple.com/?daddr=${point}${named}`;
  }

  if (os === "android") {
    // `geo:` is the platform's own scheme: it opens whichever maps app the
    // user has chosen rather than the one we would have picked for them, which
    // matters on a device that may not have Google Maps at all. The label in
    // brackets is what the pin is called once it opens.
    const named = label ? `${point}(${label})` : point;
    return `geo:${point}?q=${encodeURIComponent(named)}`;
  }

  // The web — Google Maps.
  //
  // This used to be OpenStreetMap's directions page, and the reason given was
  // that it "keeps the app on the same map data it draws its tiles from".
  // That is an argument about tidiness, made against the person holding the
  // phone: OSM's router has no traffic, no public transport, and nobody in
  // Luxembourg opens it on purpose. Somebody who taps "open in maps" wants to
  // get there, not to stay inside our choice of tile provider.
  //
  // The universal link needs no key and no account. On a desktop it opens the
  // Google Maps page; on a phone's browser it hands over to the Google Maps
  // app when it is installed. The place itself is still ours — this sends a
  // coordinate, nothing else, so the two never mix.
  // The label is left out on purpose: the destination is a coordinate, and a
  // name alongside it only gives Google something to disagree with. The card
  // already said where it is going.
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(point)}`;
}
