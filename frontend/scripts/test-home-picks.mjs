// What the start page suggests, and what a card says about when it is.
//
//   node --experimental-strip-types scripts/test-home-picks.mjs

import { readFileSync } from "node:fs";

import { interestsFor, PERSONAS } from "../src/data/onboarding.ts";
import { cantonAffinity, homePoints } from "../src/utils/cantons.ts";
import { begunAt, isGone, isOver, lastDay, tooLateToday, whenLabel } from "../src/utils/eventDates.ts";
import { agesText, ageSpan, forReader, HOME_CHIPS, homePicks, isForKids, kidsAges, nextWeekend, notRuledOut, notWithSmall, notFor, onlyFor, openFrom, weekend } from "../src/utils/homePicks.ts";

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
  title: same(title), short: same(""), startDate, category: ["Culture"], ageStated: false, ageMin: 0, ageMax: 99, ...over,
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

// --- the answers from the onboarding ----------------------------------------
const forAges = (all, ages, count) => homePicks(all, "All", TODAY, photo, count, ages).map((p) => p.title.de);
const baby = kidsAges("family", ["0-3"]), none = kidsAges("couple", []);
check("a family's ages", kidsAges("family", ["9-14", "0-3"]), [[0, 3], [9, 14]]);
check("teenagers", kidsAges("family", ["15+"]), [[15, 18]]);
check("no children", none, []);
check("skipped is not the same as none", [kidsAges("skipped", []), kidsAges(null, []), kidsAges("family", [])], [null, null, null]);
for (const [groups, text] of [[["0-3"], "0-3"], [["0-3", "4-8"], "0-8"], [["0-3", "9-14"], "0-3, 9-14"], [["15+", "9-14"], "9+"], [["0-3", "4-8", "9-14", "15+"], "0-18"]]) {
  check(`${groups} in words`, agesText(kidsAges("family", groups)), text);
}
const fromFour = event("Kannertheater", TODAY, { ageStated: true, ageMin: 4, ageMax: 99 });
check("from 4 is nothing for a baby", forAges([fromFour], baby), []);
check("but it is for a brother of five", forAges([fromFour], kidsAges("family", ["0-3", "4-8"])), ["Kannertheater"]);
check("nobody asked, nothing dropped", forAges([fromFour], null), ["Kannertheater"]);
check("a house's standing rule only moves it back",
  forAges([event("Kannerconcert", TODAY, { ageMin: 6 }), event("Kannertheater", "2026-12-23")], baby, 1), ["Kannertheater"]);
check("and does not drop it", forAges([event("Kannerconcert", TODAY, { ageMin: 6 })], baby), ["Kannerconcert"]);
const both = [event("Concert", TODAY), event("Kannertheater", "2026-12-23")];
check("without children the sooner one wins", forAges(both, none, 1), ["Concert"]);
check("with a teenager too", forAges(both, kidsAges("family", ["15+"]), 1), ["Concert"]);
check("with a small child it does not", forAges(both, baby, 1), ["Kannertheater"]);
check("from 9 on", [["9-14", "15+"], ["0-3", "15+"], ["0-3"]].map((g) => openFrom(kidsAges("family", g))), [9, null, null]);
check("a tourist was not asked", [kidsAges("tourist", []), kidsAges("senior", [])], [null, null]);
check("nearby goes by the same rule", [notRuledOut(fromFour, baby), notRuledOut(fromFour, null)], [false, true]);

// --- the reader's own corner --------------------------------------------------
const wiltz = (canton) => cantonAffinity(canton, ["Wiltz"]);
const near = (all, count, ages = baby) => homePicks(all, "All", TODAY, photo, count, ages, wiltz).map((p) => p.title.de);
check("at home beats the capital, even a day later",
  near([event("Expo", TODAY, { canton: "Luxembourg", image: "x" }), event("Promenade", "2026-12-23", { canton: "Wiltz" })], 1, null), ["Promenade"]);
check("next door beats the capital too",
  near([event("Expo", TODAY, { canton: "Luxembourg" }), event("Atelier", TODAY, { canton: "Clervaux" })], 1, null), ["Atelier"]);
