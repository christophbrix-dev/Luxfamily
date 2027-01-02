// The hand-picked lists: rain, sun, wheelchair, calmer.
//
// Somebody drives half an hour with small children on the word of these lists.
// What is checked here is what would send them wrong.
//
//   node --experimental-strip-types scripts/test-picks.mjs

import { readFileSync } from "node:fs";

import { BABY, isPickList, listOrder, PICK_LISTS, PICKS, picksFor, shutSoon, WHAT } from "../src/data/picks.ts";
import { pageFor } from "../src/data/pickPages.ts";
import { SAME_PLACE } from "../src/data/samePlaces.ts";
import { homeCantons } from "../src/utils/cantons.ts";
import { distanceKm } from "../src/utils/viewport.ts";

let failures = 0;
function check(name, actual, expected) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures += 1;
    console.log(`  FAIL  ${name}\n        expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}
const ids = (rows) => rows.map((p) => p.id);
const none = (name, rows) => check(name, ids(rows), []);

// --- the entries ----------------------------------------------------------
check("no id twice", new Set(ids(PICKS)).size, PICKS.length);
for (const list of PICK_LISTS) {
  check(`${list} has at least five`, PICKS.filter((p) => p.lists.includes(list)).length >= 5, true);
}
none("every entry is on a known list", PICKS.filter((p) => !p.lists.length || !p.lists.every(isPickList)));
none("every entry can be found on a map: a coordinate or an address",
  PICKS.filter((p) => (p.lat === undefined || p.lng === undefined) && !p.address));
none("and every coordinate is in Luxembourg",
  PICKS.filter((p) => p.lat !== undefined && !(p.lat > 49.44 && p.lat < 50.19 && p.lng > 5.73 && p.lng < 6.54)));
none("links are https", PICKS.filter((p) => p.url !== undefined && !p.url.startsWith("https://")));
none("a wheelchair entry carries the page where that is stated",
  PICKS.filter((p) => p.lists.includes("wheelchair") && !p.access?.startsWith("https://")));
none("and only a wheelchair entry does", PICKS.filter((p) => p.access && !p.lists.includes("wheelchair")));
none("nobody is told to call without being told where", PICKS.filter((p) => p.callFirst && !p.url));
none("the baby list carries what is said and the page that says it", PICKS.filter((p) => p.lists.includes("baby")
  && !(p.baby?.says.length && p.baby.sources.length && p.baby.sources.every((s) => s.startsWith("https://")))));
none("and only the baby list does", PICKS.filter((p) => p.baby && !p.lists.includes("baby")));
none("a meeting or a tour says that it has its days", PICKS.filter((p) => ["parents", "babyTour"].includes(p.what) && !p.setDates));
check("PLOMM needs a booking, and the screen says both", [PICKS.find((p) => p.id === "plomm").bookAhead,
  /pick\.bookAhead \?/.test(readFileSync("src/components/PickCard.tsx", "utf8")), /pick\.setDates \?/.test(readFileSync("src/components/PickCard.tsx", "utf8"))], [true, true, true]);
check("the start page knows who has a baby",
  /childAgeGroups\.some\(\(age\) => ageSpan\(age\)\[0\] < 2\)[\s\S]*listOrder\(code \?\? null, baby,/.test(readFileSync("src/components/PickTiles.tsx", "utf8")), true);
check("no baby word is unused", Object.keys(BABY).filter((w) => !PICKS.some((p) => p.baby?.says.includes(w))), []);
none("hours only where they were compared: MIGO, All In and PiKo had others on their own page",
  PICKS.filter((p) => p.osm && ["migo", "all-in", "piko"].includes(p.id)));
const by = (id) => PICKS.find((p) => p.id === id);
check("New Year's Eve: MIGO is shut tomorrow, for certain", shutSoon(by("migo"), "2026-12-31"), { today: null, tomorrow: "date" });
check("an ordinary Thursday: tomorrow it usually is", shutSoon(by("migo"), "2027-01-07"), { today: null, tomorrow: "weekday" });
check("on a Monday the museums are", ["naturmusee", "mudam", "nationalmusee"].map((id) => shutSoon(by(id), "2027-01-11").today), ["weekday", "weekday", "weekday"]);
check("where nobody told us, nothing", shutSoon(by("lultzhausen"), "2026-12-31"), { today: null, tomorrow: null });
none("weekdays and dates are such", PICKS.filter((p) => p.shut?.some((d) => !(d >= 0 && d <= 6)) || p.shutOn?.some((d) => !/^[01]\d-[0-3]\d$/.test(d))));
none("dates are dates", PICKS.filter((p) => p.reopens !== undefined && !/^\d{4}-\d\d-\d\d$/.test(p.reopens)));

// --- the order ------------------------------------------------------------
const wiltz = { lat: 49.9663, lng: 5.9333 };
const rain = picksFor("rain", "2026-12-27", wiltz, distanceKm);
check("nearest first, where one can simply go", ids(rain)[0], "migo");
check("the museum that takes bookings only and the school's pool come behind those, and before what is shut",
  [ids(rain).slice(-3, -1).sort(), rain.at(-1).id], [["plomm", "wiltz-pool"], "piko"]);
const shutNow = picksFor("rain", "2027-01-06", wiltz, distanceKm, [], (p) => ({ migo: "shut", arkadium: "open", "all-in": "soon", lultzhausen: null })[p.id] ?? null);
check("what is over for today goes back as well", ids(shutNow).indexOf("migo") > ids(shutNow).indexOf("plomm"), true);
check("surely open, unknown, closing soon, shut", ["arkadium", "lultzhausen", "all-in", "migo"].map((id) => ids(shutNow).indexOf(id)).every((at, i, all) => i === 0 || at > all[i - 1]), true);
check("in the dark the sun door is not the first", listOrder(0, false, true)[0], "rain");
check("the hostel at the lake is not behind the far south", ids(rain).indexOf("lultzhausen") < 6, true);
check("the middle of a village is no address: the maps app gets the text",
  PICKS.filter((p) => p.village).every((p) => p.address && p.lat === undefined), true);
check("without a position the written order stands",
  ids(picksFor("rain", "2027-04-01", null, distanceKm)),
  ids(PICKS.filter((p) => p.lists.includes("rain")).sort((a, b) => Number(Boolean(a.bookAhead || a.fewHours)) - Number(Boolean(b.bookAhead || b.fewHours)))));

const winter = picksFor("sun", "2026-12-27", null, distanceKm);
check("Parc Merveilleux is closed in December", winter.find((p) => p.id === "parc-merveilleux").closed, true);
check("what is closed stands at the end", winter.at(-1).id, "parc-merveilleux");
check("on the day it reopens it is open",
  picksFor("sun", "2027-03-20", null, distanceKm).some((p) => p.closed), false);

// --- the page in their language, and prices ----------------------------------
check("French for a French family", pageFor("all-in", "fr", "x"), "https://www.visitluxembourg.com/fr/attraction/all-in-family-fun-center-heiderscheid");
check("German for Lëtzebuergesch, French for Portuguese", [pageFor("migo", "lb", "x"), pageFor("aquasud", "pt", "x").includes("/fr/")], ["https://www.migo.lu/de", true]);
check("where none is known, the usual one", [pageFor("yoyo", "fr", "https://www.yoyo.lu/"), pageFor("op-soltgen", "fr", undefined)], ["https://www.yoyo.lu/", undefined]);
none("a price says when it was read", PICKS.filter((p) => p.price && !(/^20\d\d-\d\d-\d\d$/.test(p.price.read) && p.price.child.length)));
const read = readFileSync("../backend/pick_hours.py", "utf8");
none("hours are read for places that are on the list", [...read.matchAll(/^    "([a-z-]+)": /gm)].map((m) => ({ id: m[1] })).filter(({ id }) => !by(id)));

// --- the same house on the map -------------------------------------------------
none("the map's entries lead to ours", Object.values(SAME_PLACE).filter((id) => !by(id)).map((id) => ({ id })));
none("and agree with the entry named in the list", PICKS.filter((p) => p.osm && SAME_PLACE[p.osm] !== p.id));

// --- the weather ----------------------------------------------------------
check("rain puts rain first", listOrder(61)[0], "rain");
check("snow too", listOrder(73)[0], "rain");
check("a clear sky puts sun first", listOrder(0)[0], "sun");
check("with a baby that door is first, and none is lost", [listOrder(61, true).slice(0, 2), listOrder(0, true).slice(0, 2), listOrder(0, true).length],
  [["baby", "rain"], ["baby", "sun"], PICK_LISTS.length]);
check("no forecast is no reason to hide a door", listOrder(null).length, PICK_LISTS.length);

// --- what the screen admits -------------------------------------------------
const screen = readFileSync("app/picks/[list].tsx", "utf8") + readFileSync("src/components/PickCard.tsx", "utf8");
check("it says to check before leaving", /t\("checkOpen", lang\)/.test(screen), true);
check("and shows that page to the reader", /pick-access-/.test(screen), true);
check("it calls the calmer list a recommendation", /calm: "calmNote"/.test(screen), true);
check("the start page has the doors", /<PickTiles \/>/.test(readFileSync("app/(tabs)/home.tsx", "utf8")), true);
const strings = readFileSync("src/i18n/strings.ts", "utf8");
for (const key of ["homeNeed", "pickRain", "pickSun", "pickCalm", "pickBaby", "babyNote", "babySource", "moreIdeas", "shutToday", "shutTomorrow", "shutTodayUsually", "shutTomorrowUsually", "shutOn", "setDates", "bookAhead", "checkOpen", "fromCanton", "hoursFromOsm", "reopens", "callFirst", "calmNote", "wheelchairNote", "accessSource", "website"]) {
  check(`${key} has Luxembourgish`, new RegExp(`\\n\\s+${key}:\\s+"`).test(strings), true);
}

