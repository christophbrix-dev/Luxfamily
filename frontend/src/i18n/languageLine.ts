import type { Lang } from "@/src/data/places";
import { languageName } from "@/src/i18n/languageNames";
import { t } from "@/src/i18n/strings";

export const capital = (line: string): string => line.charAt(0).toUpperCase() + line.slice(1);

type Written = "lb" | "de" | "fr" | "en";
type Languages = { text?: Written | null; texts?: readonly Written[]; spoken?: readonly (Written | "pt")[] };

/**
 * Whether the reader will get along there, in one line. "Texts in German" alone
 * read like "nothing for you" under a meeting held in French as well.
 */
export function languageLine({ text, texts = [], spoken = [] }: Languages, lang: Lang): { welcome: boolean; line: string } | null {
  const parts = [
    // Everybody expects the country's own; worth a word is that it is one's own.
    spoken.includes(lang) ? t("spokenHere", lang) : "",
    text && text !== lang ? t("textIn", lang).replace("{language}", languageName(text, lang)) : "",
    // Below another one, where nobody scrolls to.
    lang !== "pt" && texts.includes(lang) && texts[0] !== lang ? t("textAlsoIn", lang) : "",
    // A dance stood under "text in German", and a French family stayed away.
    text && text !== lang && !spoken.length ? t("spokenUnknown", lang) : "",
  ].filter(Boolean);
  return parts.length ? { welcome: spoken.includes(lang) || (lang !== "pt" && texts.includes(lang)), line: capital(parts.join(" · ")) } : null;
}
