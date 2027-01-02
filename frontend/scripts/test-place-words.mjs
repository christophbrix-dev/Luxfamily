// Places without a name, and opening hours, in the reader's language.
//
//   node --experimental-strip-types scripts/test-place-words.mjs

import { readFileSync } from "node:fs";

import { placeName, placeTitle, readableHours } from "../src/utils/placeWords.ts";

let failures = 0;
function check(name, actual, expected) {
  if (actual !== expected) {
    failures += 1;
    console.log(`  FAIL  ${name}\n        expected ${expected}, got ${actual}`);
  }
}

check("no name, with a town", placeName("Spielplatz, Winseler", "Spielplatz", "Spillplaz"), "Spillplaz, Winseler");
check("no name at all", placeName("Spielplatz", "Spielplatz", "Spillplaz"), "Spillplaz");
check("a real name that begins alike", placeName("Spielplatz am See", "Spielplatz", "Spillplaz"), "Spielplatz am See");
check("a real name", placeName("Beim Kierfecht", "Spielplatz", "Spillplaz"), "Beim Kierfecht");
check("before the categories have loaded", placeName("Spielplatz, Wiltz", undefined, undefined), "Spielplatz, Wiltz");

const town = (name) => ({ Erpeldange: "Ierpeldeng", Wiltz: "Wolz" })[name] ?? name;
check("no name, but a street and a village", placeTitle({ name: "Spielplatz, Wiltz", commune: "Wiltz", village: "Erpeldange", near_street: "An der Gaass" }, "Spielplatz", "Spillplaz", town), "Spillplaz, An der Gaass, Ierpeldeng");
check("no name and no village yet", placeTitle({ name: "Spielplatz, Wiltz", commune: "Wiltz" }, "Spielplatz", "Spillplaz", town), "Spillplaz, Wolz");
check("a name is a name", placeTitle({ name: "SpillPark KAUL", commune: "Wiltz", village: "Wiltz", near_street: "Campingstrooss" }, "Spielplatz", "Spillplaz", town), "SpillPark KAUL");
check("written by hand", readableHours("misc; Sat-Sun 10:00-17:00", "de"), "Sa-So 10:00-17:00");
check("Lëtzebuergesch", readableHours("Mo-Su,PH 08:00-18:00+", "lb"), "Méi-So, Feierdeeg 08:00-18:00+");
check("French", readableHours("Tu-Su 10:00-18:00; PH off", "fr"), "mar-dim 10:00-18:00 · jours fériés fermé");
check("Portuguese", readableHours("Mo,We 14:00-16:00", "pt"), "seg, qua 14:00-16:00");
check("round the clock", readableHours("24/7", "de"), "immer offen");
check("round the clock, but not on holidays", readableHours("24/7; PH off", "lb"), "ëmmer op · Feierdeeg zou");
check("March is not Tuesday", readableHours("Mar-Oct Tu-Su 10:00-18:00", "fr"), "mars-oct. mar-dim 10:00-18:00");
check("what it does not know it leaves alone", readableHours("Apr-Oct: sunrise-sunset", "lb"), "Abr.-Okt.: sunrise-sunset");
check("a remark is left as written", readableHours('Sa 10:00-12:00 "sauf jours off, Sa sur rendez-vous"', "lb"),
  'Sa 10:00-12:00 "sauf jours off, Sa sur rendez-vous"');

// --- one way of addressing the reader -----------------------------------------
const texts = readFileSync("src/i18n/strings.ts", "utf8") + readFileSync("src/data/onboarding.ts", "utf8");
const all = (lang) => [...texts.matchAll(new RegExp(`\\b${lang}:\\s*"([^"]*)"`, "g"))].map((m) => m[1]);
const overrides = [...texts.slice(texts.indexOf("LB_OVERRIDES")).matchAll(/^ {2}\w+:\s*\n?\s*"([^"]*)"/gm)].map((m) => m[1]);
const tu = /(?<!\p{L})(?:(?:tu|toi|ton|ta|tes|te|choisis|retire|touche|essaie|réponds|vérifie|entre|ajoute)(?!\p{L})|t['’]\p{L})/iu;
for (const s of ["Qu'est-ce qui t'intéresse ?", "Choisis-en au moins 3.", "Retire un filtre ci-dessus.", "ton profil"]) {
  check(`"${s}" would be noticed`, tu.test(s), true);
}
check("French says vous", all("fr").filter((s) => tu.test(s)).join(" / "), "");
check("Lëtzebuergesch says du",
  [...all("lb"), ...overrides].filter((s) => /(?<!\p{L})(dir braucht|braucht dir|Dir|Iech|Ären?|Äert|är|Är|äre|Kuckt|Wielt|Frot|Fëllt|Beäntwert|Gitt|Probéiert)(?!\p{L})/u.test(s)).join(" / "), "");
// The labels in Lëtzebuergesch used to be the German ones, and a count of
// filled fields called that complete.
const german = /(?<!\p{L})(Spielpl|Tiere|Konzerte|Kunst|Wahrzeichen|Feinschmecker|Essen|kostenlos|Weinproben|Führungen|Kleinkind|Jugendliche|Interessen|Zurück|geht's|Samstag|Sonntag|Wandern(?!\p{L})|Kinder|Jugend(?!lech))/iu;
check("no German left in the onboarding",
  [...readFileSync("src/data/onboarding.ts", "utf8").matchAll(/\blb:\s*"([^"]*)"/g)].map((m) => m[1]).filter((s) => german.test(s)).join(" / "), "");

// A search and replace meant for Lëtzebuergesch once turned "Erscheinungsbild" into "Ausgesinnsbild".
check("no Lëtzebuergesch in the German", all("de").filter((s) => /ë|Ausgesinn|(?<!\p{L})(ihr|euch|eure|euer)(?!\p{L})/iu.test(s)).join(" / "), "");

if (failures) process.exit(1);
console.log("  test-place-words: all checks passed");