check("a play at eight in the evening is not for a three-year-old",
  near([event("Kannerconcert", TODAY, { time: "20:00" }), event("Kannerexpo", TODAY, { time: "14:00" })], 2, kidsAges("family", ["0-3"])), ["Kannerexpo"]);
check("no home, an unknown one, and half the country",
  [homePoints([]), homePoints(["Atlantis"]), homePoints(["Wiltz", "Clervaux", "Vianden", "Diekirch", "Remich"])], [[], [], []]);
check("two cantons stay two places", homePoints(["Wiltz", "Remich"]),
  [{ lat: 49.9663, lng: 5.9333 }, { lat: 49.5453, lng: 6.3667 }]);

check("no games night among the children's events",
  homePicks([event("Spillowend", TODAY, { time: "19:00 - 22:30" }), event("Spillnomëtteg", TODAY, { time: "14:00" })],
    "Kids", TODAY, photo).map((p) => p.title.de), ["Spillnomëtteg"]);

const preset = (id) => PERSONAS.find((p) => p.id === id).defaultInterests;
check("interests ticked in advance change with the persona",
  interestsFor("couple", "family", [...preset("family")].reverse()), preset("couple"));
check("interests somebody chose stay", interestsFor("couple", "family", ["animals"]), ["animals"]);
check("the first choice fills them in", interestsFor("family", null, []), preset("family"));
const code = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
check("changing the answers does not clear them first",
  /resetOnboarding/.test(code("app/(tabs)/profile.tsx") + code("app/(tabs)/home.tsx") + code("src/contexts/AppContext.tsx")), false);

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

check("a family that is invited",
  ["Ferientage für die ganze Familie", "Ein Familienstück", "un spectacle pour toute la famille", "Spaass fir d'Famill", "für Groß und Klein"]
    .map((s) => isForKids(event("X", TODAY, { short: same(s) }))), [true, true, true, true, true]);
check("a family that a play is about", isForKids(event("X", TODAY, { short: same("La famille est quelque part") })), false);

// --- what is over, and tomorrow -----------------------------------------------
const evening = new Date(2026, 11, 22, 18, 10);
const late = (time, end_date, start_date = TODAY) => tooLateToday({ start_date, end_date, time }, evening);
check("too late to set out for", ["09:00", "16:10", "16:11", "20:00", "", "09:00 - 11:00", "15:00 - 19:30", "17:00 - 03:00"].map((s) => late(s)),
  [true, true, false, false, false, true, false, false]);
check("fifty minutes are left, or a workshop has begun", ["15:00 - 19:00", "17:30 - 20:00", "18:30 - 20:30"].map((time) => tooLateToday({ start_date: TODAY, time, category: ["Workshops"] }, evening)), [true, true, false]);
check("a flea market or an exhibition one can still go to", [tooLateToday({ start_date: TODAY, time: "17:30 - 20:00", category: ["Festivals"] }, evening), tooLateToday({ start_date: "2026-12-01", end_date: "2027-02-28", time: "17:30 - 20:00", category: ["Workshops"] }, evening)], [false, false]);
const only = (time, over = {}) => ({ start_date: TODAY, time, ...over });
check("gone from the lists of today", [isGone(only("09:00"), evening), isGone(only("20:00"), evening), isGone(only("10:00 - 18:30", { end_date: "2026-12-24" }), evening), isGone({ start_date: "2026-12-23", time: "09:00" }, evening)], [true, false, false, false]);
check("its own page says that it has begun", [begunAt(only("16:30 - 22:00"), evening), begunAt(only("20:00"), evening), begunAt(only("09:00 - 11:00"), evening), begunAt(only(""), evening)], ["16:30", null, null, null]);
check("an exhibition that only says when it opens, and hours with a remark",
  [late("10:00", "2027-01-20"), late("10:00 - 18:00 (closed Mondays)")], [false, false]);
