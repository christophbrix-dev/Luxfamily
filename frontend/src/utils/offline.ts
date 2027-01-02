// What was read last, for when there is no connection.
//
// In the valleys around Wiltz the phone has none, and the app was then an empty
// screen. The answer that counts is the server's; this is asked only when the
// server could not be reached, and the screen says from when it is.

import { useEffect, useRef, useState } from "react";

import { ApiError } from "@/src/utils/apiError";
import { storage } from "@/src/utils/storage";

type Kept<T> = { at: string; data: T };

export const EVENTS = "lux.last.events";
export const HOURS = "lux.last.hours";

// One for each question: that the hours could be read says nothing about the
// list of events, which may still be this morning's.
const since = new Map<string, string>();
const listeners = new Set<() => void>();
function tell(key: string, at: string | null) {
  if ((since.get(key) ?? null) === at) return;
  if (at) since.set(key, at); else since.delete(key);
  listeners.forEach((notify) => notify());
}

/** What is shown for this question is an old answer. */
export const isOld = (key: string): boolean => since.has(key);

export function onChange(notify: () => void): () => void {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}

/** Ask, and keep the answer; without a connection the one before. `keep` cuts it to size. */
export async function orLastKnown<T>(key: string, ask: () => Promise<T>, keep: (data: T) => T = (data) => data): Promise<T> {
  try {
    const data = await ask();
    tell(key, null);
    void storage.setItem(key, JSON.stringify({ at: new Date().toISOString(), data: keep(data) } satisfies Kept<T>));
    return data;
  } catch (e) {
    // The server answered, and said no: what we had is no better.
    if (e instanceof ApiError) throw e;
    const raw = await storage.getItem<string>(key, "");
    if (!raw) throw e;
    const kept = JSON.parse(raw) as Kept<T>;
    tell(key, kept.at);
    return kept.data;
  }
}

/** From when the shown events are, or null while they are the server's. */
export function useLastKnown(): string | null {
  const [at, setAt] = useState(since.get(EVENTS) ?? null);
  useEffect(() => {
    const look = () => setAt(since.get(EVENTS) ?? null);
    look();
    return onChange(look);
  }, []);
  return at;
}

/**
 * For a screen that holds a list of its own: ask again every minute while it is
 * an old one, and as soon as any other screen has reached the server. The note
 * disappeared then, and the old list stayed.
 */
export function useAgainWhenBack(load: () => void): void {
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    const timer = setInterval(() => { if (isOld(EVENTS)) latest.current(); }, 60_000);
    let old = isOld(EVENTS);
    const stop = onChange(() => {
      const was = old;
      old = isOld(EVENTS);
      if (was && !old) latest.current();
    });
    return () => { clearInterval(timer); stop(); };
  }, []);
}
