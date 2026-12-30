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

type Words = { days: readonly string[]; months: readonly string[]; holiday: string; school: string; closed: string; always: string };

/** Monday first, as OpenStreetMap counts. */
const WORDS: Record<string, Words> = {
  lb: { days: ["Mé", "Dë", "Më", "Do", "Fr", "Sa", "So"],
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
