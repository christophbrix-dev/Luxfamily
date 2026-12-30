// Where to go when it rains: places chosen by hand.
//
// The 7,856 places from OpenStreetMap cannot answer this. They hold two indoor
// playgrounds, both without a name, file MIGO under "playground" and All In
// under "bowling", and say nothing at all about how quiet a place is. So these
// lists are picked by people who know the country, and every entry was looked
// up on 27 December 2026.
//
// Rules for adding one:
//   - `wheelchair` only with `access`, the page where it is written: by the
//     place, its city, the tourist office or whoever built it. The reader gets
//     that link too. A family in front of a flight of stairs does not come back
//     to this app.
//   - nothing we cannot tell is still there. The Indian Forest in Vianden waits
//     for that: its page did not answer.
//   - `calm` is a recommendation and the screen says so. Hardly any place
//     states how loud it is.
//   - no opening hours and no prices. They change every holiday; the link does
//     not. A closure for the season is worth a date, see `reopens`.
//   - no coordinates we do not have. Without them the entry carries an address
//     and stands behind those whose distance is known.
//
// No imports, so scripts/test-picks.mjs can run it under plain node.

export const PICK_LISTS = ["rain", "sun", "wheelchair", "calm"] as const;
export type PickList = (typeof PICK_LISTS)[number];

export const PICK_SIGNS: Record<PickList, string> = { rain: "🌧️", sun: "☀️", wheelchair: "♿", calm: "🤫" };

export type HandPick = {
  id: string;
  name: string;
  town: string;
  sign: string;
  lists: readonly PickList[];
  lat?: number;
  lng?: number;
  /** For the maps app, where we have no coordinate. */
  address?: string;
  /** Their own page, or the tourist office's where theirs says nothing. */
  url?: string;
  /** Where the access for wheelchairs is stated. Required on that list. */
  access?: string;
  /** First open day after a seasonal closure, YYYY-MM-DD. */
  reopens?: string;
  /** Nobody says whether a family can simply turn up. */
  callFirst?: boolean;
};

const VISIT = "https://www.visitluxembourg.com/place/";

