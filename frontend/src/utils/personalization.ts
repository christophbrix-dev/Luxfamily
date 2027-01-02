/**
 * Personalization helpers — translate an onboarding UserProfile into a
 * per-event relevance score. It ranks, and never hides an event.
 *
 * Keep this file pure and side-effect free so it's easy to unit-test.
 */
// Ranking works on list data, so it types on the summary shape the list
// endpoints return. A full ApiEvent still satisfies it structurally, so any
// caller holding a complete document keeps working.
import type { ApiEventSummary } from "@/src/utils/api";
import type { UserProfile } from "@/src/contexts/AppContext";
import { soldOut } from "@/src/utils/eventLists";
import { cantonAffinity } from "@/src/utils/cantons";
import { ageSpan, asPickable, forReader, kidsAges, tooDear } from "@/src/utils/homePicks";

// -----------------------------------------------------------------------------
// Interest tag → matching event categories (DB-side values)
// -----------------------------------------------------------------------------
// Every DB event has `category: string[]`. When any of the mapped strings is
// present, the interest counts as a hit. Kept intentionally lax — a single
// tag can match multiple event categories.
export const INTEREST_TO_CATEGORY: Record<string, string[]> = {
  playgrounds:  ["Playgrounds"],
  animals:      ["Animals"],
  nature:       ["Nature"],
  workshops:    ["Workshops"],
  culture_kids: ["Culture", "Theatre"],
  culture:      ["Culture", "Theatre", "Music"],
  landmarks:    ["Culture"],           // no dedicated "Landmarks" category yet
  festivals:    ["Festivals"],
  concerts:     ["Music"],
  nightlife:    ["Nightlife"],         // future — no events yet
  fine_dining:  ["FineDining", "Food"],
  food:         ["Food"],
  wine:         ["Wine", "Food"],
  sports:       ["Sports"],
  wellness:     ["Wellness"],
  shopping:     ["Shopping"],
};

/** One of the chosen interests is what this is. */
export const likes = (category: readonly string[], interests: readonly string[]): boolean =>
  interests.some((interest) => (INTEREST_TO_CATEGORY[interest] ?? []).some((c) => category.includes(c)));

/**
 * How well does one event match the user's stated interests? Returns 0 when
 * the profile is empty/skipped — that way the Events tab falls back to
 * chronological order.
 */
export function eventMatchScore(event: ApiEventSummary, profile: UserProfile): number {
  if (!profile.persona || profile.persona === "skipped") return 0;

  let score = 0;

  // Interest overlap (main signal)
  if (profile.interests?.length) {
    const cats = event.category ?? [];
    for (const interest of profile.interests) {
      const mapped = INTEREST_TO_CATEGORY[interest] ?? [];
      for (const c of mapped) {
        if (cats.includes(c)) {
          score += 1;
          break;
        }
      }
    }
  }

  // Family age-group bonus
  // An age nobody stated is stored as 0-99 and used to fit every child.
  if (profile.persona === "family" && event.age_source === "event") {
    for (const g of profile.childAgeGroups) {
      const [min, max] = ageSpan(g);
      if (event.age_max >= min && event.age_min <= max) score += 0.5;
    }
  }

  // Canton match with neighbour-canton tolerance — a Northern user who only
  // ticked "Diekirch" should still see Clervaux and Wiltz events.
  if (profile.preferredCantons?.length) {
    score += cantonAffinity(event.canton, profile.preferredCantons);
  }

  // Budget match — reward events within the user's price ceiling
  if (profile.budget) {
    const budget = BUDGET_LIMITS[profile.budget];
    if (budget !== undefined) {
      // An unknown price is not a free one. Every imported event used to
      // carry price_adult = 0, so this branch called all 528 of them free and
      // handed the "free only" bonus to concerts costing 30 €. Unknown now
      // scores neutrally: the event still appears, it just stops pretending
      // to satisfy a budget nobody checked it against.
      const price = event.price_adult;
      if (price === null || price === undefined) {
        // no adjustment either way
      } else if (budget === null || price <= budget) {
        // free events get a bigger boost when user asked "free only"
        if (profile.budget === "free" && price === 0) score += 1;
        else score += 0.3;
      } else {
        // outside the user's comfort zone
        score -= 0.5;
      }
    }
  }

  return score;
}

