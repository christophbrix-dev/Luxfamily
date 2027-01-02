import type { Lang } from "@/src/data/places";
import { t } from "@/src/i18n/strings";
import { isSingleAge } from "@/src/utils/homePicks";

/** "<1" for a baby: "0 years" is not how anybody says it. */
export const ageText = (age: string): string => (age === "0" ? "<1" : age);

/** "3 und 6", "<1, 3 und 6"; the groups of an older answer as they are. */
export function agesInWords(answers: readonly string[], lang: Lang): string {
  const all = [...answers].sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).map(ageText);
  // The n of "an" stays before eent, zwee, dräi, aacht, néng, zéng … and not before sechs.
  const and = lang === "lb" && !/^(?:[12389]|1[01238])(?:\D|$)/.test(all[all.length - 1] ?? "") ? "a" : t("andWord", lang);
  return all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} ${and} ${all[all.length - 1]}`;
}

export const asked = (answers: readonly string[]): boolean => answers.length > 0 && answers.every(isSingleAge);

/** "0-4 Joer", "6+ Joer": a number alone may be anything. */
export const ageYears = (label: string | undefined, lang: Lang): string => (label ? `${label} ${t(label === "1" ? "oneYear" : "years", lang)}` : "");
