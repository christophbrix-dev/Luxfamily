import { townIn } from "@/src/data/lbTowns";
import type { Lang } from "@/src/data/places";
import { t } from "@/src/i18n/strings";

/** In Lëtzebuergesch the n of "vun" stays only before a vowel and d, t, z, h, n. */
const keepsN = (next: string): boolean => /^[aeiouäéëdtzhn]/i.test(next);

/** "Ugekënnegt vu Mudam Luxembourg", "vun Eltereforum". */
export function announcedByLine(who: string, lang: Lang): string {
  const line = `${t("announcedBy", lang)} ${townIn(lang, who)}`;
  return lang === "lb" && !keepsN(townIn(lang, who)) ? line.replace(" vun ", " vu ") : line;
}

/** "moosse mir vu Wolz aus". */
export function measuredFrom(town: string, lang: Lang): string {
  const name = townIn(lang, town), line = t("locationInstead", lang);
  if (lang === "fr" && /^[aeiouyéèêh]/i.test(name)) return line.replace("de {town}", `d'${name}`).replace("{town}", name);
  return (lang === "lb" && keepsN(name) ? line.replace(" vu {", " vun {") : line).replace("{town}", name);
}

/** "≈ 12 km vu Wolz", and "vun Dikrech": the n stays before a vowel and d, t, z, h, n. */
export function kmFromTown(far: { km: number; canton: string }, lang: Lang, key: "kmFrom" | "fromCanton" = "kmFrom", exact = false): string {
  const town = townIn(lang, far.canton);
  const line = t(key, lang).replace("{km}", exact && far.km < 10 ? (lang === "en" ? far.km.toFixed(1) : far.km.toFixed(1).replace(".", ",")) : far.km.toFixed(0));
  // "d'Echternach", as anybody would say it.
  if (lang === "fr" && /^[aeiouyéèêh]/i.test(town)) return line.replace("de {canton}", `d'${town}`);
  return (lang === "lb" && keepsN(town) ? line.replace(" vu {canton}", " vun {canton}") : line).replace("{canton}", town);
}
