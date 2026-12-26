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
  { id: "workshop", sign: "✂️", colour: "#EA580C", categories: ["Workshops"] },
  { id: "nature",   sign: "🌳", colour: "#15803D", categories: ["Nature", "Animals", "Water"] },
  { id: "active",   sign: "⚽", colour: "#0E7490", categories: ["Sports", "Playgrounds"] },
];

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
