// The calendar: the right days, in the right order, and what is still on.
//
//   node --experimental-strip-types scripts/test-agenda.mjs

import { agenda, monthSpan, nextWeekendSpan, tomorrowSpan, weekendSpan, weekSpan } from "../src/utils/agenda.ts";

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) {
    failures += 1;
    console.log(`  FAIL  ${name}\n        expected ${e}, got ${a}`);
  }
}

check("the weekend from a Wednesday", weekendSpan("2026-12-30"), { from: "2027-01-02", to: "2027-01-03" });
check("tomorrow, over the turn of the year", tomorrowSpan("2026-12-31"), { from: "2027-01-01", to: "2027-01-01" });
check("on a Saturday", weekendSpan("2027-01-02"), { from: "2027-01-02", to: "2027-01-03" });
check("on a Sunday", weekendSpan("2027-01-03"), { from: "2027-01-03", to: "2027-01-03" });
check("seven days, today included", weekSpan("2026-12-30"), { from: "2026-12-30", to: "2027-01-05" });
check("across the clock change", weekSpan("2027-03-26"), { from: "2027-03-26", to: "2027-04-01" });
check("the rest of December", monthSpan("2026-12-30", 0), { from: "2026-12-30", to: "2026-12-31", year: 2026, month: 11 });
check("January can be chosen", monthSpan("2026-12-30", 1), { from: "2027-01-01", to: "2027-01-31", year: 2027, month: 0 });
check("and February from a 31st", monthSpan("2027-01-31", 1), { from: "2027-02-01", to: "2027-02-28", year: 2027, month: 1 });

const e = (name, startDate, over = {}) => ({ name, startDate, ...over });
const got = agenda([
  e("evening", "2027-01-02", { time: "19:00" }), e("no time", "2027-01-02"), e("morning", "2027-01-02", { time: "9:00 - 10:00" }),
  e("sunday", "2027-01-03"), e("monday", "2027-01-04"), e("expo", "2026-10-01", { endDate: "2027-02-20" }),
  e("ends first", "2026-12-01", { endDate: "2027-01-02" }), e("over", "2026-12-01", { endDate: "2026-12-24" }),
  e("no end", "2026-12-01"), { name: "no date" },
], weekendSpan("2026-12-30"), "2026-12-30");
check("by day, nine before nineteen", got.days.map(([d, items]) => [d, items.map((p) => p.name)]),
  [["2027-01-02", ["morning", "evening", "no time"]], ["2027-01-03", ["sunday"]]]);
check("what is still on, soonest to end first", got.running.map((p) => p.name), ["ends first", "expo"]);

const ahead = agenda([e("market", "2026-12-31", { endDate: "2027-01-03" }), e("expo", "2027-01-20", { endDate: "2027-02-10" })],
  weekendSpan("2026-12-30"), "2026-12-30");
check("a market that opens tomorrow is not still on", [ahead.running, ahead.days.map(([d, i]) => [d, i.map((p) => p.name)])],
  [[], [["2027-01-02", ["market"]]]]);

const cup = { title: "cup", startDate: "2027-01-09", endDate: "2027-01-10", time: "11:00" };
const names = (r) => [r.days.map(([day, items]) => [day, items.map((p) => p.title)]), r.running.map((p) => p.title)];
check("two days, on both of them", names(agenda([cup], nextWeekendSpan("2027-01-02"), "2027-01-02")), [[["2027-01-09", ["cup"]], ["2027-01-10", ["cup"]]], []]);
check("on its second day it is today's", names(agenda([cup], weekendSpan("2027-01-10"), "2027-01-10")), [[["2027-01-10", ["cup"]]], []]);
const party = { title: "party", startDate: "2026-12-31", endDate: "2027-01-01", time: "21:00 - 03:00" };
check("a night is one evening", [names(agenda([party], weekSpan("2026-12-31"), "2026-12-31")), names(agenda([party], { from: "2027-01-01", to: "2027-01-01" }, "2027-01-01"))], [[[["2026-12-31", ["party"]]], []], [[], []]]);
check("a month of exhibition once", names(agenda([{ title: "expo", startDate: "2027-01-05", endDate: "2027-02-05" }], weekSpan("2027-01-05"), "2027-01-05")), [[["2027-01-05", ["expo"]]], []]);
check("next weekend", ["2027-01-02", "2027-01-03", "2027-01-06"].map((d) => nextWeekendSpan(d).from), ["2027-01-09", "2027-01-09", "2027-01-16"]);

if (failures) process.exit(1);
console.log("  test-agenda: all checks passed");
