// The six activity groups and their colours.
//
// A category that belongs to no group would make its events disappear the
// moment a reader chooses any group, without a word. A category in two groups
// would count them twice.
//
//   node --experimental-strip-types scripts/test-event-groups.mjs

import { readFileSync } from "node:fs";

import { contrast } from "../src/accents.ts";
import {
  EVENT_GROUPS, NEUTRAL, PLACE_GROUPS, TRAILS, inGroups, lookOf, lookOfPlace,
} from "../src/data/eventGroups.ts";

let failures = 0;
function check(name, actual, expected) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures += 1;
    console.log(`  FAIL  ${name}\n        expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

const source = readFileSync("src/data/places.ts", "utf8");
const categories = [...source.match(/export const CATEGORIES = \[([^\]]*)\]/)[1].matchAll(/"([^"]+)"/g)]
  .map((m) => m[1]);
check("the categories were found", categories.length > 5, true);
check("every category is in exactly one group",
  EVENT_GROUPS.flatMap((g) => [...g.categories]).sort(), [...categories].sort());

for (const key of ["id", "sign", "colour"]) {
  check(`no two groups share a ${key}`, new Set(EVENT_GROUPS.map((g) => g[key])).size, EVENT_GROUPS.length);
}
// The bubbles write a white number on the colour, and the dashed ones write the
// colour on white: 4.5 : 1 either way.
for (const colour of new Set([...EVENT_GROUPS, ...PLACE_GROUPS].map((g) => g.colour).concat(NEUTRAL))) {
  check(`${colour} carries a white number`, contrast(colour, "#FFFFFF") >= 4.5, true);
}

// --- how one event or place looks -----------------------------------------
const of = (id) => EVENT_GROUPS.find((g) => g.id === id).colour;
check("a concert is violet", lookOf(["Music"]).colour, of("music"));
check("with two groups the first category decides", lookOf(["Food", "Music"]).colour, of("festive"));
check("unless the reader chose the other", lookOf(["Food", "Music"], ["music"]).colour, of("music"));
check("no category is no colour, not somebody else's", lookOf([]).colour, NEUTRAL);
check("a playground has the colour of play and sport", lookOfPlace("playground", "play").colour, of("active"));
check("a look brings no id of its own, which would overwrite the place's",
  [lookOfPlace("playground", "play"), lookOfPlace("hiking_route", "hike"), lookOf(["Music"])].some((l) => "id" in l), false);
check("hiking and cycling differ in more than colour",
  TRAILS.hiking.colour !== TRAILS.cycling.colour && TRAILS.hiking.dash !== TRAILS.cycling.dash, true);
check("a trail is a trail, whatever its group", lookOfPlace("cycle_route", "hike").colour, TRAILS.cycling.colour);

// The map knows no colours of its own, or the two would drift apart.
const map = readFileSync("src/components/leafletHtml.ts", "utf8");
// On the inverted dark tiles violet and slate nearly vanish by themselves.
check("bubbles and trails are set off from the map in white",
  /\.wat-ring \{[^}]*0 0 0 2px #FFFFFF/.test(map) && /color: "#FFFFFF", weight: 7/.test(map), true);
check("events are round and places square", /\.wat-pin\.place \{[^}]*border-radius: 9px/.test(map), true);
check("a mixed bubble takes no side", /every\(\(m\) => m\.options\.colour === first\) \? first : MIXED/.test(map), true);
// The ring, run rather than read: two of three are music, so 240 degrees.
const ring = map.slice(map.indexOf("const MIXED"), map.indexOf("const cluster = L.markerClusterGroup"));
const bubble = new Function(`${ring}; return bubbleHtml;`)();
const pins = (...colours) => colours.map((colour) => ({ options: { colour } }));
check("the ring is divided by what is inside",
  bubble(pins("#111111", "#222222", "#111111")).includes("#111111 0.0deg 240.0deg,#222222 240.0deg 360.0deg"), true);
check("the number is how many there are", bubble(pins("#111111", "#222222")).includes("<span>2</span>"), true);
check("and its neutral is this one", map.includes(`const MIXED = "${NEUTRAL}"`), true);

check("nothing chosen shows everything", inGroups(["Music"], []), true);
check("nothing chosen shows even an event without a category", inGroups([], []), true);
check("a concert is music", inGroups(["Music"], ["music"]), true);
check("a concert is not nature", inGroups(["Music"], ["nature"]), false);
check("two groups show both", inGroups(["Water"], ["music", "nature"]), true);
check("an event in two groups is found by either", inGroups(["Music", "Food"], ["festive"]), true);
check("an event without a category is in no group", inGroups(undefined, ["music"]), false);

console.log(failures === 0
  ? "  test-event-groups: all checks passed"
  : `  test-event-groups: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
