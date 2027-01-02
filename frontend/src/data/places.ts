// Static seed data for Luxembourg family activities.
// Translations are provided per language; pick via getPlace(id, lang).

export type Lang = "en" | "de" | "fr" | "lb" | "pt";

/**
 * A translated text — all five languages, Lëtzebuergesch included.
 *
 * `lb` was optional while the translations were being written. They are now
 * complete (215/215), so the requirement is real again: a text added without
 * a Luxembourgish version does not compile. That is the point — Luxembourgish
 * is not a nice-to-have here, and a type is the only reviewer that never
 * forgets to check. Portuguese joined on the same terms.
 */
export type LocalizedString = Record<Lang, string>;

export type Canton =
  | "Capellen"
  | "Clervaux"
  | "Diekirch"
  | "Echternach"
  | "Esch-sur-Alzette"
  | "Grevenmacher"
  | "Luxembourg"
  | "Mersch"
  | "Redange"
  | "Remich"
  | "Vianden"
  | "Wiltz";

export const CANTONS: Canton[] = [
  "Capellen",
  "Clervaux",
  "Diekirch",
  "Echternach",
  "Esch-sur-Alzette",
  "Grevenmacher",
  "Luxembourg",
  "Mersch",
  "Redange",
  "Remich",
  "Vianden",
  "Wiltz",
];

export type Place = {
  id: number;
  /** The real event id when this came from the API. The demo entries have none. */
  sourceId?: string;
  /**
   * Start date as YYYY-MM-DD, for grouping and sorting.
   *
   * `date` below is a display string in three languages and cannot be compared
   * or ordered. The demo entries have no real date at all, which is why the
   * calendar used to carry three hard-coded ones.
   */
  startDate?: string;
  /** "cancelled" or "postponed" when the source says so. */
  status?: string;
  /** Last day, when the event states one. */
  endDate?: string | null;
  title: LocalizedString;
  short: LocalizedString;
  type: "Outdoor" | "Indoor" | "Event" | "Educational";
  age: string;
  /** False when the source gave no age at all — the card says so. */
  ageStated?: boolean;
  /** What the description is written in, where that is clear. */
  priceFree?: boolean;
  priceSource?: string;
  /** How well the point is known: "address", "street", "locality", "commune", "canton". */
  precision?: string;
  textLangs?: ("lb" | "de" | "fr" | "en")[];
  fieldLangs?: Partial<Record<string, "lb" | "de" | "fr" | "en">>;
  village?: string;
  mustSignUp?: boolean;
  signUpUrl?: string;
  walkKm?: number | null;
  spoken?: ("lb" | "de" | "fr" | "en" | "pt")[];
  textLang?: "lb" | "de" | "fr" | "en" | null;
  ageMin: number;
  ageMax: number;
  /**
   * Kilometres from the user — absent unless we actually know.
   *
   * The demo entries each carry a fixed number written into this file, not a
   * measurement. The app has no location permission, so live records have no
   * distance to report and components hide the pill rather than print "0.0 km"
   * as though it meant something.
   */
  distanceKm?: number;
  town: string;
  canton: Canton;
  category: string[];
  weatherFit: LocalizedString;
  image: string;
  date: LocalizedString;
  time: string;
  // null when the source never stated a price. Zero means free — the two were
  // the same value until 528 imported events all claimed to cost nothing.
  priceAdult: number | null;
  priceChild: number | null;
  priceLabel: LocalizedString;
  accessibility: LocalizedString;
  description: LocalizedString;
  lat: number;
  lng: number;
  bookable: boolean;
  /** null until people have actually rated it — then no star is shown. */
  rating: number | null;
  wheelchair?: boolean;
  sensoryFriendly?: boolean;
  freeParking?: boolean;
};

export const CATEGORIES = [
  "Animals",
  "Culture",
  "Music",
  "Theatre",
  "Playgrounds",
  "Water",
  "Nature",
  "Sports",
  "Workshops",
  "Festivals",
  "Food",
] as const;

/** The same groups the onboarding asks for; several may be ticked. */
export const AGE_OPTIONS = ["0-3", "4-8", "9-14", "15+"] as const;
export const DATE_OPTIONS = ["Today", "Tomorrow", "This weekend", "Next weekend", "Next 7 days", "Anytime"] as const;

// How far from the user the list may reach. "Anywhere" is the default, because
// the app has to work for somebody who has not shared a position and for
// somebody planning a day out in another canton.
//
// 10 / 25 / 50 in a country 82 km from end to end: 10 km is the neighbourhood,
// 25 km is most of a working day's radius from the capital, and 50 km reaches
// almost anywhere in Luxembourg from almost anywhere else.
export const DISTANCE_OPTIONS = ["10 km", "25 km", "50 km", "Anywhere"] as const;
