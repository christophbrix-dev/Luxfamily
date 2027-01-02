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
//   - no opening hours written down here. They change every holiday; the link does
//     not. backend/pick_hours.py reads them anew each day, where a page prints them
//     by date. `price` only with the day it was read, and the screen says that day.
//     Where OpenStreetMap has hours, `osm` names the
//     entry: the screen shows them as what they are, somebody's note. A closure for the season is worth a date, see `reopens`.
//   - `osm` only after its hours were held against the place's own page. For MIGO,
//     All In and PiKo they were wrong: MIGO is shut on Mondays and Fridays.
//   - `baby` says only what the page in `sources` says, read on 30 December 2026.
//     A changing table nobody mentions is not listed as missing either.
//   - no coordinates we do not have. Without them the entry carries an address,
//     and with `village` the middle of its village: good enough to say how far.
//
// No imports, so scripts/test-picks.mjs can run it under plain node.

export const PICK_LISTS = ["rain", "sun", "wheelchair", "calm", "baby"] as const;
export type PickList = (typeof PICK_LISTS)[number];

export const PICK_SIGNS: Record<PickList, string> = { rain: "🌧️", sun: "☀️", wheelchair: "♿", calm: "🤫", baby: "🍼" };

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
  childrensMuseum: { en: "Museum for children to join in", de: "Mitmach-Museum für Kinder", fr: "Musée interactif pour enfants", lb: "Musée fir Kanner, fir matzemaachen", pt: "Museu interativo para crianças" },
  science: { en: "Science to try out", de: "Wissenschaft zum Ausprobieren", fr: "Les sciences à expérimenter", lb: "Wëssenschaft fir auszeprobéieren", pt: "Ciência para experimentar" },
  natureMuseum: { en: "Natural history museum", de: "Naturkundemuseum", fr: "Musée d'histoire naturelle", lb: "Naturmusée", pt: "Museu de história natural" },
  artMuseum: { en: "Museum of modern art", de: "Museum für moderne Kunst", fr: "Musée d'art moderne", lb: "Musée fir modern Konscht", pt: "Museu de arte moderna" },
  playground: { en: "Outdoor playground", de: "Spielplatz draußen", fr: "Aire de jeux en plein air", lb: "Spillplaz dobaussen", pt: "Parque infantil ao ar livre" },
  animalPark: { en: "Animal park", de: "Tierpark", fr: "Parc animalier", lb: "Déierepark", pt: "Parque de animais" },
  horses: { en: "Farm with horses and workshops", de: "Hof mit Pferden und Workshops", fr: "Ferme avec chevaux et ateliers", lb: "Haff mat Päerd an Atelieren", pt: "Quinta com cavalos e ateliês" },
  lake: { en: "Lake to walk around", de: "See zum Spazieren", fr: "Lac pour se promener", lb: "Séi fir ronderëm ze spadséieren", pt: "Lago para passear" },
  senses: { en: "Park for all the senses", de: "Park für alle Sinne", fr: "Parc pour tous les sens", lb: "Park fir all d'Sënner", pt: "Parque para todos os sentidos" },
  historyMuseum: { en: "Museum of history and art", de: "Museum für Geschichte und Kunst", fr: "Musée d'histoire et d'art", lb: "Musée fir Geschicht a Konscht", pt: "Museu de história e arte" },
  parents: { en: "Meeting place for parents", de: "Treffpunkt für Eltern", fr: "Lieu de rencontre pour parents", lb: "Treffpunkt fir Elteren", pt: "Ponto de encontro para pais" },
  babyTour: { en: "Museum tour for parents with a baby up to one year", de: "Museumsführung für Eltern mit Baby bis ein Jahr", fr: "Visite du musée pour parents avec bébé jusqu'à un an", lb: "Visitt am Musée fir Eltere mat Bëbee bis ee Joer", pt: "Visita ao museu para pais com bebé até um ano" },
  trail: { en: "Discovery trail for families", de: "Erlebnisweg für Familien", fr: "Sentier de découverte pour familles", lb: "Erliefniswee fir Famillen", pt: "Trilho de descoberta para famílias" },
  natureParkWalk: { en: "Nature park with animals and a trail", de: "Naturpark mit Tieren und Lehrpfad", fr: "Parc nature avec animaux et sentier", lb: "Naturpark mat Déieren a Léierpad", pt: "Parque natural com animais e trilho" },
  farm: { en: "Educational farm", de: "Pädagogischer Bauernhof", fr: "Ferme pédagogique", lb: "Pedagogesche Bauerenhaff", pt: "Quinta pedagógica" },
} as const satisfies Record<string, Words>;

