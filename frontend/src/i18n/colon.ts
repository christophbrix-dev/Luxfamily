import type { Lang } from "@/src/data/places";

/** French puts a space before it, and a screen reader pauses there. */
export const colon = (lang: Lang): string => (lang === "fr" ? " : " : ": ");
