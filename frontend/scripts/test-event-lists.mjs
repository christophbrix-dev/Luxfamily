// Search, series, ages and the language of a description.
//
//   node --experimental-strip-types scripts/test-event-lists.mjs

import { COMMUNE_POINTS } from "../src/data/communePoints.ts";
import { LB_VILLAGES, townIn } from "../src/data/lbTowns.ts";
import { readFileSync } from "node:fs";

import { communeAsked, isAbroad, otherNames, townsBehind } from "../src/data/townNames.ts";
import { ageKnown, asked, foldSeries, found, meanings, placeGroupFor, plain, soldOut, suitsAges, withoutSoldOut } from "../src/utils/eventLists.ts";

import { titleMeans } from "../src/i18n/glossary.ts";

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) {
    failures += 1;
    console.log(`  FAIL  ${name}\n        expected ${e}, got ${a}`);
  }
}
const e = (title, over = {}) => ({ title: { de: title, fr: title }, short: { de: "" }, town: "Wiltz", canton: "Wiltz",
  start_date: "2027-01-02", age_min: 0, age_max: 99, age_source: "unknown", ...over });

check("without the accent", found(e("Visite au Musée"), "musee"), true);
check("with it", found(e("Visite au musee"), "Musée"), true);
check("the title in another language", found(e("Visit", { title: { de: "Visit for children", fr: "Visite pour enfants" } }), "enfants"), true);
check("two words, any order", found(e("Kannertheater zu Wooltz"), "wooltz kanner"), true);
check("by town", found(e("Concert"), "wiltz"), true);
check("by category", found(e("Concert"), "musek", ["Musek"]), true);
check("not everything", found(e("Concert"), "zirkus"), false);
check("an empty question", found(e("Concert"), "  "), true);

check("said in the title", ["Workshop (AUSGEBUCHT)", "Atelier (complet)", "Birds! (FULLY BOOKED)", "Ausgebucht: Yoga", "Yoga – ausverkauft", "Yoga COMPLET"]
  .map((s) => soldOut({ de: s })), [true, true, true, true, true, true]);
check("and not merely mentioned", ["Programme complété", "Petit-déjeuner complet", "Intégrale Beethoven, cycle complet",
  "Spectacle complet pour enfants", "Noch nicht ausgebucht", "Workshop"].map((s) => soldOut({ de: s })), [false, false, false, false, false, false]);
check("ß and œ", [found(e("Straßenfest"), "strassenfest"), found(e("Chœur d'enfants"), "choeur")], [true, true]);

check("three and six at once", [[4, 99], [0, 3], [9, 14], [0, 99]].map(([a, b]) =>
  suitsAges(e("x", { age_min: a, age_max: b }), ["0-3", "4-8"])), [true, true, false, true]);
check("15 and over", suitsAges(e("x", { age_min: 16 }), ["15+"]), true);
check("nothing ticked", suitsAges(e("x", { age_min: 60 }), []), true);
check("known or not", [ageKnown(e("x")), ageKnown(e("x", { age_source: "event" }))], [false, true]);

check("two houses, one word", foldSeries([e("Concert", { source_name: "A" }), e("Concert", { source_name: "B" })]).length, 2);
const folded = foldSeries([e("Kermesse"), e("Concert"), e("Kermesse", { start_date: "2027-01-03" }), e("KERMESSE", { town: "Esch" })]);
check("nine days of a fair are one entry, another town another", folded.map((f) => [f.event.title.de, f.event.town, f.later.length]),
  [["Kermesse", "Wiltz", 1], ["Concert", "Wiltz", 0], ["KERMESSE", "Esch", 0]]);


// --- the names people from here use ---------------------------------------------
const wiltz = { title: { de: "Repair Café" }, town: "Wiltz", canton: "Wiltz", start_date: "2027-01-23", age_min: 0, age_max: 99 };
const search = (q, e = wiltz) => found(e, q, [...asked(otherNames(e.town), q), ...asked(otherNames(e.canton), q)]);
check("Wolz, Klierf, Wanseler, Réiden", [search("Wolz"), search("klierf", { ...wiltz, town: "Clervaux", canton: "Clervaux" }),
  search("wanseler", { ...wiltz, town: "Winseler" }), search("reiden", { ...wiltz, town: "Rambrouch", canton: "Redange" }), search("repair wolz")],
[true, true, true, true, true]);
const inTown = (q, town) => search(q, { ...wiltz, town, canton: "Luxembourg" });
check("part of a name is not the name", [inTown("esch", "Fischbach"), inTown("esch", "Kopstal"), inTown("bad", "Mondorf-les-Bains"),
  inTown("park", "Parc Hosingen"), inTown("see", "Lac de la Haute-Sûre"), inTown("turm", "Weiler-la-Tour")], [false, false, false, false, false, false]);
check("its beginning is, and the whole of a longer one", [inTown("munner", "Mondorf-les-Bains"), inTown("bad mondorf", "Mondorf-les-Bains")], [true, true]);
check("and not elsewhere", [search("Klierf"), otherNames("Kirchberg"), otherNames(undefined)], [false, [], []]);
const communes = JSON.parse(readFileSync(new URL("../../backend/communes_lu.json", import.meta.url), "utf8"));
check("every commune's other names are known", communes.filter((c) => [c.name_lb, c.name_de, c.name_fr, ...(c.names ?? [])]
  .some((n) => n && plain(n) !== plain(c.name) && !otherNames(c.name).includes(n))).map((c) => c.name), []);

