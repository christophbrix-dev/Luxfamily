// Open now? Until when? From hours written down for the very day.
//
//   node --experimental-strip-types scripts/test-day-hours.mjs

import { dayState, spansInWords } from "../src/utils/dayHours.ts";

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) { failures += 1; console.log(`  FAIL  ${name}
        expected ${e}, got ${a}`); }
}

const days = { "2027-01-02": "10:00-20:00", "2027-01-03": "", "2027-01-06": "12:15-13:45,16:00-21:00", "2027-01-08": "16:00-01:00", "2027-01-09": "14:00-00:00" };
const at = (day, clock) => dayState(days, day, new Date(`${day}T${clock}:00`));
check("open, and until when", at("2027-01-02", "14:15"), { kind: "open", until: "20:00" });
check("not yet", at("2027-01-02", "09:59"), { kind: "later", from: "10:00" });
check("half an hour before closing nobody gets there", [at("2027-01-02", "19:00").soon, at("2027-01-02", "19:30")], [undefined, { kind: "open", until: "20:00", soon: true }]);
check("at the closing minute it is over", at("2027-01-02", "20:00"), { kind: "over" });
check("closed all day", at("2027-01-03", "12:00"), { kind: "shut" });
check("between two sessions the next one counts", at("2027-01-06", "14:00"), { kind: "later", from: "16:00" });
check("past midnight", at("2027-01-08", "23:30"), { kind: "open", until: "01:00" });
check("and after midnight, from the evening before", [dayState(days, "2027-01-09", new Date("2027-01-09T00:30:00")), dayState(days, "2027-01-09", new Date("2027-01-09T01:00:00"))], [{ kind: "open", until: "01:00", soon: true }, { kind: "later", from: "14:00" }]);
check("open all day and night never closes soon", dayState({ "2027-01-02": "00:00-00:00" }, "2027-01-02", new Date("2027-01-02T23:30:00")), { kind: "open", until: "00:00" });
check("until midnight", at("2027-01-09", "23:30"), { kind: "open", until: "00:00", soon: true });
check("a day nobody wrote down", [at("2027-01-04", "12:00"), dayState(undefined, "2027-01-02", new Date())], [null, null]);
check("in words", spansInWords(days["2027-01-06"]), "12:15–13:45, 16:00–21:00");

console.log(failures === 0 ? "  test-day-hours: all checks passed" : `  test-day-hours: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
