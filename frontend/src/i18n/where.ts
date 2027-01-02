import { townIn } from "@/src/data/lbTowns";
import type { Lang } from "@/src/data/places";

/**
 * "Munshausen (Clervaux)": the village to drive to, and the commune it belongs
 * to. Only the town where no village is known or it is the same one.
 */
export function whereIn(at: { town: string; village?: string }, lang: Lang): string {
  const town = townIn(lang, at.town);
  if (!at.village || at.village === at.town) return town;
  return `${townIn(lang, at.village)} (${town})`;
}
