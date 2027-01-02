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
  canton?: string;
  image?: string;
  status?: string;
  title: { de: string; fr: string; en: string };
  short: { de: string; fr: string; en: string };
  category: string[];
  ageStated?: boolean;
  ageMin: number;
  ageMax: number;
  priceAdult?: number | null;
  /** The shortest way its text names, from the server: the list has no long texts. */
  walkKm?: number | null;
};

/**
 * The children the reader told us about, as [from, to] in years. An empty list
 * is "no children"; null is "did not say", and then nothing is adapted. Only
 * families are asked, so a tourist or a grandparent did not say.
 */
export type KidsAges = readonly (readonly [number, number])[] | null;

/** How close a canton is to home: 3 the reader's own, 1 next to it, 0 unknown. */
export type Nearness = (canton: string) => number;

const EVENING = /^(19|2\d):/;

const TEEN = 15;

/**
 * One answer as [from, to]: "3" is a child of three. Until January 2027 the app
 * asked for groups, "0-3" or "15+", and a family with children of three and six
 * was offered a circle for babies and a workshop from seven on. Phones that
 * answered then keep their groups until somebody changes them.
 */
export function ageSpan(answer: string): [number, number] {
  const [from, to] = answer.split("-");
  return [parseInt(from, 10), to ? parseInt(to, 10) : answer.endsWith("+") ? 18 : parseInt(from, 10)];
}

/** What is asked now: the years from a baby to seventeen. */
export const CHILD_AGES: readonly string[] = Array.from({ length: 18 }, (_, year) => String(year));
export const isSingleAge = (answer: string): boolean => /^\d+$/.test(answer);

/** The answers from the onboarding, as spans. */
export function kidsAges(persona: string | null, groups: readonly string[]): KidsAges {
  if (!persona || persona === "skipped") return null;
  if (persona === "couple" || persona === "young_adult") return [];
  if (persona !== "family") return null;
  const ages = groups.map(ageSpan).filter(([from, to]) => Number.isFinite(from) && Number.isFinite(to));
  return ages.length ? ages.sort((a, b) => a[0] - b[0]) : null;
}

/** Every group from here up was ticked: "from 9", not "9-18". */
export function openFrom(ages: readonly (readonly [number, number])[]): number | null {
  const only = /^([1-9]\d*)\+$/.exec(agesText(ages));
  return only ? Number(only[1]) : null;
}

/** "0-3", "0-8" for two groups that touch, "0-3, 9-14" for two that do not. */
export function agesText(ages: readonly (readonly [number, number])[]): string {
  const spans: [number, number][] = [];
  for (const [from, to] of ages) {
    const last = spans[spans.length - 1];
    if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to);
    else spans.push([from, to]);
  }
  return spans.map(([from, to]) => (to >= 18 && from > 0 ? `${from}+` : from === to ? `${from}` : `${from}-${to}`)).join(", ");
}

function suits(p: Pickable, ages: KidsAges): boolean {
  return !ages?.length || ages.some(([from, to]) => p.ageMin <= to && p.ageMax >= from);
}

/**
 * Of the children's ages those it is for, when it is not for all of them. Two
 * girls of three and six were shown a workshop from six on, and nobody said so.
 */
export function onlyFor(p: { ageStated?: boolean; ageMin: number; ageMax: number }, answers: readonly string[]): string[] {
  if (!p.ageStated || !answers.length || !answers.every(isSingleAge)) return [];
  const fits = answers.filter((age) => p.ageMin <= Number(age) && p.ageMax >= Number(age));
  return fits.length < answers.length ? fits : [];
}

/** And the others, who would sit beside it. */
export const notFor = (p: { ageStated?: boolean; ageMin: number; ageMax: number }, answers: readonly string[]): string[] => {
  const fits = onlyFor(p, answers);
  return fits.length ? answers.filter((age) => !fits.includes(age)) : [];
};

/** More than they said they want to pay. An unknown price is no answer either way. */
export const tooDear = (p: { priceAdult?: number | null }, most: number | null): boolean =>
  most !== null && (p.priceAdult ?? 0) > most;

export type HomeChip = "All" | "Today" | "Tomorrow" | "This weekend" | "Next weekend" | "Kids" | "Nature" | "Workshops";
export const HOME_CHIPS: readonly HomeChip[] = ["All", "Today", "Tomorrow", "This weekend", "Next weekend", "Kids", "Nature", "Workshops"];

