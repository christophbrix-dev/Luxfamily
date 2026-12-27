// Portuguese is complete, and stays complete.
//
// The texts typed as LocalizedString are guarded by the type. The interface
// strings are not: their dictionary is keyed by plain strings, so a missing one
// would silently show French. This is what notices.
//
//   node --experimental-strip-types scripts/test-portuguese.mjs

import { readFileSync } from "node:fs";

import { PT } from "../src/i18n/pt.ts";
import { optionLabel, WEEKDAYS } from "../src/i18n/optionLabels.ts";

let failures = 0;
function check(name, actual, expected) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures += 1;
    console.log(`  FAIL  ${name}\n        expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

const strings = readFileSync("src/i18n/strings.ts", "utf8");
const dict = strings.split("export const STRINGS: Dict = {")[1].split("\n};")[0];
const entries = [...dict.matchAll(/^ {2}(\w+):\s*\{([\s\S]*?)\},?$/gm)].map((m) => [m[1], m[2]]);
const keys = entries.map(([key]) => key);

check("the dictionary was read", keys.length > 200, true);
check("every text has a Portuguese one", keys.filter((k) => !PT[k]?.trim()), []);
check("and none is left over from a text that is gone", Object.keys(PT).filter((k) => !keys.includes(k)), []);
check("t() uses them", /if \(lang === "pt"\) return PT\[key as string\]/.test(strings), true);

// A copied French or English line looks translated to every check above.
const same = entries.filter(([key, body]) => {
  const others = [...body.matchAll(/\b(?:en|fr):\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
  return PT[key].split(" ").length >= 3 && others.includes(PT[key]);
}).map(([key]) => key);
check("no sentence is simply the French or English one", same, []);

// European Portuguese. These are the Brazilian words for things this app names.
// Not \b: to a regular expression "ê" is no letter, and "você" ended in none.
const brazilian = /(?<!\p{L})(telas?|celular(es)?|compartilh\p{L}*|salv(ar|e|o)|senhas?|usuári\p{L}*|banheiros?|esport\p{L}*|cadastr\p{L}*|vocês?)(?!\p{L})/iu;
for (const word of ["você pode", "Para você", "usuários", "esportes", "Compartilhe"]) {
  check(`"${word}" would be noticed`, brazilian.test(word), true);
}
const sources = ["src/i18n/pt.ts", "src/i18n/optionLabels.ts", "src/data/onboarding.ts", "src/data/places.ts",
                 "src/utils/weather.ts", "src/utils/openingHours.ts", "../backend/osm_taxonomy.py"];
for (const file of sources) {
  const texts = file.endsWith("pt.ts") ? Object.values(PT)
    : [...readFileSync(file, "utf8").matchAll(/(?:\bpt|"label_pt"):\s*"([^"]*)"/g)].map((m) => m[1]);
  check(`${file} was read`, texts.length > 0, true);
  check(`${file}: European, not Brazilian`, texts.filter((text) => brazilian.test(text)), []);
}

check("a category", optionLabel("Playgrounds", "pt"), "Parques infantis");
check("seven weekdays, Sunday first", [WEEKDAYS.pt.length, WEEKDAYS.pt[0]], [7, "Dom"]);

// The way into the app: on a small phone the button must not leave the screen.
check("the list of languages scrolls and the button does not",
  /<\/ScrollView>\s*<TouchableOpacity onPress=\{onConfirm\}/.test(readFileSync("app/pick-language.tsx", "utf8")), true);
check("onboarding copy is held to the type",
  /\} as const satisfies Record<string, LocalizedString>;/.test(readFileSync("src/data/onboarding.ts", "utf8")), true);

// It can be chosen everywhere a language can, and survives a restart.
for (const file of ["app/pick-language.tsx", "app/login.tsx", "app/(tabs)/profile.tsx"]) {
  check(`${file} offers it`, /code: "pt"/.test(readFileSync(file, "utf8")), true);
}
check("the choice is remembered",
  /\["en", "de", "fr", "lb", "pt"\]\.includes\(storedLang\)/.test(readFileSync("src/contexts/AppContext.tsx", "utf8")), true);

console.log(failures === 0
  ? `  test-portuguese: all checks passed (${keys.length} texts)`
  : `  test-portuguese: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
