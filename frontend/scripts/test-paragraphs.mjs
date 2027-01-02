// Long texts in pieces, and no word changed.
//
//   node --experimental-strip-types scripts/test-paragraphs.mjs

import { paragraphs } from "../src/utils/paragraphs.ts";

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) { failures += 1; console.log(`  FAIL  ${name}
        expected ${e}, got ${a}`); }
}

const plain = (s) => s.replace(/\s+/g, "");
const same = (name, text, expected) => {
  const got = paragraphs(text);
  if (expected) check(name, got, expected);
  check(`${name}: nothing lost`, plain(got.join("")), plain(text));
};
same("programme that ran together", "📅 Samschdeg, 2. JanuarU10: 11h00U11: 14h15 📅 Sonndeg, 3. JanuarU7: 10h00U8: 12h15",
  ["📅 Samschdeg, 2. Januar", "U10: 11h00", "U11: 14h15", "📅 Sonndeg, 3. Januar", "U7: 10h00", "U8: 12h15"]);
same("a flag begins a part", "Kommt laanscht! 🇫🇷 Venez nombreux.", ["Kommt laanscht!", "🇫🇷 Venez nombreux."]);
same("short stays whole", "Um 14:00 Uhr geht es los.", ["Um 14:00 Uhr geht es los."]);
same("lines stay lines", "Eins.\nZwei.", ["Eins.", "Zwei."]);
const long = "Wir treffen uns am Brunnen und gehen zusammen los. ".repeat(20);
same("a long one is parted", long);
check("into pieces one can read", paragraphs(long).every((p) => p.length <= 320) && paragraphs(long).length > 2, true);
same("no break behind a short form", `Mit Dr. Muster und z. B. Anna. ${"x".repeat(330)}`);
check("empty", paragraphs(""), []);

console.log(failures === 0 ? "  test-paragraphs: all checks passed" : `  test-paragraphs: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