const party = { start_date: "2026-12-31", end_date: "2027-01-01", time: "21:00 - 03:00" };
check("one night with two dates", [lastDay(party), lastDay({ ...party, end_date: "2027-01-05" })], ["2026-12-31", "2027-01-05"]);
const at = (d, h) => new Date(2027, 0, d, h);
check("a New Year's party at one, at three, in the afternoon",
  [isOver(party, at(1, 1)), isOver(party, at(1, 3)), isOver(party, at(1, 14)), isOver({ ...party, end_date: "2026-12-31" }, at(1, 1)),
    isOver({ ...party, time: "20:00 - 00:00" }, at(1, 0))], [false, true, true, false, true]);
const over = (start_date, time, end_date) => isOver({ start_date, end_date, time }, evening);
check("over this morning, yesterday; not tomorrow, not an exhibition, not one without an end",
  [over(TODAY, "09:00 - 11:00"), over("2026-12-20", "", "2026-12-21"), over("2026-12-23", "09:00 - 11:00"),
    over("2026-12-01", "10:00 - 18:00", "2027-01-31"), over("2026-12-20", "09:00 - 11:00")], [true, true, false, false, false]);
const atSix = (all, chip = "All", ages = null) => homePicks(all, chip, TODAY, photo, 4, ages, undefined,
  (p) => tooLateToday({ start_date: p.startDate, end_date: p.endDate, time: p.time }, evening)).map((p) => p.title.de);
const day = [event("Kaffi", TODAY, { time: "09:00 - 11:00" }), event("Kannerowend", TODAY, { time: "18:30" }),
  event("Kannertheater", "2026-12-23", { time: "15:00" }), event("Bastelen", "2026-12-23", { time: "09:30" }),
  event("Ausstellung", "2026-11-01", { time: "10:00 - 18:00", endDate: "2027-01-31" })];
check("in the evening, what was this morning is gone", atSix(day), ["Ausstellung", "Kannerowend", "Bastelen", "Kannertheater"]);
check("today is what is left of it", atSix(day, "Today"), ["Kannerowend"]);
check("tomorrow, by the clock", atSix(day, "Tomorrow"), ["Ausstellung", "Bastelen", "Kannertheater"]);

check("nothing left today is better than chicken wings", atSix([event("CHICKEN WINGS ALL YOU CAN EAT!", TODAY)], "Today", kidsAges("family", ["0-3"])), []);

// --- for you -------------------------------------------------------------------
const small = kidsAges("family", ["0-3", "4-8"]);
const mine = (title, over = {}) => forReader(event(title, TODAY, over), small);
check("not for a family with small children", [mine("Kaffee-Treff"), mine("Wandern (12km)"), mine("Gletzbal"),
  mine("Kannerowend", { time: "20:00" }), mine("Programm Zooschule – Kinder")], [false, false, false, false, false]);
check("for them", [mine("Kannerfuesbal"), mine("Atelier", { ageStated: true, ageMin: 4, ageMax: 10 }),
  mine("X", { short: same("für die ganze Familie") })], [true, true, true]);
check("a grown-up's word beside children is no reason to hide it", [
  mine("Familientag", { short: same("Spaß für Kinder, Eltern und Senioren") }), mine("Weihnachtsmarkt", { short: same("Glühwein, Kinder basteln") }),
  mine("Atelier", { short: same("Metallwerkstatt"), ageStated: true, ageMin: 4, ageMax: 8 }), mine("Handbal Jugend"),
  mine("Stage vacances scolaires", { ageStated: true, ageMin: 4, ageMax: 8 }),
  mine("X", { short: same("für die ganze Familie".normalize("NFD")) }), mine("Ein Familienstück".normalize("NFD"))], [true, true, true, true, true, true, true]);
check("a troupe called family, a championship for juniors", ["Dîner-Spectacle mat der Fada's Family", "Championnat (Jugend & Seniors)"].map((s) => mine(s)), [false, false]);
check("two good ideas rather than four odd ones",
  [["All"], ["Today"], ["Nature"]].map(([chip]) => homePicks([event("Vienne, laboratoire du logement social", TODAY), event("Wandern (12km)", TODAY, { category: ["Nature"] }),
    event("Kannertheater", TODAY)], chip, TODAY, photo, 4, small).map((p) => p.title.de)), [["Kannertheater"], ["Kannertheater"], []]);