// Numeric limits per BUDGET_OPTIONS id — mirrors the data table.
export const BUDGET_LIMITS: Record<string, number | null | undefined> = {
  free: 0,
  cheap: 15,
  medium: 30,
  any: null,
};

/**
 * Splits events into two lists:
 *   - `forYou`: score > 0, the best 8 (with geographic guarantee), by date
 *   - `others`: everything else, kept in the caller's original order
 * If the profile has no useful signals, `forYou` is empty and `others`
 * equals the input.
 *
 * Ranking strategy:
 *   1. All positive-scored events are sorted best-first.
 *   2. Near-duplicate venues (fingerprint overlap) are collapsed to 1 slot.
 *   3. Per-canton cap: no more than half the slots come from a single canton
 *      (prevents Luxembourg-city events from crowding out the North/South).
 *   4. Home-canton guarantee: at least 2 slots are reserved for events in
 *      the user's preferred cantons, so a Wiltz-user always sees local
 *      places like MIGO even if Luxembourg-city has more category matches.
 */
/**
 * What speaks against an event that matches: it is weeks away, or it begins
 * when small children sleep. At most one matching interest:
 * somebody planning the weekend was shown nothing before the fifth.
 */
function inconvenience(ev: ApiEventSummary, profile: UserProfile, today: string): number {
  const days = (Date.parse(ev.start_date) - Date.parse(today)) / 86_400_000;
  const wait = Number.isFinite(days) ? Math.min(1, Math.max(0, days - 1) * 0.06) : 0;
  const small = profile.persona === "family" && profile.childAgeGroups.some((g) => parseInt(g, 10) < 9);
  return wait + (small && /^(19|2\d):/.test(ev.time ?? "") ? 0.4 : 0);
}

const FOR_YOU_SLOTS = 8;
const HOME_CANTON_RESERVED = 2;
const MAX_PER_CANTON = 4;
// One calendar with a group every day would fill the whole box. Not for the
// communes: what is on at home must not make room for something far away.
const MAX_PER_SOURCE = 3;