export const PICKS: readonly HandPick[] = [
  // Indoor play
  { id: "migo", name: "MIGO", town: "Eschweiler", sign: "⛳", lists: ["rain"],
    lat: 49.99622, lng: 5.9485, url: "https://www.migo.lu/" },
  { id: "fuussekaul", name: "Fuussekaul", town: "Heiderscheid", sign: "🛝", lists: ["rain"],
    lat: 49.87879, lng: 5.99306, url: "https://www.fuussekaul.lu/en/for-kids/indoor-playground" },
  { id: "all-in", name: "All In Family Fun Center", town: "Heiderscheid", sign: "🎳", lists: ["rain"],
    lat: 49.885965, lng: 5.983132, url: `${VISIT}all-in-family-fun-center-heiderscheid` },
  { id: "arkadium", name: "Arkadium", town: "Huldange", sign: "🎳", lists: ["rain"],
    lat: 50.18082, lng: 6.02273, url: `${VISIT}arkadium` },
  // Their own page could not be read, and nothing is claimed beyond that they exist.
  { id: "yoyo", name: "YOYO", town: "Howald", sign: "🛝", lists: ["rain"],
    address: "105 Rue des Bruyères, L-1274 Howald", url: "https://www.yoyo.lu/" },
  { id: "fun-city", name: "Fun City / Gold Rush", town: "Pétange", sign: "🛝", lists: ["rain"],
    lat: 49.5561274, lng: 5.8625045, url: `${VISIT}fun-city` },
  { id: "beaufort", name: "Indoor-Spillplaz Jugendherberg", town: "Beaufort", sign: "🛝", lists: ["rain"],
    lat: 49.83819, lng: 6.29486, url: `${VISIT}indoor-playground-and-bowling-center` },
  { id: "lultzhausen", name: "Indoor-Spillplaz Jugendherberg", town: "Lultzhausen", sign: "🛝", lists: ["rain"],
    address: "Auberge de jeunesse, Lultzhausen",
    url: "https://www.visitluxembourg.com/lu/place/indoorspielplatz-in-der-jugendherberge-lultzhausen" },

  // Pools with something for small children
  { id: "les-thermes", name: "Les Thermes", town: "Strassen", sign: "🏊", lists: ["rain"],
    lat: 49.613926, lng: 6.070735, url: `${VISIT}les-thermes` },
  { id: "piko", name: "PiKo", town: "Rodange", sign: "🏊", lists: ["rain"],
    lat: 49.539911, lng: 5.845307, url: "https://www.visitluxembourg.com/fr/attraction/piko-piscine-kordall-rodange" },
  { id: "reidener-schwemm", name: "Reidener Schwemm", town: "Redange", sign: "🏊", lists: ["rain"],
    lat: 49.769847, lng: 5.89559, url: `${VISIT}reidener-schwemm` },
  { id: "aquasud", name: "Aquasud", town: "Differdange", sign: "🏊", lists: ["rain"],
    lat: 49.5134857, lng: 5.8926225, url: `${VISIT}aquasud` },

  // Museums
  { id: "plomm", name: "PLOMM Kannermusée", town: "Wiltz", sign: "🎨", lists: ["rain"],
    lat: 49.96674, lng: 5.92445, url: "https://www.plomm.lu/" },
  { id: "science-center", name: "Luxembourg Science Center", town: "Differdange", sign: "🔬", lists: ["rain", "wheelchair"],
    lat: 49.5221, lng: 5.89438, url: "https://www.science-center.lu/",
    access: "https://www.science-center.lu/en/faq" },
  { id: "naturmusee", name: "Naturmusée", town: "Luxembourg", sign: "🦕", lists: ["rain"],
    lat: 49.60973, lng: 6.13561, url: "https://www.mnhn.lu/" },
  { id: "mudam", name: "Mudam", town: "Luxembourg", sign: "🎨", lists: ["wheelchair"],
    lat: 49.61679, lng: 6.14016, url: "https://www.mudam.com/",
    access: "https://www.mudam.com/accessibility" },
  // The City Museum is said to be accessible as well. Its page could not be read
  // on that day, so it waits until somebody has seen the sentence.

  // Outside
  { id: "pirateschiff", name: "Pirateschëff", town: "Luxembourg", sign: "🏴‍☠️", lists: ["sun"],
    lat: 49.6104, lng: 6.12299, url: `${VISIT}playground-avenue-monterey-pirate-ship` },
  // Only partly accessible, so it is not on the wheelchair list.
  { id: "bambesch", name: "Spillplaz Bambësch", town: "Luxembourg", sign: "🌳", lists: ["sun"],
    lat: 49.63243, lng: 6.11359, url: `${VISIT}forest-playground-bambesch` },
  { id: "merl", name: "Spillplaz Märeler Park", town: "Luxembourg", sign: "🛝", lists: ["sun", "wheelchair"],
    lat: 49.606268, lng: 6.111937, url: "https://www.luxembourg-city.com/en/place/parc/inclusive-playground-merl-park",
    access: "https://chronicle.lu/category/at-home/62397-luxembourg-city-inaugurates-eur3-81m-inclusive-playground-at-merl-park" },
  { id: "op-soltgen", name: "Spillplaz Op Soltgen", town: "Schifflange", sign: "🛝", lists: ["wheelchair"],
    address: "Op Soltgen, Schifflange",
    access: "https://designforall.org/good-practices/2026/playground-area-op-soltgen-schifflange" },
  { id: "parc-merveilleux", name: "Parc Merveilleux", town: "Bettembourg", sign: "🦜", lists: ["sun", "wheelchair"],
    lat: 49.51055, lng: 6.11994, url: "https://www.parc-merveilleux.lu/",
    // What is stated is its inclusive playground, not every path of the park.
    access: "https://chronicle.lu/category/things-to-see-do/36628-inclusive-playground-inaugurated-at-parc-merveilleux",
    reopens: "2027-03-20" },
  { id: "deierepark", name: "Escher Déierepark", town: "Esch-sur-Alzette", sign: "🐐", lists: ["sun"],
    lat: 49.48241, lng: 5.98546 },
  { id: "robbesscheier", name: "Robbesscheier", town: "Munshausen", sign: "🐴", lists: ["sun"],
    lat: 50.03277, lng: 6.03818, url: "https://www.robbesscheier.lu/" },
  { id: "echternacher-sei", name: "Iechternacher Séi", town: "Echternach", sign: "🦆", lists: ["sun"],
    lat: 49.79992, lng: 6.4124 },

  // Calmer
  { id: "sennesraich", name: "Park Sënnesräich", town: "Lullange", sign: "👣", lists: ["calm", "wheelchair"],
    lat: 50.05847, lng: 5.93923, url: "https://www.sennesraich.lu/",
    access: `${VISIT}park-sennesraich`, reopens: "2027-01-16" },
  { id: "neipeitsch", name: "An Neipeitsch", town: "Reimberg", sign: "🐄", lists: ["calm"],
    lat: 49.79775, lng: 5.952042, url: `${VISIT}padagogeschen-bauerenhaff-an-neipeitsch`, callFirst: true },
  { id: "knapphaff", name: "Um Knapphaff", town: "Knaphoscheid", sign: "🐑", lists: ["calm"],
    lat: 50.012747, lng: 5.9639459, url: `${VISIT}um-knapphaff`, callFirst: true },
  { id: "bechel", name: "Haff Om Béchel", town: "Asselborn", sign: "🐓", lists: ["calm"],
    lat: 50.0969385, lng: 5.9729841, url: `${VISIT}haff-om-bechel`, callFirst: true },
  { id: "hols-thein", name: "Hols Thein", town: "Goeblange", sign: "🚜", lists: ["calm"],
    lat: 49.66647, lng: 5.9617, url: `${VISIT}hols-thein`, callFirst: true },
];

