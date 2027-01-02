// Places that are shut for months while their stored hours say nothing of it.
//
// "Family of Man" stood in the app as open, in green, two days after its season
// had ended, and an outdoor pool led the list of pools in January. Both were
// looked up on 2 January 2027; the page is named, so anybody can look again.
//
// No imports, so scripts/test-seasons.mjs can run it under plain node.

type Season =
  /** Over since then. When it begins again is not announced; asked again from `ask`. */
  | { kind: "ended"; since: string; ask: string; source: string; silent?: true }
  /** Shut until this day. */
  | { kind: "reopens"; on: string; source: string };

const SEASONS: Record<string, Season> = {
  // "Open from 18 March through 31 December 2026".
  "osm:node/727709054": { kind: "ended", since: "2027-01-01", ask: "2027-03-15", source: "https://steichencollections-cna.lu/eng/nous-visiter/1_the-family-of-man" },
  // An outdoor pool, in other years "mid-June to mid-September". In 2026 it was shut
  // for works, and for 2027 the commune has not said anything yet.
  "osm:way/28589712": { kind: "ended", silent: true, since: "2026-01-01", ask: "2027-06-01", source: "https://www.wiltz.lu/de/lokales-leben/sport-freizeit/schwimmbader" },
  // The same day as in picks.ts.
  "osm:node/8063667940": { kind: "reopens", on: "2027-01-16", source: "https://www.sennesraich.lu/" },
};

/** `silent`: their page does not say when it opens again either. */
export type Shut = { kind: "ended"; silent?: true } | { kind: "reopens"; on: string };

/** Why this place is shut on that day, or null. The stored hours do not count then. */
export function shutForSeason(id: string, today: string): Shut | null {
  const season = SEASONS[id];
  if (!season) return null;
  if (season.kind === "ended") return today >= season.since && today < season.ask ? { kind: "ended", ...(season.silent ? { silent: true as const } : {}) } : null;
  return today < season.on ? { kind: "reopens", on: season.on } : null;
}
