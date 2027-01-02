import { useCallback, useEffect, useRef } from "react";
import { BackHandler, Platform } from "react-native";

const WEB = Platform.OS === "web";

/**
 * The back button of the phone or the browser takes one step inside a page,
 * while `active`. On the web a page has one entry in the history, so one more
 * lies on top of it for as long as there is a step to go back to.
 *
 * Call what is returned before leaving the page: it takes that entry away, or
 * "back" on the next page would open this one again.
 */
export function useBackStep(active: boolean, back: () => void): () => Promise<void> {
  const latest = useRef(back);
  latest.current = back;
  const wanted = useRef(active);
  wanted.current = active;
  /** Our entry lies on top. */
  const ours = useRef(false);
  /** Who waits for it to be gone; that step back is nobody's answer. */
  const removing = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (WEB || !active) return;
    const press = BackHandler.addEventListener("hardwareBackPress", () => { latest.current(); return true; });
    return () => press.remove();
  }, [active]);

  const remove = useCallback((): Promise<void> => {
    if (!WEB || !ours.current) return Promise.resolve();
    ours.current = false;
    return new Promise((done) => { removing.current = done; window.history.back(); });
  }, []);

  const put = useCallback(() => {
    if (!wanted.current || ours.current || removing.current) return;
    window.history.pushState(window.history.state, "", window.location.href);
    ours.current = true;
  }, []);

  useEffect(() => {
    if (!WEB) return;
    const pop = (event: PopStateEvent) => {
      if (!ours.current && !removing.current) return;
      // The router would read it as leaving the page.
      event.stopImmediatePropagation();
      if (removing.current) {
        const done = removing.current;
        removing.current = null;
        done();
      } else {
        ours.current = false;
        latest.current();
      }
      // Is there still a step to go back to? Known once the page is drawn again.
      setTimeout(put, 60);
    };
    window.addEventListener("popstate", pop, true);
    return () => { wanted.current = false; window.removeEventListener("popstate", pop, true); };
  }, [put]);

  useEffect(() => {
    if (!WEB) return;
    if (active) put();
    else void remove();
  }, [active, put, remove]);

  return useCallback(() => { wanted.current = false; return remove(); }, [remove]);
}