// A tournament of the under-elevens is for those who play in it.
const NEVER_KIDS = /d[iî]ner[- ]?spectacle|championnat|championship|meisterschaft|turn[ée]ier|turnier|tournoi|tournament/i;
const KIDS =
  /kanner|kinder|enfant|children|\bkids?\b|famil|jugend|jeunesse|mudamini|minnie|mickey|(?<!heem|bei)spill|bricol|puppe|marionnet|zirk|cirque|märchen|\bcontes?\b|bicherbus|jeune public|\belter|\byouth\b|krabbel|teenager|\bados?\b|b[ée]b[ée]|journée des jeunes/i;
// In running text only the plain words count: a cast list says "matspillen",
// and a play about growing up says "enfance".
// And a family that is invited, not one that a play is about: "La famille est
// quelque part ici" is a line from a concert.
const KIDS_IN_TEXT = new RegExp([
  "\\bkanner\\b", "\\bkinder\\b", "\\benfants\\b", "\\bchildren\\b", "\\bfamil(?:ies|ien|les|jen|y)\\b", "\\bfamilienst[üu]ck",
  "(?:ganze|mit der|für die) familie\\b", "(?:toute la|en|pour la) famille\\b", "(?:ganz|mat der|fir d['’]) ?famill\\b",
  "gro(?:ß|ss) und klein\\b", "petits et grands\\b", "grouss a kleng\\b",
].join("|"), "i");
// Nothing wrong with them, but not what a family is after this evening.
const GROWN_UP = /après-?ski|clubbing|\bdj\b|afterwork|glühw|glüwäi|\bwine\b|late night|nightlife|metal\b|\b(?!cannibal|global|verbal|tribal|handbal|basketbal|volleybal|foussbal|fussbal)\w*bal\b|äisbued|eisbad|bain glac|senior|chicken wings|d[iî]ner-spectacle/i;
// Programmes a class books with its teacher.
const FOR_SCHOOLS = /zooschule|schulklass|(?:groupes?|classes?) scolaires?\b/i;

const DAY = 86_400_000;
const at = (iso: string) => Date.parse(`${iso}T12:00:00Z`);
const plus = (iso: string, days: number) => new Date(at(iso) + days * DAY).toISOString().slice(0, 10);

export function isForKids(p: Pickable): boolean {
  // "6-99" is a concert hall's standing rule, not an invitation to children.
  // An upper limit is one, even when it was set for the whole house and is not
  // printed on the card: Parc Merveilleux is for children. Unknown is 99.
  if (p.ageMax <= 17) return true;
  // "Fada's Family" is a troupe, and a championship has juniors in its name.
  if (NEVER_KIDS.test(`${p.title.de} ${p.title.fr}`.normalize("NFC"))) return false;
  return KIDS.test(`${p.title.de} ${p.title.fr}`.normalize("NFC")) || KIDS_IN_TEXT.test(p.short.de.normalize("NFC"));
}

/** Saturday and Sunday ahead; on a Sunday, what is left of it. */
export function weekend(today: string): [string, string] {
  const weekday = new Date(at(today)).getUTCDay();
  if (weekday === 0) return [today, today];
  const saturday = plus(today, 6 - weekday);
  return [saturday, plus(saturday, 1)];
}

/** The one after that: on a Saturday in a week, on a Sunday in six days. */
export function nextWeekend(today: string): [string, string] {
  const [first] = weekend(today);
  const saturday = plus(first, new Date(at(first)).getUTCDay() === 0 ? 6 : 7);
  return [saturday, plus(saturday, 1)];
}

function within(p: Pickable, from: string, to: string): boolean {
  if (!p.startDate) return false;
  return from <= to && p.startDate <= to && (p.endDate || p.startDate) >= from;
}

/** Only an age the event states itself rules it out. Estimates do not. */
export function notRuledOut(p: Pickable, ages: KidsAges): boolean {
  return !p.ageStated || suits(p, ages);
}

// Some feeds write "ü" as two characters, and then no word with one matches.
const words = (p: Pickable) => `${p.title.de} ${p.title.fr} ${p.short.de}`.normalize("NFC");

