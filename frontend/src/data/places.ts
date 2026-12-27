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

export const PLACES: Place[] = [
  {
    id: 1,
    title: {
      en: "Visit the Farm A Schmatten",
      de: "Besuch auf dem Bauernhof A Schmatten",
      fr: "Visite de la Ferme A Schmatten",
      lb: "Besuch um Bauerenhaff A Schmatten",
      pt: "Visita à quinta A Schmatten",
    },
    short: {
      en: "Meet animals, play and discover nature.",
      de: "Tiere treffen, spielen und Natur entdecken.",
      fr: "Rencontrer les animaux, jouer et explorer la nature.",
      lb: "Déieren treffen, spillen an d'Natur entdecken.",
      pt: "Conhecer animais, brincar e descobrir a natureza.",
    },
    type: "Outdoor",
    age: "2-10",
    ageMin: 2,
    ageMax: 10,
    distanceKm: 2.4,
    town: "Walferdange",
    canton: "Luxembourg",
    category: ["Animals", "Nature"],
    weatherFit: {
      en: "Sunny & 18 degrees",
      de: "Sonnig & 18 Grad",
      fr: "Ensoleille & 18 degres",
      lb: "Sonneg & 18 Grad",
      pt: "Sol e 18 graus",
    },
    image:
      "https://images.unsplash.com/photo-1500595046743-cd271d694d30?auto=format&fit=crop&w=1200&q=80",
    date: { en: "Open daily", de: "Täglich offen", fr: "Ouvert tous les jours", lb: "All Dag op", pt: "Aberto todos os dias", },
    time: "10:00 - 18:00",
    priceAdult: 6,
    priceChild: 4,
    priceLabel: {
      en: "EUR 6 / adult - EUR 4 / child",
      de: "6 EUR / Erw. - 4 EUR / Kind",
      fr: "6 EUR / adulte - 4 EUR / enfant",
      lb: "6 EUR / Erwuessen - 4 EUR / Kand",
      pt: "6 EUR / adulto - 4 EUR / criança",
    },
    accessibility: {
      en: "Stroller friendly",
      de: "Kinderwagenfreundlich",
      fr: "Accessible poussette",
      lb: "Kannerwoenfrëndlech",
      pt: "Adequado a carrinhos de bebé",
    },
    description: {
      en: "A friendly educational farm where kids can meet animals, explore nature and play in the big outdoor area.",
      de: "Ein freundlicher Lern-Bauernhof, wo Kinder Tiere kennenlernen, die Natur erkunden und im grossen Aussenbereich spielen.",
      fr: "Une ferme pedagogique conviviale ou les enfants rencontrent des animaux et explorent la nature.",
      lb: "E frëndlechen pädagogesche Bauerenhaff, wou Kanner Déiere kenneléieren, d'Natur entdecken an am grousse Bausseberäich spille kënnen.",
      pt: "Uma quinta pedagógica acolhedora, onde as crianças conhecem animais, exploram a natureza e brincam ao ar livre.",
    },
    lat: 49.6608,
    lng: 6.1336,
    bookable: true,
    rating: 4.8,
  },
  {
    id: 2,
    title: {
      en: "Mudam Family Workshop",
      de: "Mudam Familien-Workshop",
      fr: "Atelier Famille Mudam",
      lb: "Mudam Familljen-Workshop",
      pt: "Ateliê para famílias no Mudam",
    },
    short: {
      en: "Creative workshop for kids and parents.",
      de: "Kreativer Workshop für Kinder und Eltern.",
      fr: "Atelier créatif pour enfants et parents.",
      lb: "Kreative Workshop fir Kanner an Elteren.",
      pt: "Ateliê criativo para crianças e pais.",
    },
    type: "Indoor",
    age: "4-12",
    ageMin: 4,
    ageMax: 12,
    distanceKm: 1.8,
    town: "Luxembourg City",
    canton: "Luxembourg",
    category: ["Culture", "Workshops"],
    weatherFit: {
      en: "Perfect for rainy afternoons",
      de: "Perfekt für regnerische Nachmittage",
      fr: "Parfait pour les après-midi pluvieux",
      lb: "Perfekt fir verreent Nomëtteger",
      pt: "Perfeito para tardes de chuva",
    },
    image:
      "https://images.unsplash.com/photo-1607453998774-d533f65dac99?auto=format&fit=crop&w=1200&q=80",
    date: {
      en: "Saturday, 25 May",
      de: "Samstag, 25. Mai",
      fr: "Samedi 25 mai",
      lb: "Samschdeg, 25. Mee",
      pt: "Sábado, 25 de maio",
    },
    time: "15:00 - 16:30",
    priceAdult: 0,
    priceChild: 0,
    priceLabel: {
      en: "Free with museum ticket",
      de: "Gratis mit Museumsticket",
      fr: "Gratuit avec billet musée",
      lb: "Gratis mam Musée-Ticket",
      pt: "Gratuito com bilhete do museu",
    },
    accessibility: {
      en: "Barrier-free",
      de: "Barrierefrei",
      fr: "Sans barrieres",
      lb: "Barrièrefräi",
      pt: "Sem barreiras",
    },
    description: {
      en: "Hands-on art activities designed for families, with rotating themes inspired by current exhibitions.",
      de: "Praktische Kunstaktivitaeten für Familien, mit wechselnden Themen inspiriert von aktuellen Ausstellungen.",
      fr: "Activités artistiques pratiques pour les familles, thèmes inspirés des expositions en cours.",
      lb: "Praktesch Konschtaktivitéite fir Famillen, mat wiesselnden Themen inspiréiert vun den aktuellen Ausstellungen.",
      pt: "Atividades artísticas práticas para famílias, com temas inspirados nas exposições em curso.",
    },
    lat: 49.6411,
    lng: 6.1417,
    bookable: true,
    rating: 4.6,
  },
  {
    id: 3,
    title: {
      en: "Street Food Festival Luxembourg",
      de: "Street Food Festival Luxemburg",
      fr: "Festival Street Food Luxembourg",
      lb: "Street Food Festival Lëtzebuerg",
      pt: "Festival de Street Food do Luxemburgo",
    },
    short: {
      en: "Tasty food, music and activities.",
      de: "Leckeres Essen, Musik und Aktivitäten.",
      fr: "Cuisine savoureuse, musique et animations.",
      lb: "Lecker Iessen, Musek an Aktivitéiten.",
      pt: "Boa comida, música e animação.",
    },
    type: "Event",
    age: "All",
    ageMin: 0,
    ageMax: 99,
    distanceKm: 3.1,
    town: "Kirchberg",
    canton: "Luxembourg",
    category: ["Festivals"],
    weatherFit: {
      en: "Best on dry evenings",
      de: "Am besten an trockenen Abenden",
      fr: "Mieux par soirees seches",
      lb: "Am beschten un dréchenen Owenter",
      pt: "Melhor em noites sem chuva",
    },
    image:
      "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=1200&q=80",
    date: { en: "Today", de: "Heute", fr: "Aujourd'hui", lb: "Haut", pt: "Hoje", },
    time: "11:00 - 22:00",
    priceAdult: 0,
    priceChild: 0,
    priceLabel: {
      en: "Free entry",
      de: "Eintritt frei",
      fr: "Entree libre",
      lb: "Gratis Entrée",
      pt: "Entrada livre",
    },
    accessibility: {
      en: "Step-free access",
      de: "Stufenloser Zugang",
      fr: "Acces sans marches",
      lb: "Zougang ouni Trapen",
      pt: "Acesso sem degraus",
    },
    description: {
      en: "A lively family-friendly food festival with street food stalls, music and open public spaces.",
      de: "Ein lebendiges familienfreundliches Essensfestival mit Streetfood-Staenden, Musik und offenen Plaetzen.",
      fr: "Un festival convivial avec stands de street food, musique et espaces ouverts.",
      lb: "E liewegt famillefrëndlecht Iessensfestival mat Street-Food-Stänn, Musek an oppene Plazen.",
      pt: "Um festival animado para toda a família, com bancas de comida, música e espaços ao ar livre.",
    },
    lat: 49.6308,
    lng: 6.1620,
    bookable: false,
    rating: 4.4,
  },
  {
    id: 4,
    title: {
      en: "Kizou Indoor Play",
      de: "Kizou Indoor Spielplatz",
      fr: "Kizou Aire de Jeux Couverte",
      lb: "Kizou Indoor-Spillplaz",
      pt: "Kizou, parque infantil coberto",
    },
    short: {
      en: "Indoor playground for all ages.",
      de: "Indoor-Spielplatz für alle Altersgruppen.",
      fr: "Aire de jeux couverte pour tous.",
      lb: "Indoor-Spillplaz fir all Alter.",
      pt: "Parque infantil coberto para todas as idades.",
    },
    type: "Indoor",
    age: "0-10",
    ageMin: 0,
    ageMax: 10,
    distanceKm: 2.0,
    town: "Strassen",
    canton: "Luxembourg",
    category: ["Playgrounds"],
    weatherFit: {
      en: "Great when it rains",
      de: "Super bei Regen",
      fr: "Ideal sous la pluie",
      lb: "Super wann et reent",
      pt: "Ótimo quando chove",
    },
    image:
      "https://images.unsplash.com/photo-1597524678053-faf08e5e1aff?auto=format&fit=crop&w=1200&q=80",
    date: { en: "Open daily", de: "Täglich offen", fr: "Ouvert tous les jours", lb: "All Dag op", pt: "Aberto todos os dias", },
    time: "09:30 - 18:30",
    priceAdult: 0,
    priceChild: 12,
    priceLabel: {
      en: "EUR 12 / child",
      de: "12 EUR / Kind",
      fr: "12 EUR / enfant",
      lb: "12 EUR / Kand",
      pt: "12 EUR / criança",
    },
    accessibility: {
      en: "Stroller parking",
      de: "Kinderwagen-Parkplatz",
      fr: "Parking poussettes",
      lb: "Kannerwon-Parking",
      pt: "Espaço para carrinhos de bebé",
    },
    description: {
      en: "An energetic indoor play zone with soft play, climbing areas and a cafe for parents.",
      de: "Eine energiegeladene Indoor-Spielzone mit Soft-Play, Kletterbereich und Cafe für Eltern.",
      fr: "Une zone de jeux interieure dynamique avec espaces souples, escalade et cafe pour parents.",
      lb: "Eng flott Indoor-Spillzon mat Soft-Play, Kletterberäich an engem Café fir d'Elteren.",
      pt: "Um espaço coberto cheio de energia, com zonas de brincar, escalada e um café para os pais.",
    },
    lat: 49.6181,
    lng: 6.0780,
    bookable: true,
    rating: 4.5,
  },
  {
    id: 5,
    title: {
      en: "Natur Musee",
      de: "Naturmuseum",
      fr: "Musée National d'Histoire Naturelle",
      lb: "Naturmusée",
      pt: "Museu Nacional de História Natural",
    },
    short: {
      en: "Interactive museum about nature.",
      de: "Interaktives Museum über die Natur.",
      fr: "Musée interactif sur la nature.",
      lb: "Interaktive Musée iwwer d'Natur.",
      pt: "Museu interativo sobre a natureza.",
    },
    type: "Educational",
    age: "4-12",
    ageMin: 4,
    ageMax: 12,
    distanceKm: 1.6,
    town: "Luxembourg City",
    canton: "Luxembourg",
    category: ["Culture", "Nature"],
    weatherFit: {
      en: "Excellent indoor backup",
      de: "Ausgezeichnete Indoor-Option",
      fr: "Excellent plan B en intérieur",
      lb: "Exzellent Indoor-Alternativ",
      pt: "Excelente alternativa em espaço coberto",
    },
    image:
      "https://images.unsplash.com/photo-1503424886307-b090341d25d1?auto=format&fit=crop&w=1200&q=80",
    date: { en: "Open daily", de: "Täglich offen", fr: "Ouvert tous les jours", lb: "All Dag op", pt: "Aberto todos os dias", },
    time: "10:00 - 18:00",
    priceAdult: 5,
    priceChild: 0,
    priceLabel: {
      en: "EUR 5 / adult - kids free",
      de: "5 EUR / Erw. - Kinder gratis",
      fr: "5 EUR / adulte - enfants gratuits",
      lb: "5 EUR / Erwuessen - Kanner gratis",
      pt: "5 EUR / adulto - crianças grátis",
    },
    accessibility: {
      en: "Barrier-free",
      de: "Barrierefrei",
      fr: "Sans barrieres",
      lb: "Barrièrefräi",
      pt: "Sem barreiras",
    },
    description: {
      en: "Interactive exhibitions about wildlife, geology and ecosystems with plenty for curious children.",
      de: "Interaktive Ausstellungen über Tierwelt, Geologie und Ökosysteme mit viel für neugierige Kinder.",
      fr: "Expositions interactives sur la faune, la geologie et les ecosystemes pour enfants curieux.",
      lb: "Interaktiv Ausstellungen iwwer d'Déierewelt, d'Geologie an d'Ökosystemer mat vill fir virwëtzeg Kanner.",
      pt: "Exposições interativas sobre fauna, geologia e ecossistemas, com muito para crianças curiosas.",
    },
    lat: 49.6126,
    lng: 6.1399,
    bookable: true,
    rating: 4.7,
  },
  {
    id: 6,
    title: {
      en: "Parc Merveilleux Bettembourg",
      de: "Parc Merveilleux Bettemburg",
      fr: "Parc Merveilleux Bettembourg",
      lb: "Parc Merveilleux Beetebuerg",
      pt: "Parc Merveilleux Bettembourg",
    },
    short: {
      en: "Fairytale park with animals and rides.",
      de: "Maerchenpark mit Tieren und Fahrgeschaeften.",
      fr: "Parc de contes avec animaux et manages.",
      lb: "Mäerchepark mat Déieren an Attraktiounen.",
      pt: "Parque de contos de fadas com animais e diversões.",
    },
    type: "Outdoor",
    age: "2-12",
    ageMin: 2,
    ageMax: 12,
    distanceKm: 14.0,
    town: "Bettembourg",
    canton: "Esch-sur-Alzette",
    category: ["Animals", "Nature", "Playgrounds"],
    weatherFit: {
      en: "Best on sunny days",
      de: "Am besten an sonnigen Tagen",
      fr: "Au mieux par temps ensoleille",
      lb: "Am beschten u sonnegen Deeg",
      pt: "Melhor em dias de sol",
    },
    image:
      "https://images.unsplash.com/photo-1502086223501-7ea6ecd79368?auto=format&fit=crop&w=1200&q=80",
    date: {
      en: "Open daily until October",
      de: "Täglich offen bis Oktober",
      fr: "Ouvert tous les jours jusqu'en octobre",
      lb: "All Dag op bis Oktober",
      pt: "Aberto todos os dias até outubro",
    },
    time: "10:00 - 19:00",
    priceAdult: 14,
    priceChild: 11,
    priceLabel: {
      en: "EUR 14 / adult - EUR 11 / child",
      de: "14 EUR / Erw. - 11 EUR / Kind",
      fr: "14 EUR / adulte - 11 EUR / enfant",
      lb: "14 EUR / Erwuessen - 11 EUR / Kand",
      pt: "14 EUR / adulto - 11 EUR / criança",
    },
    accessibility: {
      en: "Stroller friendly",
      de: "Kinderwagenfreundlich",
      fr: "Accessible poussette",
      lb: "Kannerwoenfrëndlech",
      pt: "Adequado a carrinhos de bebé",
    },
    description: {
      en: "A magical adventure park combining fairytale scenes, animal enclosures, playgrounds and a small train.",
      de: "Ein magischer Abenteuerpark mit Maerchenszenen, Tiergehegen, Spielplaetzen und einer kleinen Bahn.",
      fr: "Un parc d'aventure magique avec contes, enclos d'animaux, aires de jeux et un petit train.",
      lb: "E magesche Fräizäitpark mat Mäercheszenen, Déiereparken, Spillplazen an engem klengen Zuch.",
      pt: "Um parque de aventuras mágico, com contos de fadas, animais, parques infantis e um pequeno comboio.",
    },
    lat: 49.5179,
    lng: 6.0922,
    bookable: true,
    rating: 4.9,
  },
  {
    id: 7,
    title: {
      en: "Mullerthal Hike for Kids",
      de: "Mullerthal Wanderung für Kinder",
      fr: "Randonnee Mullerthal pour Enfants",
      lb: "Mëllerdall-Wanderung fir Kanner",
      pt: "Caminhada no Mullerthal para crianças",
    },
    short: {
      en: "Family-friendly trail in the Little Switzerland.",
      de: "Familienfreundlicher Pfad in der kleinen Schweiz.",
      fr: "Sentier familial dans la petite Suisse.",
      lb: "Famillefrëndleche Wee an der Klenger Schwäiz.",
      pt: "Percurso para famílias na Pequena Suíça.",
    },
    type: "Outdoor",
    age: "5-12",
    ageMin: 5,
    ageMax: 12,
    distanceKm: 28.0,
    town: "Echternach",
    canton: "Echternach",
    category: ["Nature"],
    weatherFit: {
      en: "Cool forest, great on hot days",
      de: "Kuehler Wald, ideal bei Hitze",
      fr: "Foret fraiche, ideale par chaleur",
      lb: "Kille Bësch, ideal bei Hëtzt",
      pt: "Floresta fresca, ideal em dias quentes",
    },
    image:
      "https://images.unsplash.com/photo-1551632811-561732d1e306?auto=format&fit=crop&w=1200&q=80",
    date: { en: "Anytime", de: "Jederzeit", fr: "A tout moment", lb: "Zu all Zäit", pt: "Em qualquer altura", },
    time: "08:00 - sunset",
    priceAdult: 0,
    priceChild: 0,
    priceLabel: { en: "Free", de: "Kostenlos", fr: "Gratuit", lb: "Gratis", pt: "Gratuito", },
    accessibility: {
      en: "Hiking shoes recommended",
      de: "Wanderschuhe empfohlen",
      fr: "Chaussures de randonnee recommandees",
      lb: "Wanderschong recommandéiert",
      pt: "Recomenda-se calçado de caminhada",
    },
    description: {
      en: "Discover dramatic sandstone rocks, mossy forest and waterfalls on a gentle loop tailored for kids.",
      de: "Entdecke dramatische Sandsteinfelsen, moosigen Wald und Wasserfaelle auf einer sanften Schleife.",
      fr: "Decouvrez des rochers de gres, foret moussue et cascades sur une boucle douce.",
      lb: "Entdeck imposant Sandsteefielsen, moosege Bësch a Waasserfäll op enger einfacher Ronn fir Kanner.",
      pt: "Descubra rochas de arenito impressionantes, floresta com musgo e cascatas num percurso circular fácil para crianças.",
    },
    lat: 49.7333,
    lng: 6.4167,
    bookable: false,
    rating: 4.8,
  },
  {
    id: 8,
    title: {
      en: "Aquasud Swimming Pool",
      de: "Aquasud Schwimmbad",
      fr: "Piscine Aquasud",
      lb: "Aquasud Schwämm",
      pt: "Piscina Aquasud",
    },
    short: {
      en: "Family pool with slides and shallow areas.",
      de: "Familienbad mit Rutschen und flachen Bereichen.",
      fr: "Piscine familiale avec toboggans.",
      lb: "Famillebad mat Rutschen a flaache Beräicher.",
      pt: "Piscina para famílias com escorregas e zonas pouco profundas.",
    },
    type: "Indoor",
    age: "0-12",
    ageMin: 0,
    ageMax: 12,
    distanceKm: 18.0,
    town: "Oberkorn",
    canton: "Esch-sur-Alzette",
    category: ["Water"],
    weatherFit: {
      en: "Any weather",
      de: "Bei jedem Wetter",
      fr: "Par tous les temps",
      lb: "Bei all Wieder",
      pt: "Com qualquer tempo",
    },
    image:
      "https://images.unsplash.com/photo-1576013551627-0cc20b96c2a7?auto=format&fit=crop&w=1200&q=80",
    date: { en: "Open daily", de: "Täglich offen", fr: "Ouvert tous les jours", lb: "All Dag op", pt: "Aberto todos os dias", },
    time: "08:00 - 21:00",
    priceAdult: 5.5,
    priceChild: 3.5,
    priceLabel: {
      en: "EUR 5.5 / adult - EUR 3.5 / child",
      de: "5,50 EUR / Erw. - 3,50 EUR / Kind",
      fr: "5,50 EUR / adulte - 3,50 EUR / enfant",
      lb: "5,50 EUR / Erwuessen - 3,50 EUR / Kand",
      pt: "5,50 EUR / adulto - 3,50 EUR / criança",
    },
    accessibility: {
      en: "Lift available",
      de: "Aufzug vorhanden",
      fr: "Ascenseur disponible",
      lb: "Lift virhanden",
      pt: "Elevador disponível",
    },
    description: {
      en: "Modern aquatic centre with a kids lagoon, slides, wave pool and a heated outdoor area in summer.",
      de: "Modernes Schwimmzentrum mit Kinderlagune, Rutschen, Wellenbad und beheiztem Aussenbereich.",
      fr: "Centre aquatique moderne avec lagune enfants, toboggans et zone exterieure chauffee.",
      lb: "Modernt Schwämmzentrum mat Kannerlagun, Rutschen, Wellebad an engem gehëtzte Bausseberäich am Summer.",
      pt: "Centro aquático moderno com zona infantil, escorregas, piscina de ondas e uma área exterior aquecida no verão.",
    },
    lat: 49.5106,
    lng: 5.9008,
    bookable: true,
    rating: 4.6,
  },
];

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

export const AGE_OPTIONS = ["0-3", "4-6", "7-12", "All"] as const;
export const DATE_OPTIONS = ["Today", "This weekend", "Next 7 days", "Anytime"] as const;

// How far from the user the list may reach. "Anywhere" is the default, because
// the app has to work for somebody who has not shared a position and for
// somebody planning a day out in another canton.
//
// 10 / 25 / 50 in a country 82 km from end to end: 10 km is the neighbourhood,
// 25 km is most of a working day's radius from the capital, and 50 km reaches
// almost anywhere in Luxembourg from almost anywhere else.
export const DISTANCE_OPTIONS = ["10 km", "25 km", "50 km", "Anywhere"] as const;
