// Places one can tell apart, and how long a trail is.
//
//   node --experimental-strip-types scripts/test-place-lists.mjs

import { fromHome } from "../src/utils/cantons.ts";
import { foldPlaces, outdoorPoolInWinter, shownKm, trailKm } from "../src/utils/placeLists.ts";

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) {
    failures += 1;
    console.log(`  FAIL  ${name}\n        expected ${e}, got ${a}`);
  }
}

check("the official length, none for a stump of a cycle route", [shownKm("hiking_route", 1.1, 2.7), shownKm("cycle_route", 0.8), shownKm("hiking_route", 0.8), shownKm("hiking_route", 80)], [2.7, null, 0.8, null]);
check("an open-air pool in January", [["Freibad Troisvierges", "2027-01-02"], ["Freibad Troisvierges", "2027-07-02"], ["AquaNat’Our", "2027-01-02"]].map(([name, day]) => outdoorPoolInWinter({ kind: "swimming", name }, day)), [true, false, false]);
const row = (id, name, lat, lng, kind = "playground") => ({ id, name, kind, lat, lng });
check("two halves of one playground", foldPlaces([row("a", "Spielplatz, Mertzig", 49.83, 6.0), row("b", "Spielplatz, Mertzig", 49.8301, 6.0001),
  row("c", "Spielplatz, Mertzig", 49.84, 6.0), row("d", "Spielplatz, Mertzig", 49.83, 6.0, "skatepark")]).map((p) => p.id), ["a", "c", "d"]);
check("without a name or a point nothing is folded", foldPlaces([row("a", null, 1, 1), row("b", null, 1, 1), row("c", "PC1", null, null), row("d", "PC1", null, null)]).length, 4);
check("a kilometre north", Math.round(trailKm([[[49.9, 6], [49.909, 6]]]) * 10) / 10, 1);
check("there and back is one way", Math.round(trailKm([[[49.9, 6], [49.909, 6], [49.9, 6]]]) * 10) / 10, 1);
check("nothing drawn, nothing said", [trailKm([]), trailKm(undefined), trailKm([[[49.9, 6]]])], [null, null, null]);
const wiltz = ["Wiltz"];
check("from Wiltz", [fromHome({ lat: 50.03277, lng: 6.03818 }, wiltz)?.km.toFixed(0), fromHome({ lat: 49.97, lng: 5.934 }, wiltz), fromHome({ lat: 0, lng: 0 }, wiltz), fromHome({ lat: 50, lng: 6 }, [])], ["11", null, null, null]);
check("the nearer of two", fromHome({ lat: 50.03277, lng: 6.03818 }, ["Wiltz", "Clervaux"])?.canton, "Clervaux");

if (failures) process.exit(1);
console.log("  test-place-lists: all checks passed");