/** "Gletzbal", but not "Kannerfuesbal", nor mulled wine beside a craft table. */
const forGrownUps = (p: Pickable) => GROWN_UP.test(words(p)) && !isForKids(p);

/**
 * Not for a filter "for children up to eight": a ball until three in the morning
 * stated no age, and so it stood at the top. What states one is left to that.
 */
export function notWithSmall(p: Pickable, oldest: number): boolean {
  return oldest < TEEN && !p.ageStated && (forGrownUps(p) || (oldest < 9 && EVENING.test(p.time ?? "") && !isForKids(p)));
}

type ApiRow = {
  title: Pickable["title"]; short: Pickable["short"]; category: string[]; time?: string;
  age_min: number; age_max: number; age_source?: string; walk_km?: number | null;
};
/** An event as the server sends it, for the questions asked here. */
export const asPickable = (e: ApiRow): Pickable => ({
  title: e.title, short: e.short, category: e.category, time: e.time,
  walkKm: e.walk_km, ageStated: e.age_source === "event", ageMin: e.age_min, ageMax: e.age_max,
});

// Twins have a meeting of their own, and "Youth Corner" is from twelve on.
const FOR_SOME = /zwilling|jumeaux|\btwins?\b|g[ée]mell/i;
const FOR_TEENS = /\byouth\b|teenager|\bados?\b|jugendhaus|jugendtreff|maison des jeunes/i;
const notForThese = (p: Pickable, ages: KidsAges): boolean => FOR_SOME.test(words(p))
  || (!p.ageStated && Boolean(ages?.length) && (ages ?? []).every(([, to]) => to < 11) && FOR_TEENS.test(`${p.title.de} ${p.title.fr}`));
/** "Wandern (6-8 km)" is no walk for somebody of three. */
const tooFarOnFoot = (p: Pickable, ages: KidsAges): boolean => {
  if (p.walkKm && p.walkKm > 5 && ages?.some(([from]) => from < 7)) return true;
  const most = Math.max(0, ...[...words(p).matchAll(/(\d{1,2})(?:[.,]\d)?\s?km\b/gi)].map((m) => Number(m[1])));
  return most >= 10 || (most > 5 && Boolean(ages?.some(([from]) => from < 7)));
};

/** Somebody to take along who is not a teenager yet. */
const withChildren = (ages: KidsAges): boolean => Boolean(ages?.some(([from]) => from < TEEN));

/**
 * What "for you" may hold for a family. Living nearby and liking culture made
 * it a pensioners' coffee and a hike of twelve kilometres. So it has to be meant
 * for children, or state an age that fits; without children everything may.
 */
export function forReader(p: Pickable, ages: KidsAges): boolean {
  if (!notRuledOut(p, ages)) return false;
  if (!withChildren(ages)) return true;
  if (forGrownUps(p) || FOR_SCHOOLS.test(words(p)) || notForThese(p, ages) || (!p.ageStated && p.category.includes("Nature") && tooFarOnFoot(p, ages))) return false;
  if (p.ageStated) return p.ageMin < TEEN;
  return isForKids(p) && !tooLate(p, ages);
}

function kidsBonus(p: Pickable, ages: KidsAges): number {
  if (!isForKids(p)) return 0;
  // Nobody to take along, or only somebody who would refuse to come.
  if (ages && ages.every(([from]) => from >= TEEN)) return 0;
  // Two instead of five, not nothing: an age that belongs to the whole house
  // says "from 6" about its concert for babies as well.
  return suits(p, ages) ? 5 : 2;
}

/** With small children the evening is over before a play at eight begins. */
function tooLate(p: Pickable, ages: KidsAges): boolean {
  return Boolean(ages?.some(([from]) => from < 9)) && EVENING.test(p.time ?? "");
}

/** From six in the evening on: a workshop at half past six is for who has nobody to put to bed. */
const isLate = (p: Pickable) => /^(1[89]|2\d):/.test(p.time ?? "");

