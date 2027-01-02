import { townIn } from "@/src/data/lbTowns";
import type { Lang } from "@/src/data/places";
import { t } from "@/src/i18n/strings";

/** "≈ 12 km vu Wolz", and "vun Dikrech": the n stays before a vowel and d, t, z, h, n. */
export function kmFromTown(far: { km: number; canton: string }, lang: Lang, key: "kmFrom" | "fromCanton" = "kmFrom", exact = false): string {
  const town = townIn(lang, far.canton);
  const line = t(key, lang).replace("{km}", exact && far.km < 10 ? (lang === "en" ? far.km.toFixed(1) : far.km.toFixed(1).replace(".", ",")) : far.km.toFixed(0));
  // "d'Echternach", as anybody would say it.
  if (lang === "fr" && /^[aeiouyéèêh]/i.test(town)) return line.replace("de {canton}", `d'${town}`);
  return (lang === "lb" && /^[aeiouäéëdtzhn]/i.test(town) ? line.replace(" vu {canton}", " vun {canton}") : line).replace("{canton}", town);
}