check("asked for nature, a walk nobody gave an age to is one", homePicks([event("Dräikinnekswanderung", TODAY, { category: ["Nature"] })],
  "Nature", TODAY, photo, 4, small).length, 1);
check("a championship that says it is for children is", isForKids(event("Championnat Judo U14", TODAY, { ageStated: true, ageMin: 9, ageMax: 14 })), true);
check("other words for the young", ["Krabbelgrupp", "Atelier bébé", "Journée des jeunes", "Minnie Maus Bal"].map((s) => mine(s)), [true, true, true, true]);
check("a corner for teenagers and a meeting of twins are for some", ["Youth Corner | Polaroid", "Zwillingstreffen", "Jugendturnéier an der Hal"].map((s) => mine(s)), [false, false, false]);
check("young pianists play for everybody", mine("JEUNES PIANISTES + BEETHOVEN"), false);
check("whoever has no children keeps all of it", [none, null, kidsAges("family", ["15+"])].map((a) => forReader(event("Wandern", TODAY), a)), [true, true, true]);
check("an ice bath with a good picture around the corner is not the first idea",
  near([event("Äisbueden", TODAY, { canton: "Wiltz", image: "x", short: same("Stau") }), event("Kannertheater", TODAY, { canton: "Luxembourg" })], 1, small), ["Kannertheater"]);

// --- what they asked for -------------------------------------------------------
const dear = event("Kannertheater", TODAY, { priceAdult: 20 }), gratis = event("Kannerfest", TODAY, { priceAdult: 0 }), unsaid = event("Spillnomëtteg", TODAY);
const paying = (most) => homePicks([dear, gratis, unsaid], "All", TODAY, photo, 4, null, () => 0, () => false, most).map((p) => p.title.de).sort();
check("only free: nothing for 20 €, and no price is no price", paying(0), ["Kannerfest", "Spillnomëtteg"]);
check("up to 15 €", paying(15), ["Kannerfest", "Spillnomëtteg"]);
check("any price", paying(null).length, 3);
check("only free finds first what says so", homePicks([unsaid, gratis], "All", TODAY, photo, 1, null, () => 0, () => false, 0)[0].title.de, "Kannerfest");
check("a workshop from six on is for one of the two", [onlyFor({ ageStated: true, ageMin: 6, ageMax: 12 }, ["3", "6"]), onlyFor({ ageStated: true, ageMin: 3, ageMax: 99 }, ["3", "6"]),
  onlyFor({ ageStated: false, ageMin: 6, ageMax: 99 }, ["3", "6"]), onlyFor({ ageStated: true, ageMin: 6, ageMax: 12 }, ["4-8"])], [["6"], [], [], []]);
check("what suits both comes before it", forAges([event("Kannerwierkstat", TODAY, { ageStated: true, ageMin: 6, ageMax: 12 }), event("Kannertheater", TODAY, { ageStated: true, ageMin: 3, ageMax: 99 })],
  kidsAges("family", ["3", "6"]), 1), ["Kannertheater"]);
check("six to eight kilometres are no walk at three", homePicks([event("Wandern (6-8 km)", TODAY, { category: ["Nature"] }), event("Spadséiergang, 3 km", TODAY, { category: ["Nature"] })],
  "Nature", TODAY, photo, 4, kidsAges("family", ["3", "6"])).map((p) => p.title.de), ["Spadséiergang, 3 km"]);

check("twelve kilometres that only the long text names", homePicks([event("Wanterfeeling", TODAY, { category: ["Nature"], walkKm: 6 }), event("Naturspaziergang", TODAY, { category: ["Nature"], walkKm: 3 })],
  "Nature", TODAY, photo, 4, kidsAges("family", ["3", "6"])).map((p) => p.title.de), ["Naturspaziergang"]);
check("and who it is not for", [notFor({ ageStated: true, ageMin: 6, ageMax: 12 }, ["3", "6"]), notFor({ ageStated: true, ageMin: 0, ageMax: 12 }, ["3", "6"])], [["3"], []]);