type Point = { lat: number; lng: number };
export type PickRow = HandPick & { distanceKm?: number; closed: boolean };

export function isPickList(value: unknown): value is PickList {
  return PICK_LISTS.includes(value as PickList);
}

/**
 * One list, in the order a family can use it: open before closed for the
 * season, then nearest first, then those whose distance we do not know.
 * Without a position it goes by `home`, the nearest of the cantons the reader
 * chose, and says no distance: that is where they live, not where they stand.
 * With neither it keeps the order it was written in.
 */
export function picksFor(
  list: PickList, today: string, here: Point | null, distance: (a: Point, b: Point) => number,
  home: readonly Point[] = [],
): PickRow[] {
  const from = here ? [here] : home;
  const away = ({ lat, lng }: HandPick) => (lat === undefined || lng === undefined
    ? Infinity : Math.min(...from.map((point) => distance(point, { lat, lng }))));
  return PICKS
    .filter((p) => p.lists.includes(list))
    .map((p) => ({
      ...p,
      closed: p.reopens !== undefined && today < p.reopens,
      distanceKm: here && Number.isFinite(away(p)) ? away(p) : undefined,
    }))
    .sort((a, b) => Number(a.closed) - Number(b.closed)
      || (from.length ? away(a) - away(b) || 0 : 0));
}

/** Rain in the forecast puts "rain" first; otherwise the order stands. */
export function listOrder(weatherCode: number | null): PickList[] {
  // WMO codes: from 51 on something falls from the sky.
  if (weatherCode !== null && weatherCode >= 51) return [...PICK_LISTS];
  if (weatherCode !== null && weatherCode <= 2) return ["sun", "rain", "wheelchair", "calm"];
  return [...PICK_LISTS];
}