export function rankForProfile(
  events: ApiEventSummary[],
  profile: UserProfile,
  today: string,
): { forYou: ApiEventSummary[]; others: ApiEventSummary[]; isPersonalized: boolean } {
  const hasProfile = !!profile.persona && profile.persona !== "skipped";
  if (!hasProfile) return { forYou: [], others: events, isPersonalized: false };

  // Whether it matches is decided before what speaks against it.
  const ages = kidsAges(profile.persona, profile.childAgeGroups);
  const most = BUDGET_LIMITS[profile.budget] ?? null;
  const suitable = (ev: ApiEventSummary) => forReader(asPickable(ev), ages) && !tooDear({ priceAdult: ev.price_adult }, most) && !soldOut(ev.title);
  const withHits: { ev: ApiEventSummary; score: number }[] = events
    .filter(suitable)
    .map((ev) => ({ ev, score: eventMatchScore(ev, profile) }))
    .filter((s) => s.score > 0)
    .map(({ ev, score }) => ({ ev, score: score - inconvenience(ev, profile, today) }));
  withHits.sort((a, b) => b.score - a.score);

  // Venue-fingerprint dedupe: two events refer to the same venue when their
  // "significant word" sets overlap. This survives crawler prefixes like
  // "Actualités - …" or "Braddel Babbel - Le spectacle - Parc Sënnesräich".
  const STOPWORDS = new Set([
    "actualites", "actualite", "spectacle", "programm", "programme",
    "centre", "parc", "park", "castle", "chateau", "schloss", "musee",
    "the", "and", "der", "die", "das", "les", "des", "with",
    "loisirs", "activite", "activites", "event", "events",
  ]);
  const fingerprint = (title: string): Set<string> => {
    const norm = title
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")   // strip accents
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ");
    const words = norm.split(/\s+/).filter((w) => w.length >= 5 && !STOPWORDS.has(w));
    return new Set(words);
  };
  const overlaps = (a: Set<string>, b: Set<string>): boolean => {
    // More than half of the shorter title: a farm's craft days and its Christmas
    // village share the farm's name and are still two outings.
    const shared = [...a].filter((w) => b.has(w)).length;
    return shared * 2 > Math.min(a.size, b.size);
  };

  const preferred = new Set(profile.preferredCantons ?? []);
  const hasPreferred = preferred.size > 0;

  // First pass: dedupe by venue-fingerprint. Keep ALL unique venues (not just
  // top 6), so we can apply cantonal quotas below without running out of
  // candidates.
  const seenFps: Set<string>[] = [];
  const uniqueByVenue: { ev: ApiEventSummary; score: number }[] = [];
  for (const s of withHits) {
    const fp = fingerprint(
      s.ev.title?.en ?? s.ev.title?.de ?? s.ev.title?.fr ?? "",
    );
    if (fp.size === 0) {
      uniqueByVenue.push(s);
      continue;
    }
    if (seenFps.some((prev) => overlaps(prev, fp))) continue;
    seenFps.push(fp);
    uniqueByVenue.push(s);
  }

  // Second pass: greedy pick with per-canton cap + home-canton reservation.
  const forYou: ApiEventSummary[] = [];
  const perCantonCount: Record<string, number> = {};
  const perSource: Record<string, number> = {};
  let homeCount = 0;

  const pushIfRoom = (ev: ApiEventSummary, isHome: boolean): boolean => {
    if (forYou.length >= FOR_YOU_SLOTS) return false;
    const canton = ev.canton ?? "?";
    const cnt = perCantonCount[canton] ?? 0;
    // Home canton is allowed up to MAX_PER_CANTON, other cantons the same
    // — but we soft-cap non-home cantons at half the slots so a strong
    // Luxembourg-city surplus can't shut out the rest of the country.
    const cap = isHome ? MAX_PER_CANTON : MAX_PER_CANTON;
    const source = ev.source_name ?? "?";
    if (cnt >= cap || (!source.includes("(Gemeng)") && (perSource[source] ?? 0) >= MAX_PER_SOURCE)) return false;
    perSource[source] = (perSource[source] ?? 0) + 1;
    forYou.push(ev);
    perCantonCount[canton] = cnt + 1;
    if (isHome) homeCount += 1;
    return true;
  };

  // Step A — reserve home-canton slots first if user picked cantons.
  if (hasPreferred) {
    for (const s of uniqueByVenue) {
      if (homeCount >= HOME_CANTON_RESERVED) break;
      if (preferred.has(s.ev.canton)) {
        pushIfRoom(s.ev, true);
      }
    }
  }

  // Step B — fill the remaining slots by score, honouring caps.
  const alreadyIn = new Set(forYou.map((e) => e.id));
  for (const s of uniqueByVenue) {
    if (forYou.length >= FOR_YOU_SLOTS) break;
    if (alreadyIn.has(s.ev.id)) continue;
    const isHome = hasPreferred && preferred.has(s.ev.canton);
    pushIfRoom(s.ev, isHome);
  }

  // Chosen by fit, shown by date: the list used to open with a play in the
  // middle of January and had the coming weekend in seventh place.
  const from = (ev: ApiEventSummary) => (ev.start_date > today ? ev.start_date : today);
  forYou.sort((a, b) => (from(a) < from(b) ? -1 : from(a) > from(b) ? 1 : 0));

  const forYouIds = new Set(forYou.map((e) => e.id));
  const others = events.filter((e) => !forYouIds.has(e.id));

  return { forYou, others, isPersonalized: true };
}