function score(
  p: Pickable, today: string, photo: (url?: string) => boolean, ages: KidsAges, nearness: Nearness, most: number | null, likes: (p: Pickable) => boolean,
): number {
  const days = Math.max(0, (at(p.startDate as string) - at(today)) / DAY);
  // An exhibition open until January can wait; tonight's nativity play cannot.
  const running = (p.startDate as string) < today ? 1.5 : 0;
  const wrongCrowd = ages?.length !== 0 && forGrownUps(p);
  return kidsBonus(p, ages) + (likes(p) ? 1 : 0) + (photo(p.image) ? 3 : 0) + (p.short.de ? 1 : 0) + (p.time ? 1 : 0)
    // A title alone, without hour or word, is nobody's plan for the afternoon.
    - (p.time || p.short.de || p.short.fr ? 0 : 3) - (wrongCrowd ? 4 : 0)
    // For one child only, where there are two.
    - (p.ageStated && ages?.some(([from, to]) => p.ageMin > to || p.ageMax < from) ? 2 : 0)
    // "Only free" first finds what says it is free, and then what says nothing.
    + (most === 0 && p.priceAdult === 0 ? 3 : 0) - (tooLate(p, ages) ? 10 : 0) + 2 * nearness(p.canton ?? "") - days * 0.6 - running;
}

/** Nine before nineteen, and what states no time after those that do. */
const clock = (p: Pickable) => (/^\d{1,2}:\d{2}/.exec(p.time ?? "")?.[0] ?? "99:99").padStart(5, "0");

/** Filed there, or a day for families that has crafts in it: the winter farm was a "festival" only. */
const ofKind = (p: Pickable, chip: HomeChip): boolean =>
  p.category.includes(chip) || (chip === "Workshops" && /atelier|bastel|bricol|kreativ|créati/i.test(words(p)) && isForKids(p));

/** The best few for this chip, soonest first. `late`: too late for it today. */
export function homePicks<T extends Pickable>(
  all: readonly T[], chip: HomeChip, today: string, photo: (url?: string) => boolean, count = 4,
  ages: KidsAges = null, nearness: Nearness = () => 0,
  late: (p: T) => boolean = () => false, most: number | null = null,
  /** Among the interests they were asked for, and which changed nothing here. */
  likes: (p: Pickable) => boolean = () => false,
): T[] {
  const [saturday, sunday] = weekend(today);
  const span: [string, string] =
    chip === "Today" ? [today, today]
    : chip === "Tomorrow" ? [plus(today, 1), plus(today, 1)]
    : chip === "This weekend" ? [saturday, sunday]
    : chip === "Next weekend" ? nextWeekend(today)
    : chip === "All" ? [today, plus(today, 7)]
    : [today, plus(today, 45)];

  // A belt for 75 € stood first under "workshops, for children of 3 and 6". What is
  // meant for children comes alone, and only without any of it the rest.
  const byKind = chip === "Nature" || chip === "Workshops";
  // Closed for today, an exhibition is still a suggestion for tomorrow.
  const from = (p: T) => (late(p) && span[0] === today ? plus(today, 1) : span[0]);
  const meant = !byKind || all.some((p) => !p.status && within(p, from(p), span[1]) && ofKind(p, chip) && forReader(p, ages) && !tooDear(p, most));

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
    .filter((p) => !p.status && within(p, from(p), span[1]))
    // Two good ideas rather than four odd ones: under "for children 0-8" stood an
    // exhibition on social housing, because nothing else was on that day.
    // Whoever asks for nature or crafts gets what there is of it, only nothing for
    // grown-ups and no hike of twelve kilometres.
    .filter((p) => !withChildren(ages) || (meant ? forReader(p, ages)
      : !forGrownUps(p) && !FOR_SCHOOLS.test(words(p)) && !notForThese(p, ages) && !tooFarOnFoot(p, ages) && !(isLate(p) && !isForKids(p))))
    // "Spillowend" from seven to half past ten is a games night for grown-ups.
    .filter((p) => !(chip === "Kids" && !p.ageStated && EVENING.test(p.time ?? "")))
    .filter((p) => notRuledOut(p, ages) && !tooDear(p, most))
    .filter((p) => (chip === "Kids" ? isForKids(p) : byKind ? ofKind(p, chip) : true))
    .map((p) => ({ p, s: score(p, today, photo, ages, nearness, most, likes) }))
    .sort((a, b) => b.s - a.s)
    .filter(({ p }) => isNew(p))
    .slice(0, count)
    .sort((a, b) => {
      const [x, y] = [a.p, b.p].map((p) => `${p.startDate} ${clock(p)}`);
      return x < y ? -1 : x > y ? 1 : 0;
    })
    .map(({ p }) => p);
}
