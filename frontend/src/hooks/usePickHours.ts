import { useEffect, useState } from "react";

import { HOURS, isOld } from "@/src/utils/offline";
import { api, type PickHours } from "@/src/utils/api";

type Hours = Record<string, PickHours>;

// Once for all screens and rows, and again after a while.
const FRESH_MS = 30 * 60_000;
let known: { at: number; hours: Hours } | null = null;
let asking: Promise<Hours> | null = null;

function ask(): Promise<Hours> {
  asking ??= api.pickHours()
    .then((rows) => Object.fromEntries(rows.map((row) => [row.id, row])))
    .then((hours) => { known = { at: isOld(HOURS) ? 0 : Date.now(), hours }; return hours; })
    .finally(() => { asking = null; });
  return asking;
}

/**
 * Today's hours of the hand-picked places. Null while they are on their way: the
 * list said "we don't know" for a moment, and then it did. Without an answer it
 * is what it was before: places, and the advice to check.
 */
export function usePickHours(): Hours | null {
  const [hours, setHours] = useState<Hours | null>(known?.hours ?? null);
  useEffect(() => {
    if (known && Date.now() - known.at < FRESH_MS) return;
    let here = true;
    ask().then((found) => here && setHours(found)).catch(() => here && setHours((now) => now ?? {}));
    return () => { here = false; };
  }, []);
  return hours;
}
