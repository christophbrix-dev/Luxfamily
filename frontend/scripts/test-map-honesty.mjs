// The map must not draw places the data does not have.
//
// 80.9 % of our events carry only a town name, so they are geocoded to that
// town's centre and hundreds land on an identical coordinate — 101 of them on
// one point in Esch-sur-Alzette. MarkerCluster's default answer at maximum
// zoom is `spiderfyOnMaxZoom`, which fans them into a ring: nine pins drawn
// around a village where there is one location.
//
// That is the same failure as an age of "0" or a price of "0.00 €" — a value
// the source never supplied, rendered as though it had been. This checks the
// ring stays gone and that what replaced it is actually wired up.
//
//   node --experimental-strip-types scripts/test-map-honesty.mjs

import { readFileSync } from "node:fs";

let failures = 0;
function check(name, actual, expected) {
  if (actual !== expected) {
    failures += 1;
    console.log(`  FAIL  ${name}\n        expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

const html = readFileSync("src/components/leafletHtml.ts", "utf8");

// --- the ring itself ------------------------------------------------------
check("spiderfying is off", /spiderfyOnMaxZoom:\s*false/.test(html), true);
check("and not merely absent, which would fall back to the default",
  /spiderfyOnMaxZoom/.test(html), true);

// The default click handler would zoom to bounds; for markers on one point
// that does nothing at all, so the cluster has to be handled by hand.
check("the cluster's own click handling is taken over",
  /zoomToBoundsOnClick:\s*false/.test(html), true);
check("a cluster click is handled", /cluster\.on\("clusterclick"/.test(html), true);

// --- one spot versus several close together -------------------------------
//
// Not every cluster is one coordinate: maxClusterRadius groups markers that
// are merely near each other on screen. Those must still zoom apart, or the
// map would stop being a map.
check("a cluster that is really one point is recognised",
  /function isOneSpot/.test(html), true);
check("clusters that are not one point still zoom",
  /if \(!isOneSpot\(bounds\) && !isOneArea\(bounds, markers\)\)[\s\S]{0,160}fitBounds/.test(html), true);
check("and one point posts the ids instead",
  /type:\s*"clusterTap"/.test(html), true);

// Guesses that overlap are one area. Zooming in on them landed on the meadow
// between two village centres. Run, not read; one unit is one metre here.
const areaSource = html.slice(html.indexOf("function isOneArea"), html.indexOf("// Places get their own layer."));
const isOneArea = new Function(`${areaSource}; return isOneArea;`)();
const span = (metres) => ({ getNorthEast: () => ({ distanceTo: () => metres }), getSouthWest: () => null });
const known = (...metres) => metres.map((approx) => ({ options: { approx } }));
check("two villages whose circles overlap are one area", isOneArea(span(2000), known(1200, 1200)), true);
check("two that do not are zoomed apart", isOneArea(span(3000), known(1200, 1200)), false);
check("one real address is reason enough to zoom", isOneArea(span(500), known(1200, 0)), false);

// The ids have to come from somewhere; a marker carries its own.
check("markers remember which event they are",
  /__watEventId\s*=\s*event\.id/.test(html), true);

// --- the bridge -----------------------------------------------------------
const bridge = readFileSync("src/components/LeafletMap.tsx", "utf8");
check("the bridge forwards clusterTap", /data\.type === "clusterTap"/.test(bridge), true);
check("and only forwards real string ids",
  /typeof id === "string"/.test(bridge), true);

// --- the listener must not hold yesterday's callbacks ---------------------
//
// The web bridge attaches its `message` listener once, on mount, with an empty
// dependency list — and a listener attached once keeps the closure it was made
// with. `onClusterTap` is rebuilt whenever the event list changes, so the
// listener held the very first one: the one that closed over an empty list.
// The map posted, the bridge received, the handler ran against nothing, and
// the sheet never opened. Every file looked right on its own.
check("the bridge reads its callbacks from a ref",
  /const handlers = useRef\(\{/.test(bridge), true);
check("and the ref is refreshed on every render",
  /handlers\.current = \{/.test(bridge), true);
for (const cb of ["onMarkerTap", "onClusterTap", "onReady"]) {
  check(`${cb} is called through the ref`,
    new RegExp(`handlers\\.current\\.${cb}\\?\\.\\(`).test(bridge), true);
}

// --- the screen -----------------------------------------------------------
const explore = readFileSync("app/(tabs)/explore.tsx", "utf8");
check("the screen takes the cluster tap", /onClusterTap=\{onClusterTap\}/.test(explore), true);
check("and shows the events as a list", /same-spot-sheet/.test(explore), true);

// A list that says nothing about why these are together would leave the
// reader to assume the app simply lost the addresses.
check("the list says why they share a spot",
  /spotIsArea \? t\("areaNote", lang\)/.test(explore), true);

// --- the note exists in every language ------------------------------------
const strings = readFileSync("src/i18n/strings.ts", "utf8");
for (const key of ["eventsAtThisSpot", "eventsInThisArea", "areaNote"]) {
  check(`${key} is defined`, new RegExp(`${key}:\\s*\\{`).test(strings), true);
  check(`${key} has Luxembourgish`,
    new RegExp(`${key}:\\s+"`).test(strings), true);
}

// --- the map carries places too -------------------------------------------
//
// It used to carry events alone, and events are the half of our data with the
// worse coordinates. Meanwhile 7,856 OpenStreetMap places sat unused — 1,383
// playgrounds, the picnic spots, the PLOMM Kannermusée — each with a real
// position. Zooming to a street showed an empty street: the tiles go to zoom
// 19, and there was nothing on them.
check("the map has a layer for places", /placeCluster/.test(html), true);
check("places are a separate group from events",
  /const placeCluster = L\.markerClusterGroup/.test(html), true);
check("and the map can be given places", /function setPlaces/.test(html), true);
check("a place pin can be told from an event pin",
  /wat-pin place/.test(html), true);

// Places have real coordinates, so zooming genuinely separates them — unlike
// events, where it cannot.
check("a cluster of places still zooms apart",
  /placeCluster = L\.markerClusterGroup\(\{[\s\S]{0,700}zoomToBoundsOnClick:\s*true/.test(html), true);

// The screen can only ask for the right places if it knows what is on screen.
check("the map reports where it is looking", /type:\s*"viewChanged"/.test(html), true);
check("and not on every pixel of a drag", /setTimeout\(\s*\(\)\s*=>\s*\{[\s\S]{0,400}viewChanged/.test(html), true);

check("the bridge forwards viewChanged", /data\.type === "viewChanged"/.test(bridge), true);
check("the bridge forwards placeTap", /data\.type === "placeTap"/.test(bridge), true);

check("the screen asks for places when the view settles",
  /onViewChanged=\{onViewChanged\}/.test(explore), true);
check("but not for the whole country at once",
  /PLACES_FROM_ZOOM/.test(explore), true);

// A slow answer for a view the reader has already left must not replace the
// pins for the one they are looking at.
check("a stale answer is dropped",
  /if \(seq !== placesSeq\.current\) return;/.test(explore), true);

// The taxonomy ships translated labels; the raw OSM tag ("playground") is not
// a label, it is a key.
check("a pin says Spillplaz, not playground",
  /kindLabel: kindLabel\(p\.kind\)/.test(explore), true);
check("and says nothing at all for a tag we do not know",
  /if \(!entry\) return "";/.test(explore), true);

// --- routes are drawn, not pinned -----------------------------------------
//
// 865 of the places are hiking and cycle trails. A pin in the middle of one
// says "this is here", and a route is not anywhere in particular: the
// Sauer-Radweg runs through Echternach and 40 km from Esch at the same time.
// Measured against the real data, a pin in the middle of it would have told
// somebody in Echternach "8.3 km" for a trail 100 metres away.
check("routes get their own layer", /const routeLayer = L\.layerGroup/.test(html), true);
check("and are drawn as a line", /L\.polyline\(/.test(html), true);
check("a place with a shape is not also pinned",
  /Array\.isArray\(place\.pathParts\) && place\.pathParts\.length\) return;/.test(html), true);
check("a line can be tapped like a pin", /line\.bindPopup/.test(html), true);

check("the bridge carries route shapes", /pathParts\?: number\[\]\[\]\[\]/.test(bridge), true);

// A route has no coordinate at all — the old filter would have dropped it
// before it ever reached the map.
check("the screen keeps places that have a shape but no point",
  /p\.lat !== null && p\.lng !== null\) \|\| p\.path_parts\?\.length/.test(explore), true);

// The button on a route opened directions to 0,0 — the Atlantic — for all 865.
check("no place is given an invented position", /p\.lat \?\? 0/.test(explore), false);
check("a route opens at a point that is on it",
  /const start = nearestOnRoute\(lines, e\.popup\.getLatLng\(\)\)/.test(html)
  && /lat: start\[0\], lng: start\[1\]/.test(html), true);
check("and the bridge refuses a tap without a position",
  /"placeTap" && data\.id\s*&& typeof data\.lat === "number"/.test(bridge), true);

// Opening a popup pans the map, the pan fetches new places, and drawing those
// removed the popup again: a tap on a trail near the edge did nothing at all.
check("a redraw keeps the open popup",
  /keepingPopup\(\(key\) => drawPlaces\(places, key\)\)/.test(html)
  && /keepingPopup\(\(key\) => drawEvents\(events, fit, key\)\)/.test(html), true);

check("and its marker is kept out of the bubbles, where it could not stay open",
  /\? openPlace : placeCluster\)\.addLayer/.test(html) && /\? openEvent : cluster\)\.addLayer/.test(html), true);

// The function itself, run rather than read.
const source = html.slice(html.indexOf("function nearestOnRoute"), html.indexOf("function setRoutes"));
const nearest = new Function(`${source}; return nearestOnRoute;`)();
const trail = [[[49.6, 6.1], [49.7, 6.2]], [[49.8, 6.4], [49.9, 6.5]]];
check("the nearest point is found on any part of the trail",
  nearest(trail, { lat: 49.79, lng: 6.39 }).join(), "49.8,6.4");
// Tapped in the middle of a straight stretch, the corners are 2 km away.
check("and between two corners, not only at them",
  nearest([[[49.6, 6.07], [49.6, 6.13]]], { lat: 49.601, lng: 6.1 }).map((n) => n.toFixed(4)).join(),
  "49.6000,6.1000");

// Route shapes were 70 KB of a 331 KB answer for 39 rows out of 300. Only the
// map draws them, so only the map should pay for them.
const api = readFileSync("src/utils/api.ts", "utf8");
check("geometry is off unless asked for",
  /if \(opts\.geometry\) q\.set\("geometry", "true"\)/.test(api), true);

// --- the map shows one thing at a time ------------------------------------
//
// It used to carry four, all switched on: events and places were the same
// green bubble, and the list underneath knew only about the events.
check("the reader chooses events, places or trails",
  /type Mode = "events" \| "places" \| "routes"/.test(explore), true);
check("the events leave the map with their view",
  /setEvents\(mode === "events" \? markers : \[\], shouldFit && chosen\)/.test(explore), true);
check("and nothing is asked of the places while events are shown",
  /if \(mode === "events" \|\| view\.zoom < PLACES_FROM_ZOOM\)/.test(explore), true);
check("places without trails, trails without places",
  /mode === "routes" \? trail !== null && trails\[trail\] : trail === null/.test(explore), true);
check("the choice is kept", /storage\.setItem\(MODE_KEY, next\)/.test(explore), true);

// Route shapes were 70 KB of a 331 KB answer.
check("shapes are only asked for with the trails",
  /geometry: mode === "routes"/.test(explore), true);

// A choice is not a new viewport, so the map's own moveend never fires.
check("changing the choice redraws",
  /if \(viewRef\.current\) void onViewChanged\(viewRef\.current\)/.test(explore), true);

// Opened on places nothing moves the map, and it only reported when moved.
check("the map says where it looks without being moved",
  /type: "ready" \}\);[\s\S]{0,300}reportView\(\);/.test(html), true);
check("the old pins go with the old choice",
  /setPlaceRows\(null\);\s*mapRef\.current\?\.setPlaces\(\[\]\);\s*\}, \[mode, placeGroup\]/.test(explore), true);

// The list is what the map shows, and says so when it is not all there is.
check("places have a list", /<PlaceResults/.test(explore), true);
check("zoomed out it says how to see them", /zoomForPlaces/.test(explore), true);
check("and an answer that was cut short is not passed off as complete",
  /setPlacesCut\(rows\.length >= MAX_PLACES && reach < view\.radiusKm\)/.test(explore) && /explore-places-cut/.test(explore), true);
check("a row can point at its pin", /function showPlace\(id\)/.test(html), true);

// Labels, in every language the app speaks.
for (const key of ["trails", "hikingTrails", "cycleRoutes", "allPlaces", "searchEvents",
                   "zoomForPlaces", "zoomForTrails", "nearestPlaces", "nearestTrails", "placesFailed"]) {
  check(`${key} is defined`, new RegExp(`${key}:\\s*\\{`).test(strings), true);
  check(`${key} has Luxembourgish`, new RegExp(`${key}:\\s+"`).test(strings), true);
}

console.log(failures === 0
  ? "  test-map-honesty: all checks passed"
  : `  test-map-honesty: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