none("every entry says what it is", PICKS.filter((p) => !WHAT[p.what]));
check("and no word for it is unused", Object.keys(WHAT).filter((w) => !PICKS.some((p) => p.what === w)), []);
const northern = picksFor("rain", "2026-12-30", null, distanceKm, homeCantons(["Wiltz"]));
check("a family from Wiltz sees what is there first", ids(northern).slice(0, 3), ["migo", "lultzhausen", "all-in"]);
const crib = picksFor("baby", "2026-12-30", null, distanceKm, homeCantons(["Wiltz"]));
check("with a baby near Wiltz", ids(crib).slice(0, 4), ["migo", "all-in", "fuussekaul", "eltereforum-marnach"]);
check("what is shut for the winter comes last", crib.at(-1).id, "sennesraich");
check("and no distance from a place it is not at", northern.every((p) => p.distanceKm === undefined), true);
const migo = northern.find((p) => p.id === "migo").fromHome;
check("but how far from its canton's town, by name", [Math.round(migo.km), migo.canton], [3, "Wiltz"]);
check("of two cantons the nearer one",
  picksFor("rain", "2026-12-30", null, distanceKm, homeCantons(["Wiltz", "Clervaux"])).find((p) => p.id === "arkadium").fromHome.canton, "Clervaux");
check("where the phone knows, only that counts", rain.every((p) => p.fromHome === undefined), true);
none("an OpenStreetMap entry is one", PICKS.filter((p) => p.osm && !/^osm:(node|way|relation)\/\d+$/.test(p.osm)));

console.log(failures === 0
  ? `  test-picks: all checks passed (${PICKS.length} places)`
  : `  test-picks: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
