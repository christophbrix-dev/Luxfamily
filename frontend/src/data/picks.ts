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
//   - no opening hours and no prices written down here. They change every
//     holiday; the link does not. Where OpenStreetMap has hours, `osm` names the
//     entry: the screen shows them as what they are, somebody's note. A closure for the season is worth a date, see `reopens`.
//   - no coordinates we do not have. Without them the entry carries an address,
//     and with `village` the middle of its village: good enough to say how far.
//
// No imports, so scripts/test-picks.mjs can run it under plain node.

export const PICK_LISTS = ["rain", "sun", "wheelchair", "calm"] as const;
export type PickList = (typeof PICK_LISTS)[number];

export const PICK_SIGNS: Record<PickList, string> = { rain: "🌧️", sun: "☀️", wheelchair: "♿", calm: "🤫" };

type Words = { en: string; de: string; fr: string; lb: string; pt: string };

/**
 * What it is, in a few words. "MIGO, Eschweiler" told two parents nothing, and
 * they were seven kilometres away from it.
 */
export const WHAT = {
  indoorPlay: { en: "Indoor playground", de: "Indoor-Spielplatz", fr: "Aire de jeux intérieure", lb: "Spillplaz dobannen", pt: "Parque infantil coberto" },
  indoorGolf: { en: "Indoor mini golf and play park", de: "Indoor-Minigolf und Spielpark", fr: "Mini-golf intérieur et parc de jeux", lb: "Minigolf a Spillpark dobannen", pt: "Minigolfe coberto e parque de jogos" },
  bowling: { en: "Bowling and indoor play area", de: "Bowling und Spielbereich drinnen", fr: "Bowling et espace de jeux intérieur", lb: "Bowling a Spillberäich dobannen", pt: "Bowling e espaço de jogos coberto" },
  arcade: { en: "Bowling, arcade and virtual games", de: "Bowling, Spielautomaten und virtuelle Spiele", fr: "Bowling, jeux d'arcade et jeux virtuels", lb: "Bowling, Spillautomaten a virtuell Spiller", pt: "Bowling, máquinas de jogos e jogos virtuais" },
  pool: { en: "Swimming pool", de: "Schwimmbad", fr: "Piscine", lb: "Schwämm", pt: "Piscina" },
  childrensMuseum: { en: "Museum for children to join in", de: "Mitmach-Museum für Kinder", fr: "Musée interactif pour enfants", lb: "Musée fir matzemaachen, fir Kanner", pt: "Museu interativo para crianças" },
  science: { en: "Science to try out", de: "Wissenschaft zum Ausprobieren", fr: "Les sciences à expérimenter", lb: "Wëssenschaft fir auszeprobéieren", pt: "Ciência para experimentar" },
  natureMuseum: { en: "Natural history museum", de: "Naturkundemuseum", fr: "Musée d'histoire naturelle", lb: "Naturmusée", pt: "Museu de história natural" },
  artMuseum: { en: "Museum of modern art", de: "Museum für moderne Kunst", fr: "Musée d'art moderne", lb: "Musée fir modern Konscht", pt: "Museu de arte moderna" },
  playground: { en: "Outdoor playground", de: "Spielplatz draußen", fr: "Aire de jeux en plein air", lb: "Spillplaz dobaussen", pt: "Parque infantil ao ar livre" },
  animalPark: { en: "Animal park", de: "Tierpark", fr: "Parc animalier", lb: "Déierepark", pt: "Parque de animais" },
  horses: { en: "Farm with horses and workshops", de: "Hof mit Pferden und Workshops", fr: "Ferme avec chevaux et ateliers", lb: "Haff mat Päerd an Atelieren", pt: "Quinta com cavalos e ateliês" },
  lake: { en: "Lake to walk around", de: "See zum Spazieren", fr: "Lac pour se promener", lb: "Séi fir ronderëm ze spadséieren", pt: "Lago para passear" },
  senses: { en: "Park for all the senses", de: "Park für alle Sinne", fr: "Parc pour tous les sens", lb: "Park fir all d'Sënner", pt: "Parque para todos os sentidos" },
  farm: { en: "Educational farm", de: "Pädagogischer Bauernhof", fr: "Ferme pédagogique", lb: "Pedagogesche Bauerenhaff", pt: "Quinta pedagógica" },
} as const satisfies Record<string, Words>;

type Point = { lat: number; lng: number };

