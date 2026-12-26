// The six activity groups and their colours.
//
// A category that belongs to no group would make its events disappear the
// moment a reader chooses any group, without a word. A category in two groups
// would count them twice.
//
//   node --experimental-strip-types scripts/test-event-groups.mjs

import { readFileSync } from "node:fs";

import { contrast } from "../src/accents.ts";
import { EVENT_GROUPS, inGroups } from "../src/data/eventGroups.ts";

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
// 3 : 1 is WCAG's figure for a graphic that carries meaning.
for (const g of EVENT_GROUPS) {
  check(`${g.id} can be seen on white`, contrast(g.colour, "#FFFFFF") >= 3, true);
}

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
