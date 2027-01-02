// Which language the reader gets to read, now that one card has several.
//
//   node --experimental-strip-types scripts/test-text-lang.mjs

import { writtenFor } from "../src/utils/textLang.ts";
import { byWhen, firstDayOnly, isWithin } from "../src/utils/eventDates.ts";
import { suitsAges } from "../src/utils/eventLists.ts";

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) { failures += 1; console.log(`  FAIL  ${name}
        expected ${e}, got ${a}`); }
}

const casino = { text_lang: null, field_langs: { de: "de", fr: "fr", en: "de" } };
check("everybody the page in their language, and who has none is told", ["lb", "de", "fr", "pt", "en"].map((l) => writtenFor(casino, l)), ["de", "de", "fr", "fr", "de"]);
check("one text for all", ["fr", "lb"].map((l) => writtenFor({ text_lang: "de", field_langs: {} }, l)), ["de", "de"]);
check("where it is not clear", writtenFor({}, "fr"), null);

const today = "2027-01-02";
const rows = [["19:00", today], ["", today], ["09:30 - 11:00", today], ["10:00 - 18:00", "2026-10-01"], ["08:00", "2027-01-03"]].map(([time, start_date]) => ({ time, start_date, end_date: start_date < today ? "2027-02-01" : null }));
check("within a day by the clock, what has been running last", [...rows].sort((a, b) => byWhen(a, b, today)).map((r) => r.time), ["09:30 - 11:00", "19:00", "", "10:00 - 18:00", "08:00"]);
check("one hour for two days is that of the first", [firstDayOnly(today, "2027-01-03", "11:00"), firstDayOnly(today, "2027-01-03", "10:00 - 18:00"), firstDayOnly(today, today, "11:00"), firstDayOnly(today, null, "11:00")], [true, false, false, false]);
check("on at the weekend", [isWithin(rows[3], "2027-01-09", "2027-01-10"), isWithin(rows[0], "2027-01-09", "2027-01-10"), isWithin(rows[4], "2027-01-03", "2027-01-03")], [true, false, true]);
const from6 = { title: {}, start_date: today, age_min: 6, age_max: 12 };
check("a child of three is three, and not three and older", [suitsAges(from6, ["3"]), suitsAges(from6, ["3", "6"]), suitsAges(from6, ["15+"])], [false, true, false]);

console.log(failures === 0 ? "  test-text-lang: all checks passed" : `  test-text-lang: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
