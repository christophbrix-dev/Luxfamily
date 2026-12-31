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
  return words.every((word) => meanings(word).some((name) => hay.includes(name)));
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

type Written = "lb" | "de" | "fr" | "en";
const TELLS: Record<Written, ReadonlySet<string>> = {
  lb: new Set("an vun vum dat dës dësem dëst mat fir ass sinn op zu zum den dem de eng e en gëtt iech är dir mir kanner och beim um am eis eise net oder all wou wéi bei huet hunn si hir séng seng kënnt kënnen ginn invitéiert häerzlech eppes nach just tëscht iwwer ënner duerch zesummen owend auer joer mëttwoch samschdeg sonndeg".split(" ")),
  de: new Set("und der die das den dem des mit für ist sind auf ein eine einer eines einem einen wird werden sie wir ihr euch euren kinder auch bei beim am im in ins zu zur zum nicht oder von vom aus als sich nur nach über unter jeden jede seit habt haben kann können ihre ihrer ihren unsere uhr sowie wo wie dieser diese".split(" ")),
  fr: new Set("et le la les l d de des du avec pour est sont sur un une vous nous nos votre vos enfants aussi au aux pas ou dans en à qui que ce cette ces ses sa son par depuis plus entre leur leurs il elle on se comme venez afin lors".split(" ")),
  en: new Set("and the with for is are on a an you we our your children also at not or of in to this that from by his her their its through as be will can have has it who where come join".split(" ")),
};
const SCORES = Object.keys(TELLS) as Written[];

function bestGuess(words: readonly string[]): Written | null {
  const [best, second] = SCORES.map((lang) => [lang, words.filter((w) => TELLS[lang].has(w)).length / words.length] as const)
    .sort((a, b) => b[1] - a[1]);
  return best[1] >= 0.18 && best[1] >= second[1] * 1.3 ? best[0] : null;
}

/**
 * The language a description is written in, or null when it is short, mixed or
 * simply not clear. Many communes print two or three below each other; then
 * nobody is left out and there is nothing to warn about.
 *
 * It said nothing under the two texts a French-speaking family needed it for:
 * one full of dates and prices, one that began with four names. So only words
 * count, and the price line of the calendars, which is French everywhere, does not.
 */
export function writtenIn(text: string): Written | null {
  const words = text.normalize("NFC").replace(/\bTarif: .*$/s, "").toLowerCase().replace(/[’'`]/g, " ")
    .split(/[^\p{L}]+/u).filter(Boolean);
  if (words.length < 10) return null;
  const half = Math.ceil(words.length / 2);
  const [first, last] = words.length >= 40 ? [bestGuess(words.slice(0, half)), bestGuess(words.slice(half))] : [null, null];
  if (first && last && first !== last) return null;
  return bestGuess(words);
}

// The same thing in the languages events are announced in. A family searched
// for "noël" and "piscine" and found nothing beside a Weihnachtsdorf.
const SAME: readonly (readonly string[])[] = [
  ["noel", "weihnacht", "chrescht", "christmas", "natal", "advent"],
  ["piscine", "schwimm", "schwamm", "swimming", "piscina", "natation"],
  ["enfant", "kinder", "kanner", "children", "crianca", "kids"],
  ["bebe", "baby", "bebee", "krabbel", "nourrisson"],
  ["carnaval", "karneval", "fasching", "fuesent", "fuesbal", "fuesparty", "fasbal", "fues"],
  ["paques", "ostern", "ouschter", "easter", "pascoa", "osterei"],
  ["concert", "konzert", "concerto"], ["theatre", "theater", "teatro"],
  ["marche de", "markt", "maart", "market", "mercado", "brocante", "floumoart"],
  ["randonnee", "wanderung", "wandern", "trëppel", "hike", "caminhada", "promenade", "balade", "spaziergang"],
  ["atelier", "workshop", "oficina"], ["jeu", "spiel", "spill", "jogo"], ["exposition", "ausstellung", "exhibition", "exposicao"],
  ["cirque", "zirkus", "circus", "circo"], ["conte", "marchen", "storytelling"], ["ferme", "bauernhof", "bauerenhaff", "farm", "quinta"],
].map((group) => group.map(plain));

/** The word itself and what it is called elsewhere. From four letters on: "noe" is still being typed. */
export function meanings(word: string): readonly string[] {
  if (word.length < 4) return [word];
  const group = SAME.find((names) => names.some((name) => word.startsWith(name) || (word.length >= 5 && name.startsWith(word))));
  return group ? [word, ...group] : [word];
}

// Words that ask for a place and not for a date, with the group of places.
const PLACES: readonly (readonly [string, readonly string[]])[] = [
  ["sport", ["piscine", "schwimmbad", "schwamm", "swimming", "piscina", "bowling", "klettern", "escalade"]],
  ["animals", ["ferme", "bauernhof", "bauerenhaff", "zoo", "tierpark", "deierepark", "quinta"]],
  ["culture", ["musee", "museum", "museu", "bibliotheque", "bibliothek", "library", "biblioteca", "bibliotheik"]],
  ["play", ["spielplatz", "spillplaz", "playground", "aire de jeux", "parque infantil"]],
];

/** Where to look when no event answers "piscine": the group of places, or null. */
export function placeGroupFor(question: string): string | null {
  const asked = plain(question);
  if (asked.length < 3) return null;
  return PLACES.find(([, names]) => names.some((name) => asked.includes(name) || (asked.length >= 5 && name.startsWith(asked))))?.[0] ?? null;
}
