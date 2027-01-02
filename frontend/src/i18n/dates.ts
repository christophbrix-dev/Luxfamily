import type { Lang } from "@/src/data/places";

// Our own names for days and months. Browsers and phones do not know
// Lëtzebuergesch and answer in German or English instead.

export const MONTHS: Record<Lang, string[]> = {
  lb: ["Januar","Februar","Mäerz","Abrëll","Mee","Juni","Juli","August","September","Oktober","November","Dezember"],
  de: ["Januar","Februar","März","April","Mai","Juni","Juli","August","September","Oktober","November","Dezember"],
  fr: ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"],
  en: ["January","February","March","April","May","June","July","August","September","October","November","December"],
  pt: ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"],
};

/** In a sentence. French and Portuguese write days small; the others do not. */
export const weekdayName = (day: number, lang: Lang): string =>
  (lang === "fr" || lang === "pt" ? WEEKDAYS_LONG[lang][day].toLowerCase() : WEEKDAYS_LONG[lang][day]);

/** Sunday first, as Date counts. */
export const WEEKDAYS_LONG: Record<Lang, readonly string[]> = {
  lb: ["Sonndeg", "Méindeg", "Dënschdeg", "Mëttwoch", "Donneschdeg", "Freideg", "Samschdeg"],
  de: ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"],
  fr: ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"],
  pt: ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"],
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
};

/** "16.1.2027", the same in all five languages. */
export const shortDay = (iso: string): string => iso.split("-").reverse().map(Number).join(".");

/** Juin and juillet were both "JUI": four letters where three are not enough. */
export const monthAbbr = (month: number, lang: Lang): string => {
  const name = MONTHS[lang][month], three = name.slice(0, 3);
  return (MONTHS[lang].filter((other) => other.startsWith(three)).length > 1 ? name.slice(0, 4) : three).toUpperCase();
};

/** "5 janv.", "5 Jan", "5 jan." */
export function dayAndMonth(iso: string, lang: Lang): string {
  const month = Number(iso.slice(5, 7)) - 1, name = MONTHS[lang][month];
  const fr = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  return `${Number(iso.slice(8, 10))} ${lang === "fr" ? fr[month] : lang === "pt" ? `${name.slice(0, 3).toLowerCase()}.` : name.slice(0, 3)}`;
}

/** "3.1.2027", "3 janv. 2027", and both days of two: written as it is at the top of the page. */
export function daysInWords(start: string, end: string | null | undefined, lang: Lang): string {
  const day = (iso: string) => (lang === "de" || lang === "lb" ? shortDay(iso) : `${dayAndMonth(iso, lang)} ${iso.slice(0, 4)}`);
  return end && end > start ? `${day(start)} – ${day(end)}` : day(start);
}
