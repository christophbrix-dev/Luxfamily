// What OpenStreetMap wrote for machines, in the reader's words.
//
// Three quarters of the playgrounds have no name. The importer called them by
// the German word for what they are, so an app in Lëtzebuergesch listed
// "Spielplatz, Winseler" and one in French as well. Opening hours stood there
// raw: "Mo-Su,PH 08:00-18:00+".
//
// No imports, so scripts/test-place-words.mjs runs this directly.

/** "Spielplatz, Winseler" is no name; a real one is left exactly as it is. */
export function placeName(name: string, german: string | undefined, own: string | undefined): string {
  if (!german || !own) return name;
  if (name === german) return own;
  return name.startsWith(`${german}, `) ? own + name.slice(german.length) : name;
}

type Spot = { name: string; commune?: string; village?: string; near_street?: string };

/**
 * What to call it in a list. Wiltz has eight playgrounds without a name, so the
 * street and the village stand in for one: "Spillplaz, Duerfstrooss, Ierpeldeng".
 * `town` puts a commune or village into the reader's language.
 */
export function placeTitle(at: Spot, german: string | undefined, own: string | undefined, town: (name: string) => string = (name) => name): string {
  const unnamed = Boolean(german && own && (at.name === german || at.name.startsWith(`${german}, `)));
  if (!unnamed) return placeName(at.name, german, own);
  const where = at.village || at.commune || at.name.slice((german as string).length + 2);
  return [own, at.near_street, where && town(where)].filter(Boolean).join(", ");
}

type Words = { days: readonly string[]; months: readonly string[]; holiday: string; school: string; closed: string; always: string };

/** Monday first, as OpenStreetMap counts. */
const WORDS: Record<string, Words> = {
  // "Mé" and "Më" are Monday and Wednesday, and nobody can tell them apart in small print.
  lb: { days: ["Méi", "Dë", "Mët", "Do", "Fr", "Sa", "So"],
    months: ["Jan.", "Feb.", "Mäerz", "Abr.", "Mee", "Juni", "Juli", "Aug.", "Sept.", "Okt.", "Nov.", "Dez."],
    holiday: "Feierdeeg", school: "Schoulvakanz", closed: "zou", always: "ëmmer op" },
  de: { days: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"],
    months: ["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sept.", "Okt.", "Nov.", "Dez."],
    holiday: "Feiertage", school: "Schulferien", closed: "zu", always: "immer offen" },
  fr: { days: ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"],
    months: ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."],
    holiday: "jours fériés", school: "vacances scolaires", closed: "fermé", always: "toujours ouvert" },
  pt: { days: ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"],
    months: ["jan.", "fev.", "março", "abr.", "maio", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."],
    holiday: "feriados", school: "férias escolares", closed: "fechado", always: "sempre aberto" },
  en: { days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    holiday: "public holidays", school: "school holidays", closed: "closed", always: "always open" },
};
const CODES = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * The stored hours with their abbreviations written out. Only the words are
 * exchanged, never the times; whatever else stands there stays as it is.
 */
export function readableHours(value: string, lang: string): string {
  const words = WORDS[lang] ?? WORDS.en;
  const inWords = (part: string) => part
    // "misc; Sat-Sun 10:00-17:00": written by hand, and not in their shorthand.
    .replace(/^\s*misc\s*;\s*/i, "")
    .replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/g, (name) => name.slice(0, 2))
    .replace(/\b24\/7\b/g, words.always)
    // One pass for days and months: "Mar" is March, and in French "mar" is Tuesday.
    .replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, (code) =>
      words.days[CODES.indexOf(code)] ?? words.months[MONTHS.indexOf(code)])
    .replace(/\bPH\b/g, words.holiday)
    .replace(/\bSH\b/g, words.school)
    .replace(/\b(?:off|closed)\b/gi, words.closed)
    .replace(/\s*;\s*/g, " · ")
    .replace(/,(?=\S)/g, ", ");
  // What stands in quotes was written by a person, in whatever language.
  return value.split(/("[^"]*")/).map((part) => (part.startsWith('"') ? part : inWords(part))).join("").trim();
}