/** What a page says about coming with a baby. */
export const BABY = {
  group: { en: "Meet-ups for parents with babies", de: "Treffen für Eltern mit Babys", fr: "Rencontres pour parents avec bébé", lb: "Treffe fir Eltere mat Bëbeeën", pt: "Encontros para pais com bebés" },
  freeNoSignUp: { en: "Free, no registration", de: "Gratis, ohne Anmeldung", fr: "Gratuit, sans inscription", lb: "Gratis, ouni Umeldung", pt: "Grátis, sem inscrição" },
  changing: { en: "Changing table", de: "Wickeltisch", fr: "Table à langer", lb: "Wéckeldësch", pt: "Fraldário" },
  stepFree: { en: "Step-free or with a lift", de: "Ohne Stufen oder mit Aufzug", fr: "Sans marches ou avec ascenseur", lb: "Ouni Trapen oder mat Lift", pt: "Sem degraus ou com elevador" },
  pushchairs: { en: "Space for pushchairs", de: "Platz für Kinderwagen", fr: "Espace pour poussettes", lb: "Plaz fir Kannerkutschen", pt: "Espaço para carrinhos de bebé" },
  smallest: { en: "Separate area for the smallest", de: "Eigener Bereich für die Kleinsten", fr: "Espace réservé aux tout-petits", lb: "Eegene Beräich fir déi Klengst", pt: "Espaço próprio para os mais pequenos" },
  fromZero: { en: "From age 0", de: "Ab 0 Jahren", fr: "Dès la naissance", lb: "Vun 0 Joer un", pt: "A partir dos 0 anos" },
  freeUnderTwo: { en: "Free under 2", de: "Unter 2 Jahren gratis", fr: "Gratuit avant 2 ans", lb: "Ënner 2 Joer gratis", pt: "Grátis antes dos 2 anos" },
  pool: { en: "Baby pool", de: "Babybecken", fr: "Bassin pour bébés", lb: "Basseng fir Bëbeeën", pt: "Piscina para bebés" },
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
  /** Closed on these weekdays in ordinary weeks, 0 is Sunday; from their own page
   * or the tourist office's. In the school holidays some open on them. */
  shut?: readonly number[];
  /** Closed on these dates every year, MM-DD, from their own page. */
  shutOn?: readonly string[];
  /** Needs a booking and is not open every day. */
  bookAhead?: boolean;
  /** Open to everybody for a few hours a week only. */
  fewHours?: boolean;
  /** Not a place that is open but something that happens on certain days. */
  setDates?: boolean;
  /** Required on the baby list, and only there: what is said, and where. */
  baby?: { says: readonly (keyof typeof BABY)[]; sources: readonly string[] };
  /** In euros, as their own page or the tourist office has it on that day. */
  price?: { child: readonly (readonly [ages: string, price: string])[]; adult?: string; /** Who goes along without playing. */ along?: string; hours?: number; /** What else has to be said, a key of strings.ts. */ longer?: "poolLonger"; read: string };
  /** What to look for to find what is on there. */
  events?: string;
  /** A way to walk: its length and how hard, as the tourist office has it. */
  walk?: { km: number; hard?: "easy" | "medium" };
  /** Nobody says whether a family can simply turn up. */
  callFirst?: boolean;
};

const VISIT = "https://www.visitluxembourg.com/place/";
const EISLEK = "https://www.visit-eislek.lu/";

