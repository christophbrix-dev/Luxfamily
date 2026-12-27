// What the start page suggests, and what a card says about when it is.
//
//   node --experimental-strip-types scripts/test-home-picks.mjs

import { readFileSync } from "node:fs";

import { whenLabel } from "../src/utils/eventDates.ts";
import { HOME_CHIPS, homePicks, isForKids, weekend } from "../src/utils/homePicks.ts";

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) {
    failures += 1;
    console.log(`  FAIL  ${name}\n        expected ${e}, got ${a}`);
  }
}

const TODAY = "2026-12-22"; // a Tuesday
const same = (v) => ({ de: v, fr: v, en: v });
const event = (title, startDate, over = {}) => ({
  title: same(title), short: same(""), startDate, category: ["Culture"], ageStated: false, ageMax: 99, ...over,
});
const photo = (url) => Boolean(url);
const picks = (all, chip = "All", count) => homePicks(all, chip, TODAY, photo, count).map((p) => p.title.de);

// --- the start page ----------------------------------------------------------
check("something for children beats something sooner",
  picks([event("Pokerowend", TODAY), event("Kannertheater", "2026-12-24")], "All", 1), ["Kannertheater"]);
check("shown in the order they happen",
  picks([event("Kannertheater", "2026-12-24"), event("Concert", TODAY)]), ["Concert", "Kannertheater"]);
check("the same title once",
  picks([event("Bicherbus", TODAY), event("Bicherbus", "2026-12-23")]), ["Bicherbus"]);
check("one workshop announced in two languages",
  picks([event("Workshop: Feier", TODAY, { time: "09:00", town: "Luxembourg" }),
    event("Atelier: le feu", TODAY, { time: "09:00", town: "Luxembourg" })]).length, 1);
check("nothing that was called off",
  picks([event("Kannertheater", TODAY, { status: "cancelled" })]), []);
check("not next month", picks([event("Kannertheater", "2027-01-20")]), []);
check("an entry without a day is no suggestion", picks([event("Kannertheater", undefined)]), []);

// --- every chip can find something -------------------------------------------
const list = [
  event("Kannertheater", TODAY), event("Bal", "2026-12-26"), event("Bastelen", "2027-01-05", { category: ["Workshops"] }),
  event("Wanderung", "2027-01-06", { category: ["Nature"] }), event("Ausstellung", "2026-11-01", { endDate: "2027-01-31" }),
];
check("today, and what is still open today", picks(list, "Today"), ["Ausstellung", "Kannertheater"]);
check("this weekend", picks(list, "This weekend"), ["Ausstellung", "Bal"]);
check("workshops", picks(list, "Workshops"), ["Bastelen"]);
check("nature", picks(list, "Nature"), ["Wanderung"]);
check("kids", picks(list, "Kids"), ["Kannertheater"]);
const labels = readFileSync(new URL("../src/i18n/optionLabels.ts", import.meta.url), "utf8");
for (const chip of HOME_CHIPS) check(`${chip} is translated`, new RegExp(`\\n  "?${chip}"?:`).test(labels), true);

for (const status of ["cancelled", "postponed", "gone"]) {
  check(`${status} is translated`, new RegExp(`\n  ${status}:.*lb: "`).test(labels), true);
}

check("the weekend ahead", weekend(TODAY), ["2026-12-26", "2026-12-27"]);
check("on a Saturday it is now", weekend("2026-12-26"), ["2026-12-26", "2026-12-27"]);
check("on a Sunday, the rest of it", weekend("2026-12-27"), ["2026-12-27", "2026-12-27"]);

// --- for children ------------------------------------------------------------
check("an upper limit set for the whole house still counts",
  isForKids(event("X", TODAY, { ageStated: false, ageMax: 12 })), true);
check("a stated age", isForKids(event("X", TODAY, { ageStated: true, ageMax: 10 })), true);
check("a hall that lets six-year-olds in", isForKids(event("ABBA Gold", TODAY, { ageStated: true, ageMax: 99 })), false);
check("a default age is no statement", isForKids(event("X", TODAY)), false);
check("a cast list is not a game", isForKids(event("Theater", TODAY, { short: same("Et spille mat: …, Enfance") })), false);
check("contexte is not a conte", isForKids(event("X", TODAY, { short: same("Dans un contexte où") })), false);

// --- when --------------------------------------------------------------------
const words = { today: "Haut", tomorrow: "Muer", until: "Leeft bis", weekdays: ["So", "Mé", "Dë", "Më", "Do", "Fr", "Sa"] };
const when = (start_date, time, end_date) => whenLabel({ start_date, end_date }, time, TODAY, words);
check("today", when(TODAY, "19:30 - 21:00"), "Haut · 19:30");
check("tomorrow, no time", when("2026-12-23", ""), "Muer");
check("later", when("2026-12-26", "14:00"), "Sa 26.12. · 14:00");
check("already running", when("2026-11-01", "", "2027-01-31"), "Leeft bis 31.1.");
check("began, end unknown", when("2026-12-20", ""), "20.12.");

console.log(failures === 0 ? "  test-home-picks: all checks passed" : `  test-home-picks: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
