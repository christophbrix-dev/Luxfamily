import type { Href } from "expo-router";

/**
 * The event somebody was sent, while they still answer the first questions.
 * Without it a shared link ended on the start page for everybody new.
 */
let wanted: Href | null = null;

export function rememberLink(href: Href): void {
  wanted = href;
}

export function takeLink(): Href | null {
  const href = wanted;
  wanted = null;
  return href;
}
