// Turning the filter sheet into a question the server can answer.
//
// Every one of these used to be applied in the app, to whatever had been
// downloaded — which was 200 events out of 401. Choosing "Spillplaz" searched
// 200 rows and returned whatever happened to be among them; whether the one
// playground event was there depended on its date.
//
// The backend takes all of it now. Filtering where the data is means the
// answer covers everything, and the reply is small enough to be complete.

/** Everything the list screens can ask for. Empty fields are left out. */
export type EventQuery = {
  canton?: string | null;
  /** Any of these — the server treats several as an OR. */
  category?: readonly string[];
  /** "Indoor" | "Outdoor". "All" means do not ask. */
  type?: string | null;
  ageMin?: number | null;
  ageMax?: number | null;
  /** Only ever narrowing: false means "do not care", never "only the ones without". */
  wheelchair?: boolean;
  sensory?: boolean;
  freeParking?: boolean;
  /** ISO dates, inclusive. */
  dateFrom?: string | null;
  dateTo?: string | null;
  q?: string | null;
  /**
   * Where the user is. Both halves or neither — a latitude without a longitude
   * is not half a position, it is no position, and the server reads it as "no
   * filter" rather than guessing.
   */
  near?: { lat: number; lng: number } | null;
  /** Kilometres. Only meaningful together with `near`. */
  radiusKm?: number | null;
};

function iso(d: Date): string {
  // Local calendar date, not UTC. `toISOString` would roll over to tomorrow
  // for anyone east of Greenwich after their evening — which is Luxembourg,
  // every evening.
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * The window one of the DATE_OPTIONS chips means, relative to `today`.
 *
 * "Anytime" returns nothing to constrain, which is what an unset filter should
 * do. The weekend is the coming Saturday and Sunday; asked *on* a Saturday or
 * Sunday it means this one, because somebody looking for weekend plans on
 * Saturday morning means today.
 */
export function dateWindow(
  option: string,
  today: Date = new Date(),
): { dateFrom?: string; dateTo?: string } {
  const start = new Date(today);
  start.setHours(0, 0, 0, 0);

  if (option === "Today") {
    return { dateFrom: iso(start), dateTo: iso(start) };
  }

  if (option === "Tomorrow") {
    const next = new Date(start);
    next.setDate(start.getDate() + 1);
    return { dateFrom: iso(next), dateTo: iso(next) };
  }

  if (option === "This weekend" || option === "Next weekend") {
    const day = start.getDay();              // 0 Sunday … 6 Saturday
    const saturday = new Date(start);
    if (day === 0) {
      saturday.setDate(start.getDate() - 1); // Sunday: the weekend is now
    } else {
      saturday.setDate(start.getDate() + ((6 - day + 7) % 7));
    }
    if (option === "Next weekend") saturday.setDate(saturday.getDate() + 7);
    const sunday = new Date(saturday);
    sunday.setDate(saturday.getDate() + 1);
    // Never offer a Saturday that has already passed.
    const from = saturday < start ? start : saturday;
    return { dateFrom: iso(from), dateTo: iso(sunday) };
  }

  if (option === "Next 7 days") {
    const end = new Date(start);
    end.setDate(start.getDate() + 7);
    return { dateFrom: iso(start), dateTo: iso(end) };
  }

  return {};
}

/**
 * What one of the DISTANCE_OPTIONS chips means, given where the user is.
 *
 * Returns nothing when the chip is "Anywhere" *or* when there is no position,
 * and the second case is the one that matters. A chip that is lit, counted in
 * the "active filters" badge and applied to nothing is exactly what the date
 * chip used to be — drawn, counted, and never sent anywhere. Here the screen
 * asks `needsLocation` and says so instead of pretending.
 */
export function radiusWindow(
  option: string,
  coords: { lat: number; lng: number } | null,
): { near?: { lat: number; lng: number }; radiusKm?: number } {
  const km = /^(\d{1,3})\s*km$/i.exec(option.trim());
  if (!km || !coords) return {};
  return { near: coords, radiusKm: Number(km[1]) };
}

/** True when a radius is wanted and cannot be applied, so the screen can say so. */
export function needsLocation(
  option: string,
  coords: { lat: number; lng: number } | null,
): boolean {
  return /^\d{1,3}\s*km$/i.test(option.trim()) && !coords;
}

/** "4-6" -> [4, 6]. "All" and anything unparseable -> nothing. */
export function ageWindow(option: string): { ageMin?: number; ageMax?: number } {
  const match = /^(\d{1,2})-(\d{1,2})$/.exec(option.trim());
  if (!match) return {};
  return { ageMin: Number(match[1]), ageMax: Number(match[2]) };
}

/**
 * The query string, leading "?" included, or "" when nothing is being asked.
 *
 * Booleans are sent only when true. Sending `wheelchair=false` would be
 * harmless today — the server reads it as "do not care" — but writing it out
 * invites the opposite reading later, and the switches are off by default.
 */
export function buildEventQuery(query: EventQuery = {}): string {
  const params = new URLSearchParams();

  if (query.canton) params.append("canton", query.canton);
  if (query.type && query.type !== "All") params.append("type", query.type);
  for (const category of query.category ?? []) params.append("category", category);

  if (typeof query.ageMin === "number") params.append("age_min", String(query.ageMin));
  if (typeof query.ageMax === "number") params.append("age_max", String(query.ageMax));

  if (query.wheelchair) params.append("wheelchair", "true");
  if (query.sensory) params.append("sensory", "true");
  if (query.freeParking) params.append("free_parking", "true");

  if (query.dateFrom) params.append("date_from", query.dateFrom);
  if (query.dateTo) params.append("date_to", query.dateTo);

  // Both halves or neither, and a radius alone is not a filter — sending
  // `radius_km` without a position would read as though something had been
  // narrowed when nothing had.
  if (query.near && typeof query.radiusKm === "number") {
    params.append("near_lat", String(query.near.lat));
    params.append("near_lng", String(query.near.lng));
    params.append("radius_km", String(query.radiusKm));
  }

  const trimmed = query.q?.trim();
  if (trimmed) params.append("q", trimmed);

  const rendered = params.toString();
  return rendered ? `?${rendered}` : "";
}
