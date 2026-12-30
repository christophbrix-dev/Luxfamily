// Finding events in a list, and not meeting the same one nine times.
//
// No imports, so scripts/test-event-lists.mjs runs this directly.

type Text = { de?: string; fr?: string; en?: string; lb?: string; pt?: string };
export type Listed = {
  title: Text; short?: Text; town?: string; canton?: string; start_date: string; time?: string;
  age_min: number; age_max: number; age_source?: string; source_name?: string | null;
};

/** "Musée" and "musee", "Kënschtler" and "kenschtler" are the same question. */
export function plain(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()
    .replace(/ß/g, "ss").replace(/œ/g, "oe").replace(/æ/g, "ae").replace(/[’'`]/g, " ").replace(/\s+/g, " ").trim();
}

/** Every word of the question, in any order and in whatever language it was announced. */
export function found(event: Listed, question: string, more: readonly string[] = []): boolean {
  const words = plain(question).split(" ").filter(Boolean);
  if (!words.length) return true;
  const hay = plain([...Object.values(event.title), ...Object.values(event.short ?? {}), event.town, event.canton, ...more]
    .filter(Boolean).join(" "));
  return words.every((word) => hay.includes(word));
}

/**
 * Those of a town's other names the question means. From its beginning, or
 * "esch" would find Fischbach, which is Fëschbech as well; and one of several
 * words only as a whole, or "park" would find all of Park Hosingen.
 */
export function asked(names: readonly string[], question: string): string[] {
  const all = plain(question), words = all.split(" ").filter((word) => word.length >= 3);
  return names.filter((name) => {
    const own = plain(name);
    return own.includes(" ") ? all.includes(own) : words.some((word) => own.startsWith(word));
  });
}

const FULL = "(?:ausgebucht|ausverkauft|ausverkaaft|complet|fully booked|sold[ -]?out)";
const SOLD_OUT = [
  new RegExp(`\\((?:[^)]*\\s)?${FULL}(?:\\s[^)]*)?\\)`, "i"),
  /\b(?:AUSGEBUCHT|AUSVERKAUFT|AUSVERKAAFT|COMPLET|FULLY BOOKED|SOLD[ -]?OUT)\b/,
  new RegExp(`(?:^|[-–|:·]\\s*)${FULL}\\s*(?:$|[-–|:·!])`, "i"),
];

/**
 * The organiser wrote it into the title; nothing else says so. Only where it is
 * set apart: "Petit-déjeuner complet" is a breakfast, "cycle complet" a series.
 * The backend reads titles the same way, see duplicates.py.
 */
export function soldOut(title: Text): boolean {
  return Object.values(title).some((s) => SOLD_OUT.some((sign) => sign.test(s ?? "")) && !/\b(nicht|net|pas|not)\s/i.test(s ?? ""));
}

const span = (group: string): [number, number] => {
  const [from, to] = group.split("-");
  return [parseInt(from, 10), to ? parseInt(to, 10) : 99];
};

/** Suits at least one of the ticked ages. An age nobody stated rules nothing out. */
export function suitsAges(event: Listed, groups: readonly string[]): boolean {
  return !groups.length || groups.some((group) => {
    const [from, to] = span(group);
    return event.age_min <= to && event.age_max >= from;
  });
}

export const ageKnown = (event: Listed): boolean => event.age_source === "event";

/**
 * One entry for "Kermesse de Pétange" on nine days, with the other eight behind
 * it. By title, town and source: Buergbrennen in four communes is four fires, and
 * a "Concert" of the Philharmonie no second date of one at the Conservatoire.
 */
export function foldSeries<T extends Listed>(rows: readonly T[]): { event: T; later: T[] }[] {
  const seen = new Map<string, { event: T; later: T[] }>();
  const out: { event: T; later: T[] }[] = [];
  for (const row of rows) {
    const key = `${plain(row.title.de || row.title.en || row.title.fr || "")}|${plain(row.town ?? "")}|${row.source_name ?? ""}`;
    const known = seen.get(key);
    if (known) known.later.push(row);
    else {
      const entry = { event: row, later: [] };
      seen.set(key, entry);
      out.push(entry);
    }
  }
  return out;
}

const TELLS: Record<"lb" | "de" | "fr" | "en", RegExp> = {
  lb: /\b(an|vun|vum|dat|mat|fir|ass|sinn|op|zu|den|eng|gëtt|iech|dir|mir|kanner|och|beim|um|eis|net|oder)\b/g,
  de: /\b(und|der|die|das|mit|für|ist|sind|auf|ein|eine|wird|sie|wir|kinder|auch|beim|am|nicht|oder|von)\b/g,
  fr: /\b(et|le|la|les|des|avec|pour|est|sont|sur|une?|vous|nous|enfants|aussi|du|au|pas|ou|dans)\b/g,
  en: /\b(and|the|with|for|is|are|on|an?|you|we|children|also|at|not|or|of|in|to|this)\b/g,
};

/**
 * The language a description is written in, or null when it is short, mixed or
 * simply not clear. Many communes print two or three below each other; then
 * nobody is left out and there is nothing to warn about.
 */
export function writtenIn(text: string): "lb" | "de" | "fr" | "en" | null {
  const clean = text.toLowerCase();
  const words = clean.split(/\s+/).length;
  if (words < 12) return null;
  const scores = (Object.keys(TELLS) as (keyof typeof TELLS)[])
    .map((lang) => [lang, (clean.match(TELLS[lang]) ?? []).length / words] as const).sort((a, b) => b[1] - a[1]);
  const [best, second] = scores;
  return best[1] >= 0.12 && best[1] >= second[1] * 1.8 ? best[0] : null;
}
