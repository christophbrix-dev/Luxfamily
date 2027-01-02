import { useEffect, useState } from "react";

import { api, type PickHours } from "@/src/utils/api";

/** Today's hours of the hand-picked places. Without an answer the lists are what
 * they were before: places, and the advice to check. */
export function usePickHours(): Record<string, PickHours> {
  const [hours, setHours] = useState<Record<string, PickHours>>({});
  useEffect(() => {
    let here = true;
    api.pickHours()
      .then((rows) => here && setHours(Object.fromEntries(rows.map((row) => [row.id, row]))))
      .catch(() => {});
    return () => { here = false; };
  }, []);
  return hours;
}