export type HandPick = {
  id: string;
  name: string;
  what: keyof typeof WHAT;
  town: string;
  sign: string;
  lists: readonly PickList[];
  lat?: number;
  lng?: number;
  /** For the maps app, where we have no coordinate. */
  address?: string;
  /** The middle of the village, for the order and a rough distance only. */
  village?: Point;
  /** Its entry in OpenStreetMap, where that has opening hours. */
  osm?: string;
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
  { id: "migo", what: "indoorGolf", name: "MIGO", town: "Eschweiler", sign: "⛳", lists: ["rain"],
    lat: 49.99622, lng: 5.9485, osm: "osm:node/6321752112", url: "https://www.migo.lu/" },
  { id: "fuussekaul", what: "indoorPlay", name: "Fuussekaul", town: "Heiderscheid", sign: "🛝", lists: ["rain"],
    lat: 49.87879, lng: 5.99306, url: "https://www.fuussekaul.lu/en/for-kids/indoor-playground" },
  { id: "all-in", what: "bowling", name: "All In Family Fun Center", town: "Heiderscheid", sign: "🎳", lists: ["rain"],
    lat: 49.885965, lng: 5.983132, osm: "osm:node/11093058027", url: `${VISIT}all-in-family-fun-center-heiderscheid` },
  { id: "arkadium", what: "arcade", name: "Arkadium", town: "Huldange", sign: "🎳", lists: ["rain"],
    lat: 50.18082, lng: 6.02273, url: `${VISIT}arkadium` },
  // Their own page could not be read. That it is an indoor playground is what a
  // family from here says; nothing else is claimed.
  { id: "yoyo", what: "indoorPlay", name: "YOYO", town: "Howald", sign: "🛝", lists: ["rain"],
    lat: 49.576668, lng: 6.137342, address: "105 Rue des Bruyères, L-1274 Howald", url: "https://www.yoyo.lu/" },
  { id: "fun-city", what: "indoorPlay", name: "Fun City / Gold Rush", town: "Pétange", sign: "🛝", lists: ["rain"],
    lat: 49.5561274, lng: 5.8625045, url: `${VISIT}fun-city` },
  { id: "beaufort", what: "indoorPlay", name: "Indoor-Spillplaz Jugendherberg", town: "Beaufort", sign: "🛝", lists: ["rain"],
    lat: 49.83819, lng: 6.29486, url: `${VISIT}indoor-playground-and-bowling-center` },
  { id: "lultzhausen", what: "indoorPlay", name: "Indoor-Spillplaz Jugendherberg", town: "Lultzhausen", sign: "🛝", lists: ["rain"],
    village: { lat: 49.90887, lng: 5.89026 }, address: "Auberge de jeunesse, Lultzhausen",
    url: "https://www.visitluxembourg.com/lu/place/indoorspielplatz-in-der-jugendherberge-lultzhausen" },

  // Pools with something for small children
  { id: "les-thermes", what: "pool", name: "Les Thermes", town: "Strassen", sign: "🏊", lists: ["rain"],
    lat: 49.613926, lng: 6.070735, url: `${VISIT}les-thermes` },
  { id: "piko", what: "pool", name: "PiKo", town: "Rodange", sign: "🏊", lists: ["rain"],
    lat: 49.539911, lng: 5.845307, osm: "osm:way/460959054", url: "https://www.visitluxembourg.com/fr/attraction/piko-piscine-kordall-rodange" },
  { id: "reidener-schwemm", what: "pool", name: "Reidener Schwemm", town: "Redange", sign: "🏊", lists: ["rain"],
    lat: 49.769847, lng: 5.89559, url: `${VISIT}reidener-schwemm` },
  { id: "aquasud", what: "pool", name: "Aquasud", town: "Differdange", sign: "🏊", lists: ["rain"],
    lat: 49.5134857, lng: 5.8926225, url: `${VISIT}aquasud` },

  // Museums
  { id: "plomm", what: "childrensMuseum", name: "PLOMM Kannermusée", town: "Wiltz", sign: "🎨", lists: ["rain"],
    lat: 49.96674, lng: 5.92445, url: "https://www.plomm.lu/" },
  { id: "science-center", what: "science", name: "Luxembourg Science Center", town: "Differdange", sign: "🔬", lists: ["rain", "wheelchair"],
    lat: 49.5221, lng: 5.89438, osm: "osm:way/111268652", url: "https://www.science-center.lu/",
    access: "https://www.science-center.lu/en/faq" },
  { id: "naturmusee", what: "natureMuseum", name: "Naturmusée", town: "Luxembourg", sign: "🦕", lists: ["rain"],
    lat: 49.60973, lng: 6.13561, osm: "osm:way/33767420", url: "https://www.mnhn.lu/" },
  { id: "mudam", what: "artMuseum", name: "Mudam", town: "Luxembourg", sign: "🎨", lists: ["wheelchair"],
    lat: 49.61679, lng: 6.14016, osm: "osm:way/9042342", url: "https://www.mudam.com/",
    access: "https://www.mudam.com/accessibility" },
  // The City Museum is said to be accessible as well. Its page could not be read
  // on that day, so it waits until somebody has seen the sentence.

  // Outside
  { id: "pirateschiff", what: "playground", name: "Pirateschëff", town: "Luxembourg", sign: "🏴‍☠️", lists: ["sun"],
    lat: 49.6104, lng: 6.12299, url: `${VISIT}playground-avenue-monterey-pirate-ship` },
  // Only partly accessible, so it is not on the wheelchair list.
  { id: "bambesch", what: "playground", name: "Spillplaz Bambësch", town: "Luxembourg", sign: "🌳", lists: ["sun"],
    lat: 49.63243, lng: 6.11359, url: `${VISIT}forest-playground-bambesch` },
  { id: "merl", what: "playground", name: "Spillplaz Märeler Park", town: "Luxembourg", sign: "🛝", lists: ["sun", "wheelchair"],
    lat: 49.606268, lng: 6.111937, url: "https://www.luxembourg-city.com/en/place/parc/inclusive-playground-merl-park",
    access: "https://chronicle.lu/category/at-home/62397-luxembourg-city-inaugurates-eur3-81m-inclusive-playground-at-merl-park" },
  { id: "op-soltgen", what: "playground", name: "Spillplaz Op Soltgen", town: "Schifflange", sign: "🛝", lists: ["wheelchair"],
    village: { lat: 49.50585, lng: 6.01362 }, address: "Op Soltgen, Schifflange",
    access: "https://designforall.org/good-practices/2026/playground-area-op-soltgen-schifflange" },
  { id: "parc-merveilleux", what: "animalPark", name: "Parc Merveilleux", town: "Bettembourg", sign: "🦜", lists: ["sun", "wheelchair"],
    lat: 49.51055, lng: 6.11994, url: "https://www.parc-merveilleux.lu/",
    // What is stated is its inclusive playground, not every path of the park.
    access: "https://chronicle.lu/category/things-to-see-do/36628-inclusive-playground-inaugurated-at-parc-merveilleux",
    reopens: "2027-03-20" },
  { id: "deierepark", what: "animalPark", name: "Escher Déierepark", town: "Esch-sur-Alzette", sign: "🐐", lists: ["sun"],
    lat: 49.48241, lng: 5.98546 },
  { id: "robbesscheier", what: "horses", name: "Robbesscheier", town: "Munshausen", sign: "🐴", lists: ["sun"],
    lat: 50.03277, lng: 6.03818, url: "https://www.robbesscheier.lu/" },
  { id: "echternacher-sei", what: "lake", name: "Iechternacher Séi", town: "Echternach", sign: "🦆", lists: ["sun"],
    lat: 49.79992, lng: 6.4124 },

  // Calmer
  { id: "sennesraich", what: "senses", name: "Park Sënnesräich", town: "Lullange", sign: "👣", lists: ["calm", "wheelchair"],
    lat: 50.05847, lng: 5.93923, url: "https://www.sennesraich.lu/",
    access: `${VISIT}park-sennesraich`, reopens: "2027-01-16" },
  { id: "neipeitsch", what: "farm", name: "An Neipeitsch", town: "Reimberg", sign: "🐄", lists: ["calm"],
    lat: 49.79775, lng: 5.952042, url: `${VISIT}padagogeschen-bauerenhaff-an-neipeitsch`, callFirst: true },
  { id: "knapphaff", what: "farm", name: "Um Knapphaff", town: "Knaphoscheid", sign: "🐑", lists: ["calm"],
    lat: 50.012747, lng: 5.9639459, url: `${VISIT}um-knapphaff`, callFirst: true },
  { id: "bechel", what: "farm", name: "Haff Om Béchel", town: "Asselborn", sign: "🐓", lists: ["calm"],
    lat: 50.0969385, lng: 5.9729841, url: `${VISIT}haff-om-bechel`, callFirst: true },
  { id: "hols-thein", what: "farm", name: "Hols Thein", town: "Goeblange", sign: "🚜", lists: ["calm"],
    lat: 49.66647, lng: 5.9617, url: `${VISIT}hols-thein`, callFirst: true },
];

