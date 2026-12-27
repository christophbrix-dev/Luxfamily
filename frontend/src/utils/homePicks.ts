// Which events the start page suggests.
//
// It used to show the first three of the list, and the list is sorted by date.
// On 22 December that was a film without a picture, a card reading
// "[pdf-embedder url=…]" and free legal advice at the social office. The chips
// above it could not help: "Outdoor" and "Indoor" asked for a type no live
// event has, and the ages matched everything that never stated one.
//
// No imports on purpose — scripts/test-home-picks.mjs runs this directly.

export type Pickable = {
  startDate?: string;
  endDate?: string | null;
  time?: string;
  town?: string;
  image?: string;
  status?: string;
  title: { de: string; fr: string; en: string };
  short: { de: string; fr: string; en: string };
  category: string[];
  ageStated?: boolean;
  ageMax: number;
};

export type HomeChip = "All" | "Today" | "This weekend" | "Kids" | "Nature" | "Workshops";
export const HOME_CHIPS: readonly HomeChip[] = ["All", "Today", "This weekend", "Kids", "Nature", "Workshops"];

const KIDS =
  /kanner|kinder|enfant|children|\bkids?\b|famil|jugend|jeunesse|mudamini|spill|bricol|puppe|marionnet|zirk|cirque|märchen|\bcontes?\b|bicherbus|jeune public|\belter/i;
// In running text only the plain words count: a cast list says "matspillen",
// and a play about growing up says "enfance".
const KIDS_IN_TEXT = /\bkanner\b|\bkinder\b|\benfants\b|\bchildren\b|\bfamil(ies|ien|les|jen|y)\b/i;
// Nothing wrong with them, but not what a family is after this evening.
const GROWN_UP = /après-?ski|clubbing|\bdj\b|afterwork|glühw|glüwäi|\bwine\b|late night|nightlife|metal|bal\b/i;

const DAY = 86_400_000;
const at = (iso: string) => Date.parse(`${iso}T12:00:00Z`);
const plus = (iso: string, days: number) => new Date(at(iso) + days * DAY).toISOString().slice(0, 10);

export function isForKids(p: Pickable): boolean {
  // "6-99" is a concert hall's standing rule, not an invitation to children.
  // An upper limit is one, even when it was set for the whole house and is not
  // printed on the card: Parc Merveilleux is for children. Unknown is 99.
  if (p.ageMax <= 17) return true;
  return KIDS.test(`${p.title.de} ${p.title.fr}`) || KIDS_IN_TEXT.test(p.short.de);
}

/** Saturday and Sunday ahead; on a Sunday, what is left of it. */
export function weekend(today: string): [string, string] {
  const weekday = new Date(at(today)).getUTCDay();
  if (weekday === 0) return [today, today];
  const saturday = plus(today, 6 - weekday);
  return [saturday, plus(saturday, 1)];
}

function within(p: Pickable, from: string, to: string): boolean {
  if (!p.startDate) return false;
  return p.startDate <= to && (p.endDate || p.startDate) >= from;
}

function score(p: Pickable, today: string, photo: (url?: string) => boolean): number {
  const days = Math.max(0, (at(p.startDate as string) - at(today)) / DAY);
  const text = `${p.title.de} ${p.short.de}`;
  // An exhibition open until January can wait; tonight's nativity play cannot.
  const running = (p.startDate as string) < today ? 1.5 : 0;
  return (isForKids(p) ? 5 : 0) + (photo(p.image) ? 3 : 0) + (p.short.de ? 1 : 0) + (p.time ? 1 : 0)
    - (GROWN_UP.test(text) ? 4 : 0) - days * 0.6 - running;
}

/** The best few for this chip, soonest first. */
export function homePicks<T extends Pickable>(
  all: readonly T[], chip: HomeChip, today: string, photo: (url?: string) => boolean, count = 4,
): T[] {
  const [saturday, sunday] = weekend(today);
  const span: [string, string] =
    chip === "Today" ? [today, today]
    : chip === "This weekend" ? [saturday, sunday]
    : chip === "All" ? [today, plus(today, 7)]
    : [today, plus(today, 45)];

  // The library bus stops in ten villages, and a museum announces one workshop
  // in three languages at the same hour. One suggestion of either is enough.
  const seen = new Set<string>();
  const isNew = (p: Pickable) => {
    const keys = [p.title.de, ...(p.time ? [`${p.startDate} ${p.time} ${p.town}`] : [])];
    const known = keys.some((k) => seen.has(k));
    if (!known) keys.forEach((k) => seen.add(k));
    return !known;
  };
  return all
    .filter((p) => !p.status && within(p, ...span))
    .filter((p) => (chip === "Kids" ? isForKids(p) : chip === "Nature" || chip === "Workshops" ? p.category.includes(chip) : true))
    .map((p) => ({ p, s: score(p, today, photo) }))
    .sort((a, b) => b.s - a.s)
    .filter(({ p }) => isNew(p))
    .slice(0, count)
    .sort((a, b) => ((a.p.startDate as string) < (b.p.startDate as string) ? -1 : 1))
    .map(({ p }) => p);
}
