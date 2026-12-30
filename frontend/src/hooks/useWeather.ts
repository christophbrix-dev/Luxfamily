import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";

import { useApp } from "@/src/contexts/AppContext";
import { homePoints } from "@/src/utils/cantons";
import { fetchWeather, type WeatherSnapshot } from "@/src/utils/weather";

/**
 * The weather in the reader's first canton, or in the city; and which of the two.
 *
 * On every visit to the screen, not only the first: it may have started to rain
 * since breakfast. `snap` is undefined until there is an answer, null for none.
 */
export function useWeather(): { snap: WeatherSnapshot | null | undefined; canton: string | null } {
  const { userProfile } = useApp();
  const first = userProfile.preferredCantons[0] ?? null;
  const point = useMemo(() => (first ? homePoints([first])[0] : undefined), [first]);
  const [snap, setSnap] = useState<WeatherSnapshot | null | undefined>(undefined);
  useFocusEffect(useCallback(() => {
    let alive = true;
    void fetchWeather(point).then((now) => {
      if (alive) setSnap(now);
    });
    return () => {
      alive = false;
    };
  }, [point]));
  return { snap, canton: point ? first : null };
}
