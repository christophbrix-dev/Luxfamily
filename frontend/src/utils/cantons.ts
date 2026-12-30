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
  Echternach: { lat: 49.7217, lng: 6.4225 },
  Grevenmacher: { lat: 49.6800, lng: 6.4400 },
  Remich: { lat: 49.5453, lng: 6.3667 },
  Mersch: { lat: 49.7500, lng: 6.1067 },
  Capellen: { lat: 49.6461, lng: 5.9906 },
  Redange: { lat: 49.7639, lng: 5.8850 },
};

/**
 * Where to measure from when the phone does not say: the middle of the chosen
 * cantons. For the order only. Nobody is told a distance from it, because
 * nobody said they were standing there.
 */
export function homePoint(preferred: readonly string[]): Point | null {
  const points = preferred.map((id) => CENTRES[id]).filter(Boolean);
  // All over the country is not a corner of it.
  if (!points.length || points.length > 4) return null;
  const mean = (pick: (p: Point) => number) => points.reduce((sum, p) => sum + pick(p), 0) / points.length;
  return { lat: mean((p) => p.lat), lng: mean((p) => p.lng) };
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