export type PickRow = HandPick & {
  /** From where the reader stands. */
  distanceKm?: number;
  /** From the main town of their canton, as the crow flies. */
  fromHome?: { km: number; canton: string };
  closed: boolean;
};

export function isPickList(value: unknown): value is PickList {
  return PICK_LISTS.includes(value as PickList);
}

/**
 * One list, in the order a family can use it: open before closed for the
 * season, then nearest first, then those whose distance we do not know.
 * Without a position it goes by `home`, the nearest of the cantons the reader
 * chose, and says how far from there: that is where they live, not where they stand.
 * With neither it keeps the order it was written in.
 */
export function picksFor(
  list: PickList, today: string, here: Point | null, distance: (a: Point, b: Point) => number,
  home: readonly (Point & { canton: string })[] = [],
): PickRow[] {
  const from: readonly Point[] = here ? [here] : home;
  const point = (p: HandPick) => (p.lat !== undefined && p.lng !== undefined ? { lat: p.lat, lng: p.lng } : p.village);
  const away = (p: HandPick) => {
    const at = point(p);
    return at ? Math.min(...from.map((f) => distance(f, at))) : Infinity;
  };
  return PICKS
    .filter((p) => p.lists.includes(list))
    .map((p) => {
      const km = away(p), at = point(p);
      const nearest = !here && at && home.find((h) => distance(h, at) === km);
      return {
        ...p,
        closed: p.reopens !== undefined && today < p.reopens,
        distanceKm: here && Number.isFinite(km) ? km : undefined,
        fromHome: nearest ? { km, canton: nearest.canton } : undefined,
      };
    })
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
