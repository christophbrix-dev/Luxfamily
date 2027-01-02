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

const SMALL = new Set(["de", "du", "des", "la", "le", "les", "d", "l", "der", "die", "das", "den", "dem", "fur", "the", "of", "for", "pour", "fir", "vun", "am", "im", "et", "und", "and", "an", "o", "os", "as", "do", "da", "e"]);

/** The words that count. A "marché de noël" is a Weihnachtsdorf here, and no market is in its name. */
function wanted(question: string): string[] {
  const all = plain(question).replace(/marche de noel|weihnachts?markt|chrescht(?:s|es)?maart|christmas market|mercado de natal/g, "noel").split(" ").filter(Boolean);
  const long = all.filter((word) => !SMALL.has(word));
  return long.length ? long : all;
}

/** Every word of the question, in any order and in whatever language it was announced. */
export function found(event: Listed, question: string, more: readonly string[] = []): boolean {
  const words = wanted(question);
  if (!words.length) return true;
  const hay = plain([...Object.values(event.title), ...Object.values(event.short ?? {}), event.town, event.canton, ...more]
    .filter(Boolean).join(" "));
  return words.every((word) => hay.includes(word) || meanings(word).some((name) => says(hay, name)));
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

/** The same without the word, where a red badge says it already. */
export const withoutSoldOut = (title: string): string =>
  title.replace(new RegExp(`\\s*\\((?:[^)]*\\s)?${FULL}(?:\\s[^)]*)?\\)|\\s*[-–|:·]\\s*${FULL}\\s*!*$`, "gi"), "").trim() || title;

const span = (group: string): [number, number] => {
  const [from, to] = group.split("-");
  // "3" is a child of three, "15+" everybody from there on.
  return [parseInt(from, 10), to ? parseInt(to, 10) : group.endsWith("+") ? 99 : parseInt(from, 10)];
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

// The same thing in the languages events are announced in. A family searched
// for "noël" and "piscine" and found nothing beside a Weihnachtsdorf.
const SAME: readonly (readonly string[])[] = [
  ["noel", "weihnacht", "chrescht", "christmas", "natal"],
  ["piscine", "schwimm", "schwamm", "swimming", "piscina", "natation"],
  ["enfant", "kinder", "kanner", "children", "crianca", "kids"],
  ["bebe", "bebes", "baby", "babys", "bebee", "krabbel", "nourrisson"],
  ["carnaval", "karneval", "fasching", "fuesent", "fuesbal", "fuesparty", "fasbal"],
  ["paques", "ostern", "ouschter", "easter", "pascoa", "osterei"],
  ["cinema", "kino", "film", "cine"],
  ["concert", "konzert", "concerto"], ["theatre", "theater", "teatro"],
  ["marche", "marche de", "markt", "maart", "market", "mercado", "brocante", "floumoart"],
  ["randonnee", "wanderung", "wandern", "trëppel", "hike", "caminhada", "promenade", "balade", "spaziergang"],
  ["atelier", "workshop", "oficina"], ["jeu", "jeux", "spiel", "spiele", "spill", "spiller", "jogo", "jogos"], ["exposition", "ausstellung", "exhibition", "exposicao"],
  ["cirque", "zirkus", "circus", "circo"], ["conte", "contes", "marchen", "storytelling"], ["ferme", "ferme pedagogique", "bauernhof", "bauerenhaff", "farm", "quinta"],
].map((group) => group.map(plain));

/** What the word is called elsewhere. A short one only as it stands: "Contern" is no "conte", "jeudi" no "jeu". */
export function meanings(word: string): readonly string[] {
  if (word.length < 4) return [];
  // "Kinderwagen" asks for a pram and not for everything with children.
  if (/^(kinder|kanner)./.test(word)) return [];
  return SAME.find((names) => names.some((name) => word === name
    || (name.length >= 6 && (word.startsWith(name) || (word.length >= 5 && name.startsWith(word)))))) ?? [];
}

/** Long words anywhere ("Neijoerschconcert"), shorter ones where a word begins, the shortest whole. */
function says(hay: string, name: string): boolean {
  if (name === "ferme") return false;                      // "fermé le lundi" looks the same without its accent
  if (name.length >= 7 || name === "markt" || name === "maart") return hay.includes(name);
  if (name === "kino" || name === "cine" || name === "film") return new RegExp(`(^|[^\\p{L}])${name}`, "u").test(hay);
  if (name === "spill") return /(^|[^\p{L}])spill/u.test(hay);   // Spillnomëtteg; "Beispill" is none
  return hay.split(/[^\p{L}\d]+/u).some((word) => (name.length === 6 ? word.startsWith(name) : word === name));
}

// Words that ask for a place and not for a date, with the group of places.
const PLACES: readonly (readonly [string, readonly string[]])[] = [
  ["sport", ["piscine", "schwimmbad", "schwamm", "swimming", "piscina", "bowling", "klettern", "escalade"]],
  ["animals", ["ferme", "ferme pedagogique", "bauernhof", "bauerenhaff", "zoo", "tierpark", "deierepark", "quinta"]],
  ["culture", ["musee", "museum", "museu", "bibliotheque", "bibliothek", "library", "biblioteca", "bibliotheik"]],
  ["play", ["spielplatz", "spillplaz", "playground", "aire de jeux", "parque infantil"]],
];

/** Where to look when no event answers "piscine": the group of places, or null. */
export function placeGroupFor(question: string): string | null {
  const asked = plain(question);
  if (asked.length < 3) return null;
  return PLACES.find(([, names]) => names.some((name) => asked.includes(name) || (asked.length >= 5 && name.startsWith(asked))))?.[0] ?? null;
}
