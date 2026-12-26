// Six groups of activities, each with a colour and a sign.
//
// The app knows eleven categories, and eleven colours are more than anybody
// can keep apart on a map. The groups only gather them: an event keeps its own
// categories, and nothing about it is decided here.
//
// The sign is not decoration. Colour alone says nothing to a reader who cannot
// tell violet from blue, so the two always appear together.
//
// Red and amber are left out on purpose: in this app they mean "something went
// wrong" and "careful". See src/accents.ts.
//
// No imports, so scripts/test-event-groups.mjs can run it under plain node.

export type EventGroup = {
  id: string;
  sign: string;
  colour: string;
  /** Names from CATEGORIES. The label on screen is made of their translations. */
  categories: readonly string[];
};

export const EVENT_GROUPS: readonly EventGroup[] = [
  { id: "music",    sign: "🎵", colour: "#7C3AED", categories: ["Music"] },
  { id: "culture",  sign: "🎭", colour: "#2563EB", categories: ["Culture", "Theatre"] },
  { id: "festive",  sign: "🎪", colour: "#DB2777", categories: ["Festivals", "Food"] },
  { id: "workshop", sign: "✂️", colour: "#C94A0C", categories: ["Workshops"] },
  { id: "nature",   sign: "🌳", colour: "#15803D", categories: ["Nature", "Animals", "Water"] },
  { id: "active",   sign: "⚽", colour: "#0E7490", categories: ["Sports", "Playgrounds"] },
];

/** One look on the map: a colour and the sign that goes with it. */
export type Look = { sign: string; colour: string };

const COLOUR = Object.fromEntries(EVENT_GROUPS.map((g) => [g.id, g.colour]));
/** For what belongs to no group, and for a bubble that holds several. */
export const NEUTRAL = "#475569";

/**
 * How an event looks on the map and in the list.
 *
 * An event in two groups has to take one colour. If the reader chose a group
 * it is that one — somebody looking at "Musek" should not see a pink pin —
 * and otherwise the event's first category decides.
 */
export function lookOf(categories: readonly string[] | undefined, chosen: readonly string[] = []): Look {
  const cats = categories ?? [];
  const groups = cats
    .map((c) => EVENT_GROUPS.find((g) => g.categories.includes(c)))
    .filter((g): g is EventGroup => g !== undefined);
  const group = groups.find((g) => chosen.includes(g.id)) ?? groups[0];
  return group ? { sign: group.sign, colour: group.colour } : { sign: "📍", colour: NEUTRAL };
}

/**
 * The kinds of place, in the colours of the activities they belong to.
 *
 * A playground and a football match are both "active", so both are teal. What
 * tells them apart is the shape: events are round, places are square. The ids
 * are the backend's taxonomy; "hike" is there only for its fitness trails,
 * because the hiking and cycle routes have a view of their own.
 */
export const PLACE_GROUPS: readonly ({ id: string } & Look)[] = [
  { id: "play",    sign: "🛝", colour: COLOUR.active },
  { id: "nature",  sign: "🌳", colour: COLOUR.nature },
  { id: "animals", sign: "🐾", colour: COLOUR.nature },
  { id: "picnic",  sign: "🧺", colour: NEUTRAL },
  { id: "culture", sign: "🏛", colour: COLOUR.culture },
  { id: "sport",   sign: "🏊", colour: COLOUR.active },
  { id: "hike",    sign: "🥾", colour: COLOUR.nature },
];

/** Trails: a colour each, and a dashed line so that colour is not all there is. */
export const TRAILS = {
  hiking:  { sign: "🥾", colour: COLOUR.nature,  dash: "" },
  cycling: { sign: "🚲", colour: COLOUR.culture, dash: "9 7" },
} as const;

/** "hiking", "cycling", or null for a place that is not a trail. */
export function trailOf(kind: string): keyof typeof TRAILS | null {
  if (kind === "cycle_route") return "cycling";
  if (kind === "hiking_route" || kind === "nature_trail") return "hiking";
  return null;
}

export function lookOfPlace(kind: string, group: string): Look & { dash?: string } {
  const trail = trailOf(kind);
  if (trail) return TRAILS[trail];
  // Only the look, not the entry: it is spread into a pin, and the entry's own
  // `id` gave every playground on the map the name "play".
  const found = PLACE_GROUPS.find((g) => g.id === group);
  return found ? { sign: found.sign, colour: found.colour } : { sign: "📍", colour: NEUTRAL };
}

/**
 * Is an event with these categories in one of the chosen groups?
 *
 * Nothing chosen means everything. An event can be in two groups — a concert
 * at a village fair is both — and is shown for either.
 */
export function inGroups(categories: readonly string[] | undefined, chosen: readonly string[]): boolean {
  if (chosen.length === 0) return true;
  return EVENT_GROUPS.some(
    (g) => chosen.includes(g.id) && g.categories.some((c) => (categories ?? []).includes(c)),
  );
}
