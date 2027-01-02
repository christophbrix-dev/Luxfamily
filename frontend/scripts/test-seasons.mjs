// Places that are shut for months, whatever their weekly hours say.
//
//   node --experimental-strip-types scripts/test-seasons.mjs

import { readFileSync } from "node:fs";

import { PICKS } from "../src/data/picks.ts";
import { shutForSeason } from "../src/data/seasons.ts";
import { openState } from "../src/utils/openingHours.ts";

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) { failures += 1; console.log(`  FAIL  ${name}
        expected ${e}, got ${a}`); }
}

const FAMILY_OF_MAN = "osm:node/727709054", KAUL = "osm:way/28589712", SENSES = "osm:node/8063667940";
check("the museum whose season is over", shutForSeason(FAMILY_OF_MAN, "2027-01-02"), { kind: "ended" });
check("on its last day it was open", shutForSeason(FAMILY_OF_MAN, "2026-12-31"), null);
check("a pool without a roof, in January and until somebody has asked again", [shutForSeason(KAUL, "2027-01-02"), shutForSeason(KAUL, "2027-06-01")], [{ kind: "ended", silent: true }, null]);
check("until the day it reopens", [shutForSeason(SENSES, "2027-01-15")?.kind, shutForSeason(SENSES, "2027-01-16")], ["reopens", null]);
check("the same day as on the calmer list", shutForSeason(SENSES, "2027-01-02")?.on, PICKS.find((p) => p.id === "sennesraich").reopens);
check("all others", shutForSeason("osm:way/1", "2027-01-02"), null);
check("a museum in January is not promised to be open", [openState("museum", "We-Su 12:00-18:00", new Date("2027-01-16T14:00:00")),
  openState("museum", "We-Su 12:00-18:00", new Date("2027-07-10T14:00:00"))], ["unknown", "open"]);
check("but shut is shut", openState("museum", "We-Su 12:00-18:00", new Date("2027-01-18T14:00:00")), "closed");
check("the row shows it instead of the hours", /const state = season \|\| day \? null : openLabel/.test(readFileSync("src/components/PlaceRow.tsx", "utf8")), true);

console.log(failures === 0 ? "  test-seasons: all checks passed" : `  test-seasons: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
