// The list follows the map.
//
// The places layer has done this since it was written: pan, and the pins for
// the new view are fetched. The event list did not — one request for the whole
// country, narrowed afterwards only by canton and search box. So zooming to
// Esch-sur-Alzette left Vianden at the top of the list, sixty kilometres away
// and nowhere on the screen.
//
// The two things worth guarding here are both about *not* filtering:
//
//   - not at country zoom, where the circle does not even cover Luxembourg and
//     filtering would silently drop Clervaux from a list nobody narrowed;
//   - not an entry whose coordinates we do not have, because that would be a
//     decision taken on missing data.
//
//   node --experimental-strip-types scripts/test-viewport.mjs

import { readFileSync } from "node:fs";

import {
  FOLLOW_FROM_ZOOM, TOWN_ZOOM, distanceKm, followsView, homeZoom, nearLuxembourg, shouldFrame, untouched, withinView,
} from "../src/utils/viewport.ts";

let failures = 0;
function check(name, actual, expected) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures += 1;
    console.log(`  FAIL  ${name}\n        expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

// Real places, so a reader can check the numbers against a map.
const ESCH     = { lat: 49.4958, lng: 5.9806 };
const VIANDEN  = { lat: 49.9353, lng: 6.2086 };
const CITY     = { lat: 49.6116, lng: 6.1319 };
const CLERVAUX = { lat: 50.0547, lng: 6.0286 };

// --- the distance itself ----------------------------------------------------
// Cross-checked against the law of cosines rather than taken on trust; an
// earlier guess in this project ("Luxembourg–Esch is about 15 km") was wrong
// by two kilometres and nothing complained.
const lawOfCosines = (a, b) => {
  const r = Math.PI / 180, R = 6371;
  return R * Math.acos(
    Math.sin(a.lat * r) * Math.sin(b.lat * r) +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lng - a.lng) * r));
};
for (const [name, a, b] of [["Esch→City", ESCH, CITY], ["City→Vianden", CITY, VIANDEN]]) {
  const mine = distanceKm(a, b), theirs = lawOfCosines(a, b);
  check(`${name}: haversine agrees with the law of cosines`,
    Math.abs(mine - theirs) < 0.01, true);
}

// --- when the list follows at all -------------------------------------------
check("the country view does not filter", followsView({ ...CITY, zoom: 9, radiusKm: 40 }), false);
check("nor does a missing view", followsView(null), false);
check("a region view does", followsView({ ...ESCH, zoom: FOLLOW_FROM_ZOOM, radiusKm: 12 }), true);

// --- what is inside it ------------------------------------------------------
const eschView = { ...ESCH, zoom: 12, radiusKm: 8 };
check("Esch is in a view centred on Esch", withinView(eschView, ESCH.lat, ESCH.lng), true);
check("the capital is not, 17 km away", withinView(eschView, CITY.lat, CITY.lng), false);
check("Vianden is certainly not — this is the complaint",
  withinView(eschView, VIANDEN.lat, VIANDEN.lng), false);
check("Clervaux is not either", withinView(eschView, CLERVAUX.lat, CLERVAUX.lng), false);

const wide = { ...CITY, zoom: 10, radiusKm: 60 };
check("a wide region view keeps Esch", withinView(wide, ESCH.lat, ESCH.lng), true);
check("and Vianden", withinView(wide, VIANDEN.lat, VIANDEN.lng), true);

// --- what we refuse to decide ----------------------------------------------
check("an entry without coordinates stays", withinView(eschView, null, null), true);
check("so does one with only half of them", withinView(eschView, 49.5, undefined), true);
check("Null Island is not a location and is not used to drop anything",
  withinView(eschView, 0, 0), true);

// --- it is actually wired in ------------------------------------------------
const screen = readFileSync("app/(tabs)/explore.tsx", "utf8");
check("the list applies it", /followsView\(view\) && !withinView\(view, e\.lat, e\.lng\)/.test(screen), true);
check("the view is state, not only a ref",
  /const \[view, setView\] = useState<MapView \| null>\(null\)/.test(screen), true);
check("and it is set when the map moves", /setView\(view\);/.test(screen), true);
check("the filter recomputes when the view changes",
  /\[events, narrowed, canton, groups, query, lang, view, filters\.age, over\]/.test(screen), true);
check("the count says when it is following the map", /t\("inThisView", lang\)/.test(screen), true);

const strings = readFileSync("src/i18n/strings.ts", "utf8");
check("inThisView is defined", /inThisView:\s*\{/.test(strings), true);
check("inThisView has Luxembourgish", /\n\s+inThisView:\s+"/.test(strings), true);

// One haversine, not two: useUserLocation now re-exports this one.
const hook = readFileSync("src/hooks/useUserLocation.ts", "utf8");
check("there is only one distance formula",
  /export \{ distanceKm \} from "@\/src\/utils\/viewport"/.test(hook), true);
check("and the old copy is gone", /Math\.asin\(Math\.sqrt\(h\)\)/.test(hook), false);

// --- the map must not chase itself ------------------------------------------
//
// setEvents ended with an unconditional map.fitBounds. That was harmless while
// the marker set changed only when the data or the canton did. Once the list
// started following the map it closed a loop: zoom in, the visible set
// changes, the markers are sent again, fitBounds moves the map, moving fires
// the view change, and round again — pulling outward each turn. Measured in
// the running app, a zoom to Esch unwound itself from 13 to 8 in four seconds.
//
// It also hid the feature it broke: an attempt to verify the viewport filter
// in October found that setZoom "did nothing", and that was written up as a
// limitation of the preview pane. It was this.
const html = readFileSync("src/components/leafletHtml.ts", "utf8");
check("framing is something the host asks for",
  /function setEvents\(events, fit\)/.test(html), true);
check("and it does not happen on its own",
  /if \(fit && valid\.length > 0\)/.test(html), true);
check("a host that does not send the flag gets no framing",
  /data\.fit === true/.test(html), true);

const map = readFileSync("src/components/LeafletMap.tsx", "utf8");
check("the handle defaults to not framing",
  /setEvents: \(events, fit = false\)/.test(map), true);

check("the screen decides from what changed, and the view is not in the key",
  /const fitKey = JSON\.stringify\(\[events\?\.length \?\? 0, canton, groups, query, filters, mode\]\)/
    .test(screen), true);
check("the view is deliberately absent from that key",
  /const fitKey = JSON\.stringify\(\[[^\]]*view[^\]]*\]\)/.test(screen), false);

// --- number, map and list say the same --------------------------------------
//
// "Clervaux 16" opened on "0 results": the map flew to the town, and the list
// then dropped every event in the canton that was not beside it.
check("a canton or a search is not cut down to the view",
  /if \(by\.canton && !narrowed && followsView\(view\)/.test(screen), true);
const town = { ...ESCH, zoom: TOWN_ZOOM, radiusKm: 8 };
const country = { ...CITY, zoom: 9, radiusKm: 40 };
const frame = (s) => shouldFrame({ changed: true, narrowed: false, centred: false, view: null, ...s });
check("the first load is framed", frame({}), true);
check("so is a filter changed at country zoom", frame({ view: country }), true);
check("a canton is framed even from inside a town", frame({ narrowed: true, view: town, centred: true }), true);
check("events that finish loading do not pull the map off the reader's town",
  frame({ centred: true }), false);
check("nor off a place they zoomed to", frame({ view: town }), false);
check("and nothing moves when nothing changed", frame({ changed: false, narrowed: true }), false);

// The app framing one match in Esch is not the reader choosing Esch. "Musek"
// tapped after "Sport" was cut down to Esch, and never framed again.
const byApp = { ...town, framed: true };
check("the list does not follow a view the app chose", followsView(byApp), false);
check("and the next choice is framed anew", frame({ view: byApp }), true);
check("a touch on the map makes the view the reader's",
  /addEventListener\(kind, \(\) => \{ framed = false; onCountry = false; \}/.test(html), true);
check("the bridge passes it on", /framed: data\.framed === true/.test(map), true);

// A slow first answer must not overwrite a fast second one.
check("only the newest request may write the list",
  /if \(seq === loadSeq\.current\) setEvents\(rows\)/.test(screen), true);

// --- how closely to look at home --------------------------------------------
//
// Within five kilometres of Clervaux, Wiltz, Troisvierges and Echternach there
// was not one event in December 2026.
const around = (c, km, n) => Array.from({ length: n }, () => ({ lat: c.lat + km / 111, lng: c.lng }));
check("opened on a canton: as it was, zoomed in, moved on", [{ ...CLERVAUX, zoom: 11 }, { ...CLERVAUX, zoom: 12 }, { ...ESCH, zoom: 10.5 }]
  .map((view) => untouched({ ...view, radiusKm: 9 }, CLERVAUX)), [true, false, false]);
check("a town with something on is seen as a town", homeZoom(ESCH, around(ESCH, 2, 5), 4.2), TOWN_ZOOM);
check("Clervaux is seen from a step further out", homeZoom(CLERVAUX, around(CLERVAUX, 8, 14), 4.2), 10.5);
check("half a step where that is enough", homeZoom(CLERVAUX, around(CLERVAUX, 5, 14), 4.2), 11.5);
check("and from two, if it has to be", homeZoom(CLERVAUX, around(CLERVAUX, 15, 14), 4.2), 10);
check("but never so far that the list lets go of the map",
  homeZoom(CLERVAUX, [], 4.2) >= FOLLOW_FROM_ZOOM, true);
check("a single event next door is not enough", homeZoom(ESCH, around(ESCH, 1, 1), 4.2) < TOWN_ZOOM, true);
check("what lies beyond the upper edge of a wide map does not count",
  homeZoom(CLERVAUX, around(CLERVAUX, 6, 3), 4.7) < TOWN_ZOOM, true);
check("near me pressed too early is looked at again",
  /if \(here && homeEvents\.length > 0 && homeRef\.current !== "no"\) goHome\(here, here\.closest\);/.test(screen), true);
check("the home view waits for the calendar", /!settled \|\| opened\.current/.test(screen), true);

// --- opening on the reader's town -------------------------------------------
check("a town view makes the list follow", followsView(town), true);
check("Clervaux is home", nearLuxembourg(CLERVAUX), true);
check("Trier, just over the border, still counts", nearLuxembourg({ lat: 49.7596, lng: 6.6439 }), true);
check("Paris does not", nearLuxembourg({ lat: 48.8566, lng: 2.3522 }), false);
// Asking happens in one place, behind the button. The filter sheet gets the
// function handed over and calls it from its own button.
check("the position is asked for in exactly one place",
  (screen.match(/requestLocation\(\)/g) ?? []).length, 1);
check("and that place is the near-me button",
  /const onNearMe = useCallback\(async \(\) => \{(?:(?!\n {2}\},)[\s\S])*requestLocation\(\)/.test(screen), true);
check("a radius is not cut down to the view either",
  /const narrowed = [^;]*radiusFrom !== null;/.test(screen), true);
check("a known town does not reload the calendar", /\}, \[category, date, distance, radiusFrom\]\);/.test(screen), true);

console.log(failures === 0
  ? "  test-viewport: all checks passed"
  : `  test-viewport: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
