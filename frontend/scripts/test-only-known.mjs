// Nothing on screen that nobody said, and nothing in the wrong language.
//
// Every one of 3,430 events showed a star and "4.5". Nobody had rated
// anything: it was a constant in the importer. The detail page added "Any
// weather", "Own food: Allowed" and "Restrooms: Available" the same way, and
// said it in English whatever language the app was set to.
//
//   node --experimental-strip-types scripts/test-only-known.mjs

import { readFileSync } from "node:fs";

import { optionLabel } from "../src/i18n/optionLabels.ts";
import { cardPrice, announcedBy, dateRange, originalPage, priceNote } from "../src/utils/eventFacts.ts";
import { ageLabel } from "../src/utils/toPlace.ts";

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) {
    failures += 1;
    console.log(`  FAIL  ${name}\n        expected ${e}, got ${a}`);
  }
}

/** Comments quote the old code on purpose; only the code itself is checked. */
function code(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((line) => !/^\s*(\/\/|\*)/.test(line))
    .join("\n");
}

// --- price -------------------------------------------------------------------
const same = (v) => ({ en: v, de: v, fr: v });
check("free", priceNote({ price_free: true, price_adult: 0 }), { kind: "free" });
check("an amount", priceNote({ price_adult: 14, price_label: same("14.00 €") }), { kind: "amount", amount: 14 });
check("a whole course", priceNote({ price_adult: 135, price_source: "course" }), { kind: "course", amount: 135 });
check("who announces it, only where no house is named", [announcedBy({ source_name: "Mudam Luxembourg — Sitemap" }),
  announcedBy({ source_name: "Casino Luxembourg (Contemporary Art) — Sitemap" }), announcedBy({ venue: "Cube 521", source_name: "Clervaux (Gemeng) — Agenda" }), announcedBy({})],
["Mudam Luxembourg", "Casino Luxembourg", null, null]);
check("nobody said", priceNote({ price_adult: null, price_label: same("Price not stated") }), { kind: "unknown" });
check("a bare zero is not free", priceNote({ price_adult: 0 }), { kind: "unknown" });
const byHand = { en: "Donation", de: "Spende", fr: "Don" };
check("an editor's label", priceNote({ price_adult: null, price_label: byHand }), { kind: "label", label: byHand });

// --- where it came from --------------------------------------------------------
check("the source page", originalPage({ website_url: "", external_id: "https://a.lu/x" }), "https://a.lu/x");
check("an editor's link wins", originalPage({ website_url: "https://b.lu", external_id: "https://a.lu/x" }), "https://b.lu");
check("a calendar id is not a link", originalPage({ external_id: "uid-123@kulturhaus.lu" }), null);
check("no script links", originalPage({ website_url: "javascript:alert(1)" }), null);

// --- dates ---------------------------------------------------------------------
check("one day", dateRange("2027-01-03", null), "03.01.2027");
check("same day twice", dateRange("2027-01-03", "2027-01-03"), "03.01.2027");
check("several days", dateRange("2027-01-03", "2027-01-05"), "03.01.2027 – 05.01.2027");

// --- the star --------------------------------------------------------------------
for (const path of ["src/components/AppCard.tsx"]) {
  const src = code(path);
  const stars = (src.match(/\.rating\.toFixed/g) ?? []).length;
  const guards = (src.match(/\.rating != null \? \(/g) ?? []).length;
  check(`${path}: every star is guarded`, [stars > 0, guards], [true, stars]);
}
check("the admin form invents no rating", /rating:\s*\d/.test(code("app/admin/events/[id].tsx")), false);

// --- every option has a name in every language -------------------------------------
const places = code("src/data/places.ts");
const options = [...places.matchAll(/export const \w*(?:CATEGORIES|_OPTIONS) = \[([\s\S]*?)\] as const/g)]
  .flatMap((m) => [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]))
  .filter((v) => !/^\d/.test(v)); // "0-3", "10 km"
check("the option lists were found", options.length > 10, true);
const table = code("src/i18n/optionLabels.ts");
for (const value of new Set(options)) {
  check(`"${value}" is translated`, new RegExp(`^\\s*"?${value}"?:\\s*\\{`, "m").test(table), true);
}
check("a category in Lëtzebuergesch", optionLabel("Playgrounds", "lb"), "Spillplazen");
check("an unknown value stays readable", optionLabel("0-3", "lb"), "0-3");

// --- an age is only what the event says ------------------------------------------------
// 298 of 802 events carried one number for their whole house, printed like a fact.
const toPlaceSource = code("src/utils/toPlace.ts");
check("a card shows no estimated age", /ageStated: ev\.age_source === "event"/.test(toPlaceSource), true);
for (const [min, max, stated, label] of [[6, 99, true, "6+"], [5, 9, true, "5-9"], [6, 6, true, "6"],
  [0, 99, true, "0-99"], [6, 99, false, ""], [2, 12, false, ""]]) {
  check(`age ${min} to ${max}, ${stated ? "stated" : "estimated"}`, ageLabel(min, max, stated), label);
}
const eventPage = code("app/event/[id].tsx");
check("nor does the event page", /ageLabel\(ev\.age_min, ev\.age_max, ev\.age_source === "event"\)/.test(eventPage), true);
check("and it says when nobody gave one", /ageYears\(age, lang\) \|\| t\("ageNotStated", lang\)/.test(eventPage), true);
check("the title is not printed over the poster", /heroTitle|LinearGradient/.test(eventPage), false);

// --- no fixed English on the screens a family sees ------------------------------------
for (const path of ["app/event/[id].tsx", "app/about.tsx", "app/business.tsx", "src/components/FilterSheet.tsx"]) {
  const fixed = [...code(path).matchAll(/label(?:=|: )"([^"]*[A-Za-z]{3}[^"]*)"|<Text[^>]*>\s*([A-Z][a-z]+[^<{]*)</g)]
    .map((m) => (m[1] ?? m[2]).trim())
    .filter((text) => text !== "Wat Elo?");
  check(`${path}: no untranslated text`, fixed, []);
}

// --- no links into a domain that does not exist ------------------------------------------
for (const path of ["app/about.tsx", "app/business.tsx"]) {
  check(`${path}: no familyluxembourg.lu`, code(path).includes("familyluxembourg.lu"), false);
}

check("a price on the card only where it is one", [cardPrice(true, 0, 0), cardPrice(false, 20, 12), cardPrice(false, 5, null), cardPrice(false, 5, 5), cardPrice(false, 135, null, "course"), cardPrice(false, null, null), cardPrice(false, 10, 0)],
  [[0], [20, 12], [5], [5], null, null, [10, 0]]);

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("only-known: all checks passed");