const belt = event("Vom Leder zum Gürtel", TODAY, { category: ["Workshops"], image: "x" });
const farm = event("Wanterzauber", TODAY, { category: ["Festivals"], short: same("Weihnachts-Ateliers für die ganze Familie") });
const crafts = (all) => homePicks(all, "Workshops", TODAY, photo, 4, kidsAges("family", ["3", "6"])).map((p) => p.title.de);
check("no belt for 75 € beside the crafts for children", [crafts([belt, farm]), crafts([belt])], [["Wanterzauber"], ["Vom Leder zum Gürtel"]]);
check("and one that is over for today does not empty the list", homePicks([event("Kannerbastelen", TODAY, { category: ["Workshops"] }), belt], "Workshops", TODAY, photo, 4, kidsAges("family", ["3"]), undefined, (p) => p.title.de === "Kannerbastelen").length, 1);
check("a series of concerts is no game", ["Heemspill Featured", "Zum Beispill", "Spillnomëtteg", "Puppespill"].map((name) => isForKids(event(name, TODAY))), [false, false, true, true]);

// --- when --------------------------------------------------------------------
const words = { today: "Haut", tomorrow: "Muer", until: "Leeft bis", weekdays: ["So", "Mé", "Dë", "Më", "Do", "Fr", "Sa"] };
const when = (start_date, time, end_date) => whenLabel({ start_date, end_date }, time, TODAY, words);
check("today", when(TODAY, "19:30 - 21:00"), "Haut · 19:30");
check("tomorrow, no time", when("2026-12-23", ""), "Muer");
check("later", when("2026-12-26", "14:00"), "Sa 26.12. · 14:00");
const live = (time, clock, end) => whenLabel({ start_date: TODAY, end_date: end }, time, TODAY, { ...words, running: "Leeft nach, bis {time}", since: "zanter {time}" }, new Date(`${TODAY}T${clock}:00`));
check("begun, and until when", [live("16:30 - 22:00", "18:30"), live("16:30", "18:00"), live("16:30 - 22:00", "15:00"), live("10:00", "20:30"), live("11:00", "12:00", "2026-12-23")],
  ["Leeft nach, bis 22:00", "Haut · zanter 16:30", "Haut · 16:30", "Haut · 10:00", "Haut – 23.12."]);
check("already running", when("2026-11-01", "", "2027-01-31"), "Leeft bis 31.1.");
check("began, end unknown", when("2026-12-20", ""), "20.12.");

// --- the age of each child, January 2027 -------------------------------------------
const girls = kidsAges("family", ["6", "3"]);
check("three and six", [girls, agesText(girls), agesText(kidsAges("family", ["3", "4"])), ageSpan("15+"), ageSpan("0-3")], [[[3, 3], [6, 6]], "3, 6", "3-4", [15, 18], [0, 3]]);
const stated = (title, from, to) => event(title, TODAY, { ageStated: true, ageMin: from, ageMax: to });
check("no circle for babies, no workshop from seven", [stated("Krabbelgruppe", 0, 1), stated("BeeSecure fir Kanner", 7, 9), stated("Salzteig", 5, 99), stated("Spielgruppe", 1, 4)]
  .map((e) => forReader(e, girls)), [false, false, true, true]);
check("a ball until three is not under 'up to eight'", [notWithSmall(event("Gletzbal", TODAY, { time: "19:00 - 03:00" }), 8), notWithSmall(event("Gletzbal", TODAY, { time: "19:00 - 03:00" }), 18),
  notWithSmall(event("Kannerfuesbal", TODAY, { time: "14:00" }), 8), notWithSmall(event("Concert", TODAY, { time: "20:00" }), 8), notWithSmall(event("Expo", TODAY, { time: "10:00" }), 8)], [true, false, false, true, false]);
check("the bonfire stays for those from nine on", [8, 14].map((old) => notWithSmall(event("Buergbrennen", TODAY, { time: "19:00" }), old)), [true, false]);
check("the weekend after", [nextWeekend("2027-01-02"), nextWeekend("2027-01-03"), nextWeekend("2027-01-06")], [["2027-01-09", "2027-01-10"], ["2027-01-09", "2027-01-10"], ["2027-01-16", "2027-01-17"]]);

console.log(failures === 0 ? "  test-home-picks: all checks passed" : `  test-home-picks: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
