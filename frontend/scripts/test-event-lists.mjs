// Search, series, ages and the language of a description.
//
//   node --experimental-strip-types scripts/test-event-lists.mjs

import { readFileSync } from "node:fs";

import { otherNames } from "../src/data/townNames.ts";
import { ageKnown, asked, foldSeries, found, meanings, placeGroupFor, plain, soldOut, suitsAges, writtenIn } from "../src/utils/eventLists.ts";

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

check("Lëtzebuergesch", writtenIn("E bësse Keelt, vill Courage an e grousst Häerz fir de gudden Zweck! Mir ginn an de Stau a sammelen fir den Télévie, dat ass och fir Kanner."), "lb");
check("German", writtenIn("Vorfreude auf Weihnachten und kreative Ferientage für die ganze Familie in Munshausen mit fünf Ateliers und einer Kutschfahrt."), "de");
check("French", writtenIn("Promenade guidée avec guide et ravitaillement pour les enfants et les parents dans la forêt, avec une pause au chalet."), "fr");
check("English", writtenIn("Through its collection, exhibitions, programmes and partnerships, the museum aims to advance its mission to collect and to present."), "en");
check("two below each other say nothing", writtenIn("Mir ginn an de Bësch mat de Kanner fir ze spillen an ze sangen, dat ass gratis. Nous allons dans la forêt avec les enfants pour jouer et chanter, c'est gratuit pour les familles."), null);
check("too short to tell", writtenIn("Concert mam Orchester"), null);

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
check("a word half typed asks for itself", [meanings("noe"), meanings("wolz")], [["noe"], ["wolz"]]);
check("and other words for nothing else", [found(dorf, "piscine"), found(wiltz, "noël")], [false, false]);
check("a pool is a place", ["piscine", "Schwimmbad", "musée", "Spillplaz", "ferme", "noël", "pi"].map(placeGroupFor), ["sport", "sport", "culture", "play", "animals", null, null]);
check("full of dates and prices, with a French price line", writtenIn("Vorfreude auf Weihnachten und kreative Ferientage für die ganze Familie: 05.–06.12. | 12.–13.12. täglich vom 21.12.2026 bis 03.01.2027 Tarif: Demi-journée (09h30 – 12h00) 20€, Journée complète 24€, Enfants de moins de 3 ans"), "de");
check("Lëtzebuergesch that begins with names", writtenIn("D'Philharmonie Esch-Sauer invitéiert häerzlech op hieren traditionelle Neijoerschconcert an der Kierch, mat der Chorale an dem Orchester."), "lb");

if (failures) process.exit(1);
console.log("  test-event-lists: all checks passed");
