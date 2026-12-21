// A guess must not look like an address.
//
// Every event carries a lat and a lng, both always numbers, so the map drew
// all of them the same way: a pin, to the metre. For 604 of the 796 events in
// the list that pin is a town's centroid — the address resolved no further
// than the town and the geocoder returned its middle. In Esch-sur-Alzette
// that middle is a car park beside a retirement home, and 55 events sat on it
// looking like a venue.
//
// Nothing was wrong with the data. `geocode_precision` had recorded this all
// along; it never left the database, because the list model did not carry the
// field. The app could not have drawn the difference if it had wanted to.
//
//   node --experimental-strip-types scripts/test-place-precision.mjs

import { readFileSync } from "node:fs";

import { isPrecise, uncertaintyMetres } from "../src/utils/placePrecision.ts";

let failures = 0;
function check(name, actual, expected) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures += 1;
    console.log(`  FAIL  ${name}\n        expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

// --- which values are a place ----------------------------------------------
check("an address is a place", isPrecise("address"), true);
check("a street is a place", isPrecise("street"), true);
check("a locality is not — it is a town", isPrecise("locality"), false);
check("nor is a commune", isPrecise("commune"), false);
check("an absent precision is not treated as knowledge", isPrecise(undefined), false);
check("nor is null", isPrecise(null), false);
check("nor is a value nobody has seen before", isPrecise("galaxy"), false);

// "street" earns its place on the precise side, and the reason is in the data:
// the largest pile of all, 165 events on one coordinate in Kirchberg, is
// street precision — the Philharmonie and the Mudam. 165 concerts and
// exhibitions really do happen there.
check("a street draws no circle of doubt", uncertaintyMetres("street"), 0);
check("neither does an address", uncertaintyMetres("address"), 0);

// --- how far out we might be ----------------------------------------------
check("a locality is about a village across", uncertaintyMetres("locality"), 1200);
check("a commune is wider", uncertaintyMetres("commune"), 3000);
// Measured from communes_lu.json: centre of each canton to its furthest
// commune centre is 8.5 km on average and 12.3 km at worst. "canton" was
// missing from the table and fell to the default of 3,000 — a circle claiming
// three times the precision we had, which is the exact mistake the circle was
// built to prevent. Found by a healthcheck, not by a test, which is why this
// one exists now.
check("a canton is as wide as a canton", uncertaintyMetres("canton"), 9000);
check("and it is not quietly the commune figure",
  uncertaintyMetres("canton") !== uncertaintyMetres("commune"), true);
check("an unrecorded precision is drawn as the widest guess, not as knowledge",
  uncertaintyMetres(undefined), 9000);
check("every value the database has ever held has its own answer",
  new Set(["address", "street", "locality", "commune", "canton"]
    .map(uncertaintyMetres)).size, 4);
check("the two agree with each other",
  ["address", "street", "locality", "commune", "unknown", undefined]
    .every((p) => isPrecise(p) === (uncertaintyMetres(p) === 0)), true);

// --- it reaches the map ----------------------------------------------------
const explore = readFileSync("app/(tabs)/explore.tsx", "utf8");
check("the screen asks for the radius",
  /approxMetres: uncertaintyMetres\(e\.geocode_precision\)/.test(explore), true);
check("and sends the wording with it", /approxLabel: t\("approxLocation", lang\)/.test(explore), true);

const api = readFileSync("src/utils/api.ts", "utf8");
check("the list type carries the field", /"geocode_precision"/.test(api), true);

const html = readFileSync("src/components/leafletHtml.ts", "utf8");
check("an approximate pin is drawn differently",
  /event\.approxMetres > 0 \? " approx" : ""/.test(html), true);
check("the ring is dashed, not a solid pin",
  /\.wat-pin\.approx[\s\S]{0,160}border: 2px dashed/.test(html), true);
check("the popup says so in words too",
  /popup-approx/.test(html), true);
check("one circle at a time, for the pin that was opened",
  /map\.on\("popupclose", clearApproxCircle\)/.test(html), true);
check("and none at all for a known address",
  /if \(!\(event\.approxMetres > 0\)\) return;/.test(html), true);

// The bubble, not the pin, is what a reader sees at normal zoom — and for the
// piles that started this it is all they will ever see: 55 events sharing one
// exact coordinate never break apart, however far you zoom.
check("a cluster can be marked approximate too", /wat-approx/.test(html), true);
check("and only when every event in it is",
  /markers\.every\(/.test(html), true);
check("the bubble is hollow and dashed like the pin",
  /\.marker-cluster\.wat-approx div[\s\S]{0,140}border: 2px dashed/.test(html), true);

// A canvas takes a colour, not a CSS variable. The circle was first written
// with var(--wat-accent) and painted nothing dependable; routeColour had
// already learned this lesson for the route lines.
check("the circle gets a real colour, not a CSS variable",
  /color: accentColour,/.test(html), true);
check("and setAccent keeps it in step", /accentColour = accent \|\| accentColour/.test(html), true);

const strings = readFileSync("src/i18n/strings.ts", "utf8");
check("approxLocation is defined", /approxLocation:\s*\{/.test(strings), true);
check("approxLocation has Luxembourgish", /\n\s+approxLocation:\s+"/.test(strings), true);

console.log(failures === 0
  ? "  test-place-precision: all checks passed"
  : `  test-place-precision: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
