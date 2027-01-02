// What a stored option is called on screen.
//
// Categories and filter values are English words because they are identifiers:
// the API filters on "Animals", and renaming it per language would break the
// query. They were also printed as they are, so an app set to Lëtzebuergesch
// offered "This weekend" and "Playgrounds".
//
// `lb` is required here for the same reason it is on every other text.

import type { Lang } from "@/src/data/places";

const OPTION_LABELS: Record<string, Record<Lang, string>> = {
  Animals:         { en: "Animals",      de: "Tiere",             fr: "Animaux",           lb: "Déieren", pt: "Animais" },
  Culture:         { en: "Culture",      de: "Kultur",            fr: "Culture",           lb: "Kultur", pt: "Cultura" },
  Music:           { en: "Music",        de: "Musik",             fr: "Musique",           lb: "Musek", pt: "Música" },
  Theatre:         { en: "Theatre & film", de: "Theater & Kino",  fr: "Théâtre & cinéma",  lb: "Theater & Kino", pt: "Teatro e cinema" },
  Sports:          { en: "Sports",       de: "Sport",             fr: "Sport",             lb: "Sport", pt: "Desporto" },
  Food:            { en: "Food",         de: "Essen",             fr: "Repas",             lb: "Iessen", pt: "Comida" },
  Playgrounds:     { en: "Playgrounds",  de: "Spielplätze",       fr: "Aires de jeux",     lb: "Spillplazen", pt: "Parques infantis" },
  Water:           { en: "Water",        de: "Wasser",            fr: "Eau",               lb: "Waasser", pt: "Água" },
  Nature:          { en: "Nature",       de: "Natur",             fr: "Nature",            lb: "Natur", pt: "Natureza" },
  Workshops:       { en: "Workshops",    de: "Workshops",         fr: "Ateliers",          lb: "Atelieren", pt: "Ateliês" },
  Festivals:       { en: "Festivals",    de: "Feste",             fr: "Fêtes",             lb: "Fester", pt: "Festas" },
  Indoor:          { en: "Indoor",       de: "Drinnen",           fr: "Intérieur",         lb: "Dobannen", pt: "No interior" },
  Outdoor:         { en: "Outdoor",      de: "Draußen",           fr: "Extérieur",         lb: "Dobaussen", pt: "Ao ar livre" },
  All:             { en: "All",          de: "Alle",              fr: "Tout",              lb: "All", pt: "Todos" },
  Today:           { en: "Today",        de: "Heute",             fr: "Aujourd'hui",       lb: "Haut", pt: "Hoje" },
  Tomorrow:        { en: "Tomorrow",     de: "Morgen",            fr: "Demain",            lb: "Muer", pt: "Amanhã" },
  cancelled:       { en: "Cancelled",    de: "Abgesagt",          fr: "Annulé",            lb: "Ofgesot", pt: "Cancelado" },
  postponed:       { en: "Postponed",    de: "Verschoben",        fr: "Reporté",           lb: "Verluecht", pt: "Adiado" },
  gone:            { en: "No longer announced", de: "Nicht mehr angekündigt", fr: "Plus annoncé", lb: "Net méi ugekënnegt", pt: "Já não anunciado" },
  Kids:            { en: "For kids",     de: "Für Kinder",        fr: "Pour les enfants",  lb: "Fir Kanner", pt: "Para crianças" },
  "This weekend":  { en: "This weekend", de: "Dieses Wochenende", fr: "Ce week-end",       lb: "Dëse Weekend", pt: "Este fim de semana" },
  "Next weekend":  { en: "Next weekend", de: "Nächstes Wochenende", fr: "Week-end prochain", lb: "Nächste Weekend", pt: "Próximo fim de semana" },
  "Next 7 days":   { en: "Next 7 days",  de: "Nächste 7 Tage",    fr: "7 prochains jours", lb: "Nächst 7 Deeg", pt: "Próximos 7 dias" },
  Anytime:         { en: "Anytime",      de: "Jederzeit",         fr: "N'importe quand",   lb: "Egal wéini", pt: "Em qualquer altura" },
  Anywhere:        { en: "Anywhere",     de: "Überall",           fr: "Partout",           lb: "Iwwerall", pt: "Em todo o lado" },
};

/** Sunday first, as Date.getDay() counts. */
export const WEEKDAYS: Record<Lang, readonly string[]> = {
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  de: ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"],
  fr: ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"],
  lb: ["So", "Méi", "Dë", "Mët", "Do", "Fr", "Sa"],
  pt: ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"],
};

/** The label, or the value itself for "0-3" and "10 km", which need none. */
export function optionLabel(value: string, lang: Lang): string {
  return OPTION_LABELS[value]?.[lang] ?? value;
}
