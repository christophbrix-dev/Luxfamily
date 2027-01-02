// What was read last, for when there is no connection.
//
// In the valleys around Wiltz the phone has none, and the app was then an empty
// screen. The answer that counts is the server's; this is asked only when the
// server could not be reached, and the screen says from when it is.

import { useEffect, useState } from "react";

import { ApiError } from "@/src/utils/apiError";
import { storage } from "@/src/utils/storage";

type Kept<T> = { at: string; data: T };

let since: string | null = null;
const listeners = new Set<(at: string | null) => void>();
const tell = (at: string | null) => {
  since = at;
  listeners.forEach((notify) => notify(at));
};

/** Ask, and keep the answer; without a connection the one before. `keep` cuts it to size. */
export async function orLastKnown<T>(key: string, ask: () => Promise<T>, keep: (data: T) => T = (data) => data): Promise<T> {
  try {
    const data = await ask();
    tell(null);
    void storage.setItem(key, JSON.stringify({ at: new Date().toISOString(), data: keep(data) } satisfies Kept<T>));
    return data;
  } catch (e) {
    // The server answered, and said no: what we had is no better.
    if (e instanceof ApiError) throw e;
    const raw = await storage.getItem<string>(key, "");
    if (!raw) throw e;
    const kept = JSON.parse(raw) as Kept<T>;
    tell(kept.at);
    return kept.data;
  }
}

/** From when the shown data is, or null while there is a connection. */
export function useLastKnown(): string | null {
  const [at, setAt] = useState(since);
  useEffect(() => {
    listeners.add(setAt);
    setAt(since);
    return () => { listeners.delete(setAt); };
  }, []);
  return at;
}
