// Places without a name, and opening hours, in the reader's language.
//
//   node --experimental-strip-types scripts/test-place-words.mjs

import { readFileSync } from "node:fs";

import { placeName, readableHours } from "../src/utils/placeWords.ts";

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

check("Lëtzebuergesch", readableHours("Mo-Su,PH 08:00-18:00+", "lb"), "Mé-So, Feierdeeg 08:00-18:00+");
check("French", readableHours("Tu-Su 10:00-18:00; PH off", "fr"), "mar-dim 10:00-18:00 · jours fériés fermé");
check("Portuguese", readableHours("Mo,We 14:00-16:00", "pt"), "seg, qua 14:00-16:00");
check("round the clock", readableHours("24/7", "de"), "immer offen");
check("what it does not know it leaves alone", readableHours("Apr-Oct: sunrise-sunset", "lb"), "Apr-Oct: sunrise-sunset");

// --- one way of addressing the reader -----------------------------------------
const texts = readFileSync("src/i18n/strings.ts", "utf8") + readFileSync("src/data/onboarding.ts", "utf8");
const all = (lang) => [...texts.matchAll(new RegExp(`\\b${lang}:\\s*"([^"]*)"`, "g"))].map((m) => m[1]);
const overrides = [...texts.slice(texts.indexOf("LB_OVERRIDES")).matchAll(/^ {2}\w+:\s*\n?\s*"([^"]*)"/gm)].map((m) => m[1]);
check("French says vous", all("fr").filter((s) => /(?<!\p{L})(tu|toi|ton|ta|tes|te|t')(?!\p{L})/iu.test(s)).join(" / "), "");
check("Lëtzebuergesch says du",
  [...all("lb"), ...overrides].filter((s) => /(?<!\p{L})(Dir|Iech|Ären?|Äert|Är|Kuckt|Wielt|Frot|Fëllt|Beäntwert)(?!\p{L})/u.test(s)).join(" / "), "");
// The labels in Lëtzebuergesch used to be the German ones, and a count of
// filled fields called that complete.
const german = /(?<!\p{L})(Spielpl|Tiere|Konzerte|Kunst|Wahrzeichen|Feinschmecker|Essen|kostenlos|Weinproben|Führungen|Kleinkind|Jugendliche|Interessen|Zurück|geht's|Samstag|Sonntag)/iu;
check("no German left in the onboarding",
  [...readFileSync("src/data/onboarding.ts", "utf8").matchAll(/\blb:\s*"([^"]*)"/g)].map((m) => m[1]).filter((s) => german.test(s)).join(" / "), "");

if (failures) process.exit(1);
console.log("  test-place-words: all checks passed");
