import type { Lang } from "@/src/data/places";
import { t } from "@/src/i18n/strings";

export const euro = (n: number, lang: Lang): string => {
  const text = Number.isInteger(n) ? String(n) : n.toFixed(2);
  return lang === "en" ? `€${text}` : `${text.replace(".", ",")} €`;
};

/** "gratis", "12 €", "12 € · Kanner 6 €", or "" where nobody said. */
export function priceOnCard(price: number[] | null, lang: Lang): string {
  if (!price) return "";
  if (price[0] === 0) return t("freeOfCharge", lang);
  const [adult, child] = price;
  return child === undefined ? euro(adult, lang)
    : `${euro(adult, lang)} · ${t("childrenOnly", lang)} ${child === 0 ? t("freeOfCharge", lang) : euro(child, lang)}`;
}