export const PICKS: readonly HandPick[] = [
  // Indoor play
  { id: "migo", what: "indoorGolf", name: "MIGO", town: "Eschweiler", sign: "⛳", lists: ["rain", "baby"],
    shut: [1, 5], shutOn: ["01-01"],
    lat: 49.99622, lng: 5.9485, url: "https://www.migo.lu/", price: { child: [["0–1", "0"], ["2–4", "7"], ["5+", "10,50"]], along: "5,50", read: "2027-01-02" },
    baby: { says: ["fromZero", "smallest", "freeUnderTwo"],
      sources: ["https://www.migo.lu/fr/spillpark/informations-generales-spillpark", "https://www.migo.lu/fr/tarifs"] } },
  { id: "fuussekaul", what: "indoorPlay", name: "Fuussekaul", town: "Heiderscheid", sign: "🛝", lists: ["rain", "baby"],
    price: { child: [["", "7,50"]], read: "2027-01-02" }, lat: 49.87879, lng: 5.99306, url: "https://www.fuussekaul.lu/en/for-kids/indoor-playground",
    baby: { says: ["smallest"], sources: ["https://www.fuussekaul.lu/en/for-kids/indoor-playground"] } },
  { id: "all-in", what: "bowling", name: "All In Family Fun Center", town: "Heiderscheid", sign: "🎳", lists: ["rain", "baby"],
    shut: [1], shutOn: ["12-25", "01-01"],
    lat: 49.885965, lng: 5.983132, url: `${VISIT}all-in-family-fun-center-heiderscheid`,
    baby: { says: ["smallest"], sources: [`${VISIT}all-in-family-fun-center-heiderscheid`] } },
  { id: "arkadium", what: "arcade", name: "Arkadium", town: "Huldange", sign: "🎳", lists: ["rain"],
    lat: 50.18082, lng: 6.02273, url: `${VISIT}arkadium` },
  // Their own page could not be read. That it is an indoor playground is what a
  // family from here says; nothing else is claimed.
  { id: "yoyo", what: "indoorPlay", name: "YOYO", town: "Howald", sign: "🛝", lists: ["rain"],
    lat: 49.576668, lng: 6.137342, address: "105 Rue des Bruyères, L-1274 Howald", url: "https://www.yoyo.lu/" },
  { id: "fun-city", what: "indoorPlay", name: "Fun City / Gold Rush", town: "Pétange", sign: "🛝", lists: ["rain", "baby"],
    shut: [1],
    lat: 49.5561274, lng: 5.8625045, url: `${VISIT}fun-city`,
    baby: { says: ["smallest"], sources: [`${VISIT}fun-city`] } },
  { id: "beaufort", what: "indoorPlay", name: "Indoor-Spillplaz Jugendherberg", town: "Beaufort", sign: "🛝", lists: ["rain"],
    price: { child: [["1–3", "4,50"], ["4+", "8,50"]], read: "2027-01-02" }, lat: 49.83819, lng: 6.29486, url: `${VISIT}indoor-playground-and-bowling-center` },
  { id: "lultzhausen", what: "indoorPlay", name: "Indoor-Spillplaz Jugendherberg", town: "Lultzhausen", sign: "🛝", lists: ["rain"],
    village: { lat: 49.90887, lng: 5.89026 }, address: "Auberge de jeunesse, Lultzhausen",
    url: "https://www.visitluxembourg.com/lu/place/indoorspielplatz-in-der-jugendherberge-lultzhausen" },

  // Pools with something for small children
  { id: "aquanatour", what: "pool", name: "AquaNat'Our", town: "Hosingen", sign: "🏊", lists: ["rain"],
    lat: 49.992832, lng: 6.097084, url: `${VISIT}pool-complex-aquanatour`, price: { child: [["0–5", "0"], ["6–16", "5,50"]], adult: "8", hours: 2, longer: "poolLonger", read: "2027-01-02" } },
  // A school's pool: a few hours in the evening are for everybody.
  { id: "wiltz-pool", what: "pool", name: "Schwämm Wolz", town: "Wiltz", sign: "🏊", lists: ["rain"],
    village: { lat: 49.9663, lng: 5.9333 }, address: "Piscine, Wiltz", fewHours: true, url: `${VISIT}swimming-pool-wiltz` },
  { id: "les-thermes", what: "pool", name: "Les Thermes", town: "Strassen", sign: "🏊", lists: ["rain", "baby"],
    lat: 49.613926, lng: 6.070735, url: `${VISIT}les-thermes`,
    baby: { says: ["pool"], sources: [`${VISIT}les-thermes`] } },
  { id: "piko", what: "pool", name: "PiKo", town: "Rodange", sign: "🏊", lists: ["rain"],
    lat: 49.539911, lng: 5.845307, url: "https://www.visitluxembourg.com/fr/attraction/piko-piscine-kordall-rodange",
    // Until then its calendar at the tourist office says closed.
    reopens: "2027-01-05" },
  { id: "reidener-schwemm", what: "pool", name: "Réidener Schwemm", town: "Redange", sign: "🏊", lists: ["rain", "baby"],
    lat: 49.769847, lng: 5.89559, url: `${VISIT}reidener-schwemm`,
    baby: { says: ["pool"], sources: [`${VISIT}reidener-schwemm`] } },
  { id: "aquasud", what: "pool", name: "Aquasud", town: "Differdange", sign: "🏊", lists: ["rain"],
    lat: 49.5134857, lng: 5.8926225, url: `${VISIT}aquasud` },

  // Museums
  { id: "plomm", what: "childrensMuseum", name: "PLOMM Kannermusée", town: "Wiltz", sign: "🎨", lists: ["rain", "baby"],
    lat: 49.96674, lng: 5.92445, url: "https://www.plomm.lu/",
    bookAhead: true, baby: { says: ["fromZero"], sources: ["https://www.plomm.lu/bon-a-savoir/"] } },
  { id: "science-center", what: "science", name: "Luxembourg Science Center", town: "Differdange", sign: "🔬", lists: ["rain", "wheelchair"],
    shutOn: ["12-25", "12-26", "01-01"],
    lat: 49.5221, lng: 5.89438, osm: "osm:way/111268652", url: "https://www.science-center.lu/",
    access: "https://www.science-center.lu/en/faq" },
  { id: "naturmusee", what: "natureMuseum", name: "Naturmusée", town: "Luxembourg", sign: "🦕", lists: ["rain", "baby"],
    shut: [1], shutOn: ["01-01", "05-01", "06-23", "11-01", "12-25"],
    lat: 49.60973, lng: 6.13561, osm: "osm:way/33767420", url: "https://www.mnhn.lu/",
    baby: { says: ["changing", "stepFree"], sources: [`${VISIT}national-museum-of-natural-history`] } },
  { id: "mudam", what: "artMuseum", name: "Mudam", town: "Luxembourg", sign: "🎨", lists: ["wheelchair", "baby"],
    shut: [1], shutOn: ["12-25"],
    lat: 49.61679, lng: 6.14016, osm: "osm:way/9042342", url: "https://www.mudam.com/",
    access: "https://www.mudam.com/accessibility",
    baby: { says: ["changing", "stepFree"], sources: ["https://www.mudam.com/visit/accessibility"] } },
  { id: "nationalmusee", what: "historyMuseum", name: "Nationalmusée um Fëschmaart", town: "Luxembourg", sign: "🏺", lists: ["baby"],
    shut: [1], shutOn: ["01-01", "06-23", "11-01", "12-25"],
    lat: 49.611683, lng: 6.133713, url: "https://www.nationalmusee.lu/",
    baby: { says: ["changing", "stepFree"], sources: ["https://www.nationalmusee.lu/fr/visite/infos-pratiques/accessibilite"] } },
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
    lat: 50.03277, lng: 6.03818, url: "https://www.robbesscheier.lu/", events: "Robbesscheier", callFirst: true },
  // The north. From here two families had one place in the sun and then 39 km
  // to drive. The playgrounds from OpenStreetMap, the trails from visit-eislek.lu,
  // read on 2 January 2027. Nobody there says whether a pushchair gets through.
  { id: "kaul", what: "playground", name: "SpillPark Kaul", town: "Wiltz", sign: "🛝", lists: ["sun"],
    lat: 49.970254, lng: 5.934218 },
  { id: "op-der-lou", what: "playground", name: "Spillplaatz op der Lou", town: "Noertrange", sign: "🛝", lists: ["sun"],
    lat: 49.979579, lng: 5.911075 },
  { id: "waassersenneswee", what: "trail", name: "Waassersënneswee", town: "Lultzhausen", sign: "💧", lists: ["sun"],
    lat: 49.889797, lng: 5.899711, url: `${EISLEK}tour/wassersenneswee`, walk: { km: 2.7, hard: "easy" } },
  { id: "deierepad", what: "trail", name: "Déierepad Kautenbach", town: "Kautenbach", sign: "🦊", lists: ["sun"],
    village: { lat: 49.952845, lng: 6.019334 }, address: "Gare, Kautenbach", url: `${EISLEK}tour/animal-trail-kautenbach`, walk: { km: 3.9, hard: "medium" } },
  { id: "mam-robi", what: "trail", name: "Mam Robi duerch de Bësch", town: "Hosingen", sign: "🧝", lists: ["sun"],
    village: { lat: 49.992832, lng: 6.097084 }, address: "Parc, Hosingen", url: `${EISLEK}tour/circular-walk-forest-adventure-mam-robi-duerch-de-besch-1`, walk: { km: 2.8, hard: "easy" } },
  { id: "tiergarten-clervaux", what: "trail", name: "Alen Déieregaart", town: "Clervaux", sign: "🦌", lists: ["sun"],
    lat: 50.053047, lng: 6.03499, url: `${EISLEK}tour/wildpark-clervaux`, walk: { km: 2.8, hard: "medium" } },
  { id: "insekten-hachiville", what: "trail", name: "Insekte-Pad Hëlzer Klaus", town: "Hachiville", sign: "🐜", lists: ["sun"],
    village: { lat: 50.107368, lng: 5.922272 }, address: "Helzer Klaus, Hachiville", url: `${EISLEK}tour/insect-trail-hachiville`, walk: { km: 2.9, hard: "easy" } },
  { id: "bat-tunnel", what: "trail", name: "Fliedermaustunnel", town: "Troisvierges", sign: "🦇", lists: ["sun"],
    village: { lat: 50.1187, lng: 5.9931 }, address: "Gare, Troisvierges", url: `${EISLEK}tour/discovery-trail-the-bat-tunnel`, walk: { km: 3.1, hard: "easy" } },
  { id: "bedigen", what: "natureParkWalk", name: "In Bedigen", town: "Diekirch", sign: "🐂", lists: ["sun"],
    lat: 49.8625, lng: 6.1538, url: `${EISLEK}place/nature-discovery-park-in-bedigen`, walk: { km: 2.5 } },
  { id: "echternacher-sei", what: "lake", name: "Iechternacher Séi", town: "Echternach", sign: "🦆", lists: ["sun"],
    lat: 49.79992, lng: 6.4124 },

  // Calmer
  { id: "sennesraich", what: "senses", name: "Park Sënnesräich", town: "Lullange", sign: "👣", lists: ["calm", "wheelchair", "baby"],
    lat: 50.05847, lng: 5.93923, url: "https://www.sennesraich.lu/",
    access: `${VISIT}park-sennesraich`, reopens: "2027-01-16",
    baby: { says: ["changing", "stepFree"], sources: [`${VISIT}park-sennesraich`] } },
  { id: "neipeitsch", what: "farm", name: "An Neipeitsch", town: "Reimberg", sign: "🐄", lists: ["calm"],
    lat: 49.79775, lng: 5.952042, url: `${VISIT}padagogeschen-bauerenhaff-an-neipeitsch`, callFirst: true },
  { id: "knapphaff", what: "farm", name: "Um Knapphaff", town: "Knaphoscheid", sign: "🐑", lists: ["calm"],
    lat: 50.012747, lng: 5.9639459, url: `${VISIT}um-knapphaff`, callFirst: true },
  { id: "bechel", what: "farm", name: "Haff Om Béchel", town: "Asselborn", sign: "🐓", lists: ["calm"],
    lat: 50.0969385, lng: 5.9729841, url: `${VISIT}haff-om-bechel`, callFirst: true },
  { id: "hols-thein", what: "farm", name: "Hols Thein", town: "Goeblange", sign: "🚜", lists: ["calm"],
    lat: 49.66647, lng: 5.9617, url: `${VISIT}hols-thein`, callFirst: true },

  // With a baby. The ministry's parents' centres are in no guide for
  // families. Of the ten only those whose calendar had a group for babies in it
  // for January 2027. Their page names the town and no street.
  { id: "eltereforum-marnach", what: "parents", name: "Eltereforum Marnach", town: "Marnach", sign: "👶", lists: ["baby"],
    village: { lat: 50.05392, lng: 6.06636 }, address: "Eltereforum, Marnach", events: "Marnach", url: "https://eltereforum.lu/en/notre-agenda",
    setDates: true, baby: { says: ["group"], sources: ["https://eltereforum.lu/en/notre-agenda"] } },
  { id: "eltereforum-ettelbruck", what: "parents", name: "Eltereforum Ettelbruck", town: "Ettelbruck", sign: "👶", lists: ["baby"],
    village: { lat: 49.84663, lng: 6.09948 }, address: "Eltereforum, Ettelbruck", url: "https://eltereforum.lu/en/notre-agenda",
    setDates: true, baby: { says: ["group"], sources: ["https://eltereforum.lu/en/notre-agenda"] } },
  { id: "eltereforum-belval", what: "parents", name: "Eltereforum Esch-Belval", town: "Esch-sur-Alzette", sign: "👶", lists: ["baby"],
    village: { lat: 49.50003, lng: 5.94739 }, address: "Eltereforum, Esch-Belval", url: "https://eltereforum.lu/en/notre-agenda",
    setDates: true, baby: { says: ["group"], sources: ["https://eltereforum.lu/en/notre-agenda"] } },
  { id: "baby-hotline-cafe", what: "parents", name: "Baby Hotline-Café", town: "Itzig", sign: "☕", lists: ["baby"],
    lat: 49.585675, lng: 6.174509, address: "20, rue de Contern, L-5955 Itzig",
    url: "https://www.liewensufank.lu/de/2025/10/06/willkommen-im-baby-hotline-cafe/",
    setDates: true, baby: { says: ["group", "freeNoSignUp"], sources: ["https://www.liewensufank.lu/de/consultation/de-babyhotlinecafe/"] } },
  { id: "villa-vauban-bebes", what: "babyTour", name: "Parents & bébés, Villa Vauban", town: "Luxembourg", sign: "🖼️", lists: ["baby"],
    lat: 49.612985, lng: 6.122546, address: "18, avenue Emile Reuter, L-2420 Luxembourg",
    url: "https://www.luxembourg-city.com/en/place/other/visite-guidee-parents-bebes-wcd47j",
    setDates: true, baby: { says: ["changing", "pushchairs"], sources: ["https://www.luxembourg-city.com/en/place/other/visite-guidee-parents-bebes-wcd47j"] } },
];

