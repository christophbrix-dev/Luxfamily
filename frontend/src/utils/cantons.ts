// The reader's own corner of the country.
//
// Two parents in Winseler picked "Wiltz" and got four exhibitions in the
// capital, and PLOMM, four kilometres away, as number thirteen of fifteen. The
// answer was stored and only the events tab ever looked at it.
//
// No imports, so scripts/test-home-picks.mjs and test-picks.mjs can run this.

export type Point = { lat: number; lng: number };

const CENTRES: Record<string, Point> = {
  Luxembourg: { lat: 49.6117, lng: 6.1319 },
  "Esch-sur-Alzette": { lat: 49.4959, lng: 5.9807 },
  Diekirch: { lat: 49.8683, lng: 6.1560 },
  Clervaux: { lat: 50.0546, lng: 6.0289 },
  Wiltz: { lat: 49.9663, lng: 5.9333 },
  Vianden: { lat: 49.9333, lng: 6.2036 },
  Echternach: { lat: 49.8119, lng: 6.4217 },
  Grevenmacher: { lat: 49.6800, lng: 6.4400 },
  Remich: { lat: 49.5453, lng: 6.3667 },
  Mersch: { lat: 49.7500, lng: 6.1067 },
  Capellen: { lat: 49.6461, lng: 5.9906 },
  Redange: { lat: 49.7639, lng: 5.8850 },
};

/**
 * Where to measure from when the phone does not say: the chosen cantons, each
 * for itself. Halfway between Clervaux and Remich lies neither. A
 * distance from there names the town: nobody said they were standing in it.
 */
export function homePoints(preferred: readonly string[]): Point[] {
  return homeCantons(preferred).map(({ lat, lng }) => ({ lat, lng }));
}

/** The same points with the name of the canton's town, to say what they are. */
export function homeCantons(preferred: readonly string[]): (Point & { canton: string })[] {
  const known = preferred.filter((id) => CENTRES[id]).map((canton) => ({ ...CENTRES[canton], canton }));
  // All over the country is not a corner of it.
  return known.length > 4 ? [] : known;
}

// Adjacent-canton map — if the user picked a canton, its neighbours count
// as a "soft match" instead of a demotion. Keeps our Northern user seeing
// Clervaux content when they only ticked "Wiltz" or "Diekirch".
const NEIGHBOR_CANTONS: Record<string, string[]> = {
  Luxembourg:         ["Mersch", "Capellen", "Esch-sur-Alzette", "Grevenmacher", "Remich"],
  "Esch-sur-Alzette": ["Luxembourg", "Capellen"],
  Capellen:           ["Luxembourg", "Esch-sur-Alzette", "Mersch", "Redange"],
  Mersch:             ["Luxembourg", "Capellen", "Redange", "Diekirch"],
  Redange:            ["Capellen", "Mersch", "Wiltz"],
  Diekirch:           ["Mersch", "Wiltz", "Clervaux", "Vianden", "Echternach", "Grevenmacher"],
  Vianden:            ["Diekirch", "Clervaux"],
  Wiltz:              ["Redange", "Diekirch", "Clervaux"],
  Clervaux:           ["Wiltz", "Diekirch", "Vianden"],
  Echternach:         ["Diekirch", "Grevenmacher"],
  Grevenmacher:       ["Diekirch", "Echternach", "Remich", "Luxembourg"],
  Remich:             ["Grevenmacher", "Luxembourg"],
};

export function cantonAffinity(eventCanton: string, preferred: readonly string[]): number {
  if (!preferred.length) return 0;
  if (preferred.includes(eventCanton)) return 3;             // direct hit — strong local bias
  for (const p of preferred) {
    if ((NEIGHBOR_CANTONS[p] ?? []).includes(eventCanton)) {
      return 1;                                              // neighbouring
    }
  }
  return -0.5;                                               // far away — mild demotion
}

/** How far from the nearest of their cantons' towns, as the crow flies; null without one or closer than `atLeast`. */
export function fromHome(at: { lat?: number | null; lng?: number | null }, preferred: readonly string[], atLeast = 2): { km: number; canton: string } | null {
  if (!at.lat || !at.lng) return null;
  let best: { km: number; canton: string } | null = null;
  for (const home of homeCantons(preferred)) {
    const north = (at.lat - home.lat) * 111.2, east = (at.lng - home.lng) * 111.2 * Math.cos((home.lat * Math.PI) / 180);
    const km = Math.hypot(north, east);
    if (!best || km < best.km) best = { km, canton: home.canton };
  }
  return best && best.km >= atLeast ? best : null;
}