// --- the same word in another language ---------------------------------------------
const dorf = { ...wiltz, title: { de: "Chrëschtduerf – Weihnachtsdorf" } };
check("noël, natal, Christmas", ["noël", "Natal", "christmas"].map((q) => found(dorf, q)), [true, true, true]);
check("a word half typed asks for itself", [meanings("noe"), meanings("wolz")], [[], []]);
const says = (title, q) => found({ ...wiltz, title: { de: title } }, q);
check("no word inside another", [says("Zum Beispiel Vortrag", "Spielplatz"), says("Atelier zu Contern", "märchen"), says("Storytelling", "Contern"),
  says("Musée fermé le lundi", "Bauernhof"), says("Fussballspiel", "jeudi"), says("Cours prénatal", "Weihnachten"), says("Adventure Park", "noël")], [false, false, false, false, false, false, false]);
check("markets and games", [says("Chrëschtmaart", "marché"), says("Flohmarkt", "marché"), says("Spillnomëtteg", "jeux"), says("Zum Beispill", "jeux"), says("Kannertheater", "Kinderwagen")], [true, true, true, false, false]);
check("but a compound is found", [says("Neijoerschconcert", "Konzert"), says("Kannerfuesbal", "enfants"), says("Ferme pédagogique", "Bauernhof")], [true, true, true]);
check("and other words for nothing else", [found(dorf, "piscine"), found(wiltz, "noël")], [false, false]);
check("a pool is a place", ["piscine", "Schwimmbad", "musée", "Spillplaz", "ferme", "noël", "pi"].map(placeGroupFor), ["sport", "sport", "culture", "play", "animals", null, null]);

// --- names and languages on the card, January 2027 ---------------------------------
check("every commune by its own name", communes.filter((c) => townIn("lb", c.name) !== c.name_lb).map((c) => c.name), []);
check("every commune has its middle", communes.filter((c) => Math.hypot(COMMUNE_POINTS[c.name][0] - c.lat, COMMUNE_POINTS[c.name][1] - c.lng) > 0.001).length, 0);
check("a village by any name, and nothing else", ["Wanseler", "winseler", "Klierf", "Clerf", "trampoline", "Bastogne", "wi", "Winsel"].map((q) => communeAsked(q, Object.keys(COMMUNE_POINTS))), ["Winseler", "Winseler", "Clervaux", "Clervaux", null, null, null, null]);
check("parts of a commune, and cantons", ["Esch", "Réiden", "Bascharage", "Noertrange", "Hosingen", "Capellen"].map((q) => communeAsked(q, Object.keys(COMMUNE_POINTS))).filter((c) => !COMMUNE_POINTS[c]), []);
check("across the border", ["Bastogne", "Arlon", "St. Vith", "Prüm", "Wiltz", "Trierer Str"].map(isAbroad), [true, true, true, true, false, false]);
check("only in Lëtzebuergesch, and only what is known", [townIn("fr", "Clervaux"), townIn("lb", "Redange"), townIn("lb", "Kirchberg")], ["Clervaux", "Réiden", "Kirchberg"]);

{
  const ev = (title) => ({ title: { de: title }, start_date: "2027-01-02", age_min: 0, age_max: 99 });
  check("a Christmas market is a Weihnachtsdorf here", ["marché de noël", "Weihnachtsmarkt", "Chrëschtmaart"].map((q) => found(ev("Chrëschtduerf – Weihnachtsdorf"), q)), [true, true, true]);
  check("small words do not stand in the way", found(ev("Fête du village"), "la fête de village"), true);
  check("cinema is cinema", [found(ev("Kinosnomëtteg"), "cinéma"), found(ev("Subjectif Lune"), "kino"), found(ev("Kammerata"), "kino")], [true, false, false]);
}
check("the map's name behind theirs", [townsBehind("Wanseler", LB_VILLAGES), townsBehind("Eeschw", LB_VILLAGES), townsBehind("Housen", LB_VILLAGES).includes("Hosingen"), townsBehind("Winseler", LB_VILLAGES), townsBehind("Wa", LB_VILLAGES)],
  [["Winseler"], ["Eschweiler"], true, [], []]);
check("a title explained, where the word is clear", [titleMeans("Kannerfasbal zu Boxer", "fr"), titleMeans("Bicherbus", "de"), titleMeans("Minnie Maus Bal", "fr"), titleMeans("Kannerfuesbal", "lb"), titleMeans("Flohmarkt – Floumaart", "de")],
  ["bal de carnaval pour enfants", "Bücherbus, eine fahrende Bibliothek", "", "", ""]);
check("full, said once", ["Brunch (0-9 mois) (complet)", "Atelier – AUSGEBUCHT", "Petit-déjeuner complet", "(ausgebucht)"].map(withoutSoldOut), ["Brunch (0-9 mois)", "Atelier", "Petit-déjeuner complet", "(ausgebucht)"]);
if (failures) process.exit(1);
console.log("  test-event-lists: all checks passed");