/** How a place is on the day somebody wants to go. */
export type PickState = "open" | "later" | "soon" | "shut";

export type PickRow = HandPick & {
  /** From where the reader stands. */
  distanceKm?: number;
  /** From the main town of their canton, as the crow flies. */
  fromHome?: { km: number; canton: string };
  closed: boolean;
};

const nextDay = (iso: string) => new Date(Date.parse(`${iso}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** "date" when it is closed on that very day, "weekday" when it usually is. */
export function shutThen(p: HandPick, iso: string): "date" | "weekday" | null {
  if (p.shutOn?.includes(iso.slice(5))) return "date";
  return p.shut?.includes(new Date(`${iso}T12:00:00Z`).getUTCDay()) ? "weekday" : null;
}

/** What somebody setting out has to hear first. */
export function shutSoon(p: HandPick, today: string): { today: ReturnType<typeof shutThen>; tomorrow: ReturnType<typeof shutThen> } {
  return { today: shutThen(p, today), tomorrow: shutThen(p, nextDay(today)) };
}

/** From mid-October to February they hunt in the forests, says the tourist office. */
export const huntingTime = (iso: string): boolean => iso.slice(5) >= "10-15" || iso.slice(5) < "03-01";

export function isPickList(value: unknown): value is PickList {
  return PICK_LISTS.includes(value as PickList);
}

const point = (p: HandPick): Point | undefined => (p.lat !== undefined && p.lng !== undefined ? { lat: p.lat, lng: p.lng } : p.village);

/** An entry with how far it is, for the favourites and the search as well. */
export function asRow(
  p: HandPick, today: string, here: Point | null, distance: (a: Point, b: Point) => number, home: readonly (Point & { canton: string })[] = [],
): PickRow {
  const at = point(p);
  const from: readonly Point[] = here ? [here] : home;
  const km = at ? Math.min(...from.map((f) => distance(f, at))) : Infinity;
  const nearest = !here && at && home.find((h) => distance(h, at) === km);
  return {
    ...p,
    closed: p.reopens !== undefined && today < p.reopens,
    distanceKm: here && Number.isFinite(km) ? km : undefined,
    fromHome: nearest ? { km, canton: nearest.canton } : undefined,
  };
}

/** For the search: Redange at 22 km stood below Rodange at 48. */
export const nearestFirst = (rows: readonly PickRow[]): PickRow[] =>
  rows.map((p) => ({ p, km: p.distanceKm ?? p.fromHome?.km ?? Infinity })).sort((a, b) => a.km - b.km || 0).map(({ p }) => p);

/**
 * One list, in the order a family can use it: what is surely open, what opens
 * later, what we do not know, what closes within the hour, then with a booking,
 * then what is shut, then for the season; nearest first, then those whose distance we do not know.
 * `today` is the day one wants to go, so it may be tomorrow.
 * Without a position it goes by `home`, the nearest of the cantons the reader
 * chose, and says how far from there: that is where they live, not where they stand.
 * With neither it keeps the order it was written in.
 */
export function picksFor(
  list: PickList, today: string, here: Point | null, distance: (a: Point, b: Point) => number,
  home: readonly (Point & { canton: string })[] = [],
  /** What is written down for that day, where anything is. */
  how: (p: HandPick) => PickState | null = () => null,
): PickRow[] {
  // With a child pulling at one's coat a place one cannot go to now is no first
  // suggestion: PLOMM led the list and takes bookings only.
  const rank = (p: PickRow) => {
    const state = how(p);
    // Written down for the very day, it beats what is usual on that weekday.
    if (p.closed) return 6;
    if (state) return { open: 0, later: 1, soon: 3, shut: 5 }[state];
    return shutThen(p, today) ? 5 : p.bookAhead || p.fewHours ? 4 : 2;
  };
  const from: readonly Point[] = here ? [here] : home;
  const away = (p: HandPick) => {
    const at = point(p);
    return at ? Math.min(...from.map((f) => distance(f, at))) : Infinity;
  };
  return PICKS
    .filter((p) => p.lists.includes(list))
    .map((p) => asRow(p, today, here, distance, home))
    .sort((a, b) => rank(a) - rank(b)
      || (from.length ? away(a) - away(b) || 0 : 0));
}

/** With a baby that door comes first; then rain in the forecast, or the dark, puts "rain" first. */
export function listOrder(weatherCode: number | null, baby = false, dark = false): PickList[] {
  if (baby) return ["baby", ...listOrder(weatherCode, false, dark).filter((list) => list !== "baby")];
  // WMO codes: from 51 on something falls from the sky.
  if (weatherCode !== null && weatherCode >= 51) return [...PICK_LISTS];
  if (!dark && weatherCode !== null && weatherCode <= 2) return ["sun", "rain", "wheelchair", "calm", "baby"];
  return [...PICK_LISTS];
}
