// Dark outside, and a morning that belongs to school.
//
//   node --experimental-strip-types scripts/test-daylight.mjs

import { darkTonight, daylight } from "../src/utils/daylight.ts";
import { duringSchool } from "../src/utils/schoolDays.ts";

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) { failures += 1; console.log(`  FAIL  ${name}\n        expected ${e}, got ${a}`); }
}

// In the north of Luxembourg, to a few minutes.
const off = (moment, iso) => Math.abs(moment.getTime() - Date.parse(iso)) / 60_000 < 6;
const winter = daylight(new Date(2027, 0, 2)), summer = daylight(new Date(2027, 5, 21));
check("the sun in January", [off(winter.from, "2027-01-02T08:32:00+01:00"), off(winter.to, "2027-01-02T16:46:00+01:00")], [true, true]);
check("and in June", [off(summer.from, "2027-06-21T05:28:00+02:00"), off(summer.to, "2027-06-21T21:45:00+02:00")], [true, true]);
check("half past six in January, and in June", [darkTonight(new Date("2027-01-02T18:30:00+01:00")), darkTonight(new Date("2027-06-21T18:30:00+02:00"))], [true, false]);
check("before dawn today is still ahead", darkTonight(new Date("2027-01-02T06:30:00+01:00")), false);

const play = (startDate, time, over = {}) => ({ startDate, time, ageStated: false, ageMin: 0, ageMax: 99, ...over });
const six = [[6, 6]], three = [[3, 3]];
check("Friday at ten, for six and for three", [duringSchool(play("2027-01-08", "10:00"), six), duringSchool(play("2027-01-08", "10:00"), three)], [true, false]);
check("in the holidays, on a Saturday, in the afternoon, on a public holiday", [
  play("2027-02-08", "10:00"), play("2027-01-09", "10:00"), play("2027-01-08", "14:00"), play("2027-05-06", "10:00"),
].map((e) => duringSchool(e, six)), [false, false, false, false]);
check("the one of six would not go to it anyway", duringSchool(play("2027-01-08", "10:00", { ageStated: true, ageMin: 0, ageMax: 3 }), [[3, 3], [6, 6]]), false);
check("something that runs for weeks is not at one morning", duringSchool(play("2027-01-08", "10:00", { endDate: "2027-02-08" }), six), false);
check("after the last year we know nothing is claimed", duringSchool(play("2029-01-12", "10:00"), six), false);

console.log(failures === 0 ? "  test-daylight: all checks passed" : `  test-daylight: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
