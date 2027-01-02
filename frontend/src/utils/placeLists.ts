// Lists of OpenStreetMap places one can tell apart.
//
// Five times "Spillplaz, Wiltz" below each other, two of them the same one drawn
// in two halves; and the first trail was the E3 from Portugal to the Black Sea.
//
// No imports, so scripts/test-place-lists.mjs can run it under plain node.

type Row = { id: string; name: string | null; kind: string; lat: number | null; lng: number | null };

const km = (a: readonly number[], b: readonly number[]) =>
  Math.hypot((a[0] - b[0]) * 111.2, (a[1] - b[1]) * 111.2 * Math.cos((a[0] * Math.PI) / 180));

const SAME_PLACE_KM = 0.15;

/** The same name and kind a few steps apart is one playground. The first stays. */
export function foldPlaces<T extends Row>(rows: readonly T[]): T[] {
  const kept = new Map<string, T[]>();
  return rows.filter((row) => {
    if (row.lat === null || row.lng === null || !row.name) return true;
    const key = `${row.kind}|${row.name}`, known = kept.get(key) ?? [];
    if (known.some((k) => km([k.lat as number, k.lng as number], [row.lat as number, row.lng as number]) < SAME_PLACE_KM)) return false;
    kept.set(key, [...known, row]);
    return true;
  });
}

/**
 * The length to print and to sort by. The tourist office's own where we have it.
 * None for a stump of a cycle route: of Bastogne to Wiltz eight hundred metres are drawn.
 */
export function shownKm(kind: string, drawn: number | null, official?: number): number | null {
  if (official !== undefined) return official;
  return drawn === null || drawn > 60 || (kind === "cycle_route" && drawn < 3) ? null : drawn;
}

/** How long a trail is as drawn here: a little less than on foot, and only its part in the country. */
export function trailKm(parts: readonly (readonly (readonly number[])[])[] | undefined): number | null {
  let sum = 0;
  const walked = new Set<string>();
  for (const part of parts ?? []) {
    for (let i = 1; i < part.length; i += 1) {
      // There and back on one line is one way, and a variant is drawn twice.
      const key = [part[i - 1], part[i]].map((at) => at.join()).sort().join("|");
      if (!walked.has(key)) sum += km(part[i - 1], part[i]);
      walked.add(key);
    }
  }
  return sum >= 0.3 ? sum : null;
}

/** Called an open-air pool, and it is not the season. */
export const outdoorPoolInWinter = (p: { kind: string; name: string | null }, today: string): boolean =>
  p.kind === "swimming" && /freibad|fräibad|plein[- ]?air|outdoor|open[- ]air/i.test(p.name ?? "") && (today.slice(5) >= "10-01" || today.slice(5) < "05-01");
