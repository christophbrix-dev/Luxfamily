import { useEffect, useState } from "react";
import { AppState } from "react-native";

const EVERY = 10 * 60_000;

/**
 * What time it is, for lists that leave out what is over. Moves on every ten
 * minutes and when the app comes back to the front: a phone that lay on the
 * table since breakfast must not suggest the breakfast.
 */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, EVERY);
    const back = AppState.addEventListener("change", (state) => {
      if (state === "active") tick();
    });
    return () => {
      clearInterval(timer);
      back.remove();
    };
  }, []);
  return now;
}
