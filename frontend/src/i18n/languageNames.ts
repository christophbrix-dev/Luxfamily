import type { Lang } from "@/src/data/places";

type Written = "lb" | "de" | "fr" | "en" | "pt";

/** As it stands after "Text op ...", "Texte en ...". */
const NAMES: Record<Written, Record<Lang, string>> = {
  lb: { lb: "Lëtzebuergesch", de: "Luxemburgisch", fr: "luxembourgeois", pt: "luxemburguês", en: "Luxembourgish" },
  de: { lb: "Däitsch", de: "Deutsch", fr: "allemand", pt: "alemão", en: "German" },
  fr: { lb: "Franséisch", de: "Französisch", fr: "français", pt: "francês", en: "French" },
  en: { lb: "Englesch", de: "Englisch", fr: "anglais", pt: "inglês", en: "English" },
  pt: { lb: "Portugisesch", de: "Portugiesisch", fr: "portugais", pt: "português", en: "Portuguese" },
};

export function languageName(written: Written, lang: Lang): string {
  return NAMES[written][lang];
}
