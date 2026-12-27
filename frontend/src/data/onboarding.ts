/**
 * Onboarding data: personas, interests, needs — with i18n labels for every language.
 *
 * The user profile shape stored in AppContext:
 *
 *   {
 *     persona: 'family' | 'young_adult' | 'couple' | 'senior' | 'tourist' | 'skipped',
 *     childAgeGroups: string[]        // subset of CHILD_AGE_GROUPS ids
 *     interests: string[]             // subset of INTEREST_TAGS ids
 *     needs: string[]                 // subset of NEED_TAGS ids
 *     completedAt: number | null      // epoch ms, null if user skipped
 *   }
 *
 * The AppContext exposes `hasOnboarded` = has visited the flow at least once
 * (whether the user finished or skipped).
 */

import type { Lang } from "@/src/data/places";

// ---------------------------------------------------------------------------
// Personas
// ---------------------------------------------------------------------------

export type PersonaId =
  | "family"
  | "young_adult"
  | "couple"
  | "senior"
  | "tourist"
  | "skipped";

type LocalizedString = Record<Lang, string>;

export type Persona = {
  id: PersonaId;
  icon: string;                   // Ionicons name
  labels: LocalizedString;
  descriptions: LocalizedString;
  askChildAges?: boolean;         // only true for 'family'
  defaultInterests: string[];     // pre-checked interests for this persona
};

export const PERSONAS: Persona[] = [
  {
    id: "family",
    icon: "people-outline",
    askChildAges: true,
    labels: {
      en: "Family with kids",
      de: "Familie mit Kindern",
      fr: "Famille avec enfants",
      lb: "Famill mat Kanner",
      pt: "Família com crianças",
    },
    descriptions: {
      en: "Playgrounds, animal parks, workshops, family-friendly food.",
      de: "Spielplätze, Tierparks, Workshops, kinderfreundliches Essen.",
      fr: "Aires de jeux, parcs animaliers, ateliers, restos famille.",
      lb: "Spielplätze, Tierparks, Workshops, kinderfreundliches Essen.",
      pt: "Parques infantis, parques de animais, ateliês, restaurantes para famílias.",
    },
    defaultInterests: ["playgrounds", "nature", "animals", "workshops", "culture_kids"],
  },
  {
    id: "young_adult",
    icon: "sparkles-outline",
    labels: {
      en: "Young adult",
      de: "Junger Erwachsener",
      fr: "Jeune adulte",
      lb: "Jonken Erwuessenen",
      pt: "Jovem adulto",
    },
    descriptions: {
      en: "Nightlife, concerts, fine dining, wine, festivals & sports.",
      de: "Nightlife, Konzerte, Feinschmecker, Wein, Festivals & Sport.",
      fr: "Nightlife, concerts, gastronomie, vins, festivals et sport.",
      lb: "Nightlife, Konzerte, Feinschmecker, Wein, Festivals & Sport.",
      pt: "Vida noturna, concertos, gastronomia, vinhos, festivais e desporto.",
    },
    defaultInterests: ["nightlife", "concerts", "fine_dining", "festivals", "sports"],
  },
  {
    id: "couple",
    icon: "heart-outline",
    labels: {
      en: "Couple / Date nights",
      de: "Paar / Date-Nights",
      fr: "En couple / Soirées",
      lb: "Koppel / Owend zu zwee",
      pt: "Casal / Saídas a dois",
    },
    descriptions: {
      en: "Romantic restaurants, wine tastings, culture, weekend trips.",
      de: "Romantische Restaurants, Weinproben, Kultur, Wochenendtrips.",
      fr: "Restaurants romantiques, œnologie, culture, week-ends.",
      lb: "Romantische Restaurants, Weinproben, Kultur, Wochenendtrips.",
      pt: "Restaurantes românticos, provas de vinhos, cultura, escapadinhas.",
    },
    defaultInterests: ["fine_dining", "wine", "culture", "wellness", "nature"],
  },
  {
    id: "senior",
    icon: "leaf-outline",
    labels: {
      en: "Senior / Quiet-seeker",
      de: "Senior / Ruhesucher",
      fr: "Senior / Amateur de calme",
      lb: "Senior / Gär roueg",
      pt: "Sénior / Quem procura sossego",
    },
    descriptions: {
      en: "Museums, gardens, gentle walks, cafés, accessible venues.",
      de: "Museen, Gärten, ruhige Spaziergänge, Cafés, barrierefrei.",
      fr: "Musées, jardins, promenades, cafés, lieux accessibles.",
      lb: "Museen, Gärten, ruhige Spaziergänge, Cafés, barrierefrei.",
      pt: "Museus, jardins, passeios tranquilos, cafés, locais acessíveis.",
    },
    defaultInterests: ["culture", "nature", "wellness", "food"],
  },
  {
    id: "tourist",
    icon: "airplane-outline",
    labels: {
      en: "Tourist / Short visit",
      de: "Tourist / Kurzbesuch",
      fr: "Touriste / Court séjour",
      lb: "Tourist / Kuerze Besuch",
      pt: "Turista / Visita curta",
    },
    descriptions: {
      en: "Landmarks, top attractions, must-see events, guided tours.",
      de: "Wahrzeichen, Top-Attraktionen, Must-see-Events, Führungen.",
      fr: "Monuments, incontournables, événements, visites guidées.",
      lb: "Wahrzeichen, Top-Attraktionen, Must-see-Events, Führungen.",
      pt: "Monumentos, principais atrações, eventos imperdíveis, visitas guiadas.",
    },
    defaultInterests: ["culture", "landmarks", "festivals", "food", "nature"],
  },
];

// ---------------------------------------------------------------------------
// Interests (used by everyone, filtered by persona)
// ---------------------------------------------------------------------------

export type InterestTag = {
  id: string;
  icon: string;
  labels: LocalizedString;
  personas: PersonaId[];          // which personas typically care about this
};

export const INTEREST_TAGS: InterestTag[] = [
  { id: "playgrounds",  icon: "happy-outline",           personas: ["family"],
    labels: { en: "Playgrounds", de: "Spielplätze", fr: "Aires de jeux",
      lb: "Spielplätze",
      pt: "Parques infantis",
    } },
  { id: "animals",      icon: "paw-outline",             personas: ["family", "tourist"],
    labels: { en: "Animals & farms", de: "Tiere & Bauernhöfe", fr: "Animaux & fermes",
      lb: "Tiere & Bauernhöfe",
      pt: "Animais e quintas",
    } },
  { id: "nature",       icon: "leaf-outline",            personas: ["family", "young_adult", "couple", "senior", "tourist"],
    labels: { en: "Nature & hikes", de: "Natur & Wandern", fr: "Nature & randos",
      lb: "Natur & Wandern",
      pt: "Natureza e caminhadas",
    } },
  { id: "workshops",    icon: "construct-outline",       personas: ["family"],
    labels: { en: "Workshops", de: "Workshops", fr: "Ateliers",
      lb: "Workshops",
      pt: "Ateliês",
    } },
  { id: "culture_kids", icon: "color-palette-outline",   personas: ["family"],
    labels: { en: "Kids' culture", de: "Kinder-Kultur", fr: "Culture enfants",
      lb: "Kinder-Kultur",
      pt: "Cultura para crianças",
    } },
  { id: "culture",      icon: "library-outline",         personas: ["young_adult", "couple", "senior", "tourist"],
    labels: { en: "Museums & arts", de: "Museen & Kunst", fr: "Musées & arts",
      lb: "Museen & Kunst",
      pt: "Museus e arte",
    } },
  { id: "landmarks",    icon: "business-outline",        personas: ["tourist", "senior"],
    labels: { en: "Landmarks", de: "Wahrzeichen", fr: "Monuments",
      lb: "Wahrzeichen",
      pt: "Monumentos",
    } },
  { id: "festivals",    icon: "musical-notes-outline",   personas: ["young_adult", "couple", "tourist"],
    labels: { en: "Festivals", de: "Festivals", fr: "Festivals",
      lb: "Festivals",
      pt: "Festivais",
    } },
  { id: "concerts",     icon: "mic-outline",             personas: ["young_adult", "couple"],
    labels: { en: "Concerts & live music", de: "Konzerte & Live-Musik", fr: "Concerts & live",
      lb: "Konzerte & Live-Musik",
      pt: "Concertos e música ao vivo",
    } },
  { id: "nightlife",    icon: "moon-outline",            personas: ["young_adult"],
    labels: { en: "Nightlife & bars", de: "Nightlife & Bars", fr: "Nightlife & bars",
      lb: "Nightlife & Bars",
      pt: "Vida noturna e bares",
    } },
  { id: "fine_dining",  icon: "restaurant-outline",      personas: ["young_adult", "couple"],
    labels: { en: "Fine dining", de: "Feinschmecker", fr: "Gastronomie",
      lb: "Feinschmecker",
      pt: "Gastronomia",
    } },
  { id: "food",         icon: "fast-food-outline",       personas: ["family", "young_adult", "couple", "senior", "tourist"],
    labels: { en: "Food & markets", de: "Essen & Märkte", fr: "Cuisine & marchés",
      lb: "Essen & Märkte",
      pt: "Comida e mercados",
    } },
  { id: "wine",         icon: "wine-outline",            personas: ["young_adult", "couple", "senior"],
    labels: { en: "Wine & vineyards", de: "Wein & Winzer", fr: "Vin & vignobles",
      lb: "Wein & Winzer",
      pt: "Vinho e vinhas",
    } },
  { id: "sports",       icon: "bicycle-outline",         personas: ["young_adult", "family"],
    labels: { en: "Sport & outdoors", de: "Sport & Outdoor", fr: "Sport & plein air",
      lb: "Sport & Outdoor",
      pt: "Desporto e ar livre",
    } },
  { id: "wellness",     icon: "flower-outline",          personas: ["couple", "senior"],
    labels: { en: "Wellness & spa", de: "Wellness & Spa", fr: "Bien-être & spa",
      lb: "Wellness & Spa",
      pt: "Bem-estar e spa",
    } },
  { id: "shopping",     icon: "bag-handle-outline",      personas: ["young_adult", "couple", "tourist"],
    labels: { en: "Shopping", de: "Shopping", fr: "Shopping",
      lb: "Shopping",
      pt: "Compras",
    } },
];

// ---------------------------------------------------------------------------
// Deal-breaker / needs
// ---------------------------------------------------------------------------

export type NeedTag = {
  id: string;
  icon: string;
  labels: LocalizedString;
};

export const NEED_TAGS: NeedTag[] = [
  { id: "wheelchair",     icon: "accessibility-outline",
    labels: { en: "Wheelchair accessible", de: "Rollstuhlgerecht", fr: "Accessible PMR",
      lb: "Rollstuhlgerecht",
      pt: "Acessível a cadeiras de rodas",
    } },
  { id: "sensory",        icon: "ear-outline",
    labels: { en: "Sensory friendly", de: "Reizarm / sensor-freundlich", fr: "Sensoriellement adapté",
      lb: "Reizarm / sensor-freundlich",
      pt: "Poucos estímulos",
    } },
  { id: "free_parking",   icon: "car-outline",
    labels: { en: "Free parking", de: "Kostenlos parken", fr: "Parking gratuit",
      lb: "Kostenlos parken",
      pt: "Estacionamento gratuito",
    } },
  { id: "free_entry",     icon: "pricetag-outline",
    labels: { en: "Free entry", de: "Kostenloser Eintritt", fr: "Entrée gratuite",
      lb: "Kostenloser Eintritt",
      pt: "Entrada gratuita",
    } },
  { id: "stroller",       icon: "walk-outline",
    labels: { en: "Stroller-friendly", de: "Kinderwagen-tauglich", fr: "Adapté poussette",
      lb: "Kinderwagen-tauglich",
      pt: "Adequado a carrinhos de bebé",
    } },
  { id: "dogs_allowed",   icon: "paw-outline",
    labels: { en: "Dogs welcome", de: "Hunde willkommen", fr: "Chiens bienvenus",
      lb: "Hunde willkommen",
      pt: "Cães bem-vindos",
    } },
  { id: "veggie_options", icon: "leaf-outline",
    labels: { en: "Vegetarian/vegan food", de: "Vegetarisch/vegan", fr: "Options végé/vegan",
      lb: "Vegetarisch/vegan",
      pt: "Comida vegetariana/vegana",
    } },
];

// ---------------------------------------------------------------------------
// Child age groups
// ---------------------------------------------------------------------------

export type ChildAgeGroup = {
  id: string;
  labels: LocalizedString;
  min: number;
  max: number;
};

export const CHILD_AGE_GROUPS: ChildAgeGroup[] = [
  { id: "0-3",  min: 0, max: 3,  labels: { en: "0-3 (baby & toddler)",   de: "0-3 (Baby & Kleinkind)",     fr: "0-3 (bébé)",
      lb: "0-3 (Baby & Kleinkind)",
      pt: "0-3 (bebés e primeiros anos)",
    } },
  { id: "4-8",  min: 4, max: 8,  labels: { en: "4-8 (preschool/school)", de: "4-8 (Kita/Grundschule)",     fr: "4-8 (école)",
      lb: "4-8 (Kita/Grundschule)",
      pt: "4-8 (pré-escolar/escola)",
    } },
  { id: "9-14", min: 9, max: 14, labels: { en: "9-14 (tweens)",          de: "9-14 (Teens)",               fr: "9-14 (préados)",
      lb: "9-14 (Teens)",
      pt: "9-14 (pré-adolescentes)",
    } },
  { id: "15+",  min: 15, max: 18,labels: { en: "15+ (teenagers)",        de: "15+ (Jugendliche)",          fr: "15+ (ados)",
      lb: "15+ (Jugendliche)",
      pt: "15+ (adolescentes)",
    } },
];

// ---------------------------------------------------------------------------
// Preferred cantons (Luxembourg's 12 cantons + "everywhere")
// ---------------------------------------------------------------------------
export type CantonOption = {
  id: string;         // matches the `canton` field on ApiEvent
  labels: LocalizedString;
};

export const CANTON_OPTIONS: CantonOption[] = [
  { id: "Luxembourg",         labels: { en: "Luxembourg (city)", de: "Luxembourg (Stadt)", fr: "Luxembourg (ville)",
      lb: "Luxembourg (Stadt)",
      pt: "Luxemburgo (cidade)",
    } },
  { id: "Esch-sur-Alzette",   labels: { en: "Esch-sur-Alzette",  de: "Esch-sur-Alzette",   fr: "Esch-sur-Alzette",
      lb: "Esch-sur-Alzette",
      pt: "Esch-sur-Alzette",
    } },
  { id: "Diekirch",           labels: { en: "Diekirch",          de: "Diekirch",           fr: "Diekirch",
      lb: "Diekirch",
      pt: "Diekirch",
    } },
  { id: "Clervaux",           labels: { en: "Clervaux",          de: "Clervaux",           fr: "Clervaux",
      lb: "Clervaux",
      pt: "Clervaux",
    } },
  { id: "Vianden",            labels: { en: "Vianden",           de: "Vianden",            fr: "Vianden",
      lb: "Vianden",
      pt: "Vianden",
    } },
  { id: "Wiltz",              labels: { en: "Wiltz",             de: "Wiltz",              fr: "Wiltz",
      lb: "Wiltz",
      pt: "Wiltz",
    } },
  { id: "Redange",            labels: { en: "Redange",           de: "Redange",            fr: "Redange",
      lb: "Redange",
      pt: "Redange",
    } },
  { id: "Capellen",           labels: { en: "Capellen",          de: "Capellen",           fr: "Capellen",
      lb: "Capellen",
      pt: "Capellen",
    } },
  { id: "Mersch",             labels: { en: "Mersch",            de: "Mersch",             fr: "Mersch",
      lb: "Mersch",
      pt: "Mersch",
    } },
  { id: "Grevenmacher",       labels: { en: "Grevenmacher",      de: "Grevenmacher",       fr: "Grevenmacher",
      lb: "Grevenmacher",
      pt: "Grevenmacher",
    } },
  { id: "Echternach",         labels: { en: "Echternach",        de: "Echternach",         fr: "Echternach",
      lb: "Echternach",
      pt: "Echternach",
    } },
  { id: "Remich",             labels: { en: "Remich",            de: "Remich",             fr: "Remich",
      lb: "Remich",
      pt: "Remich",
    } },
];

// ---------------------------------------------------------------------------
// Budget bands (per adult ticket)
// ---------------------------------------------------------------------------
export type BudgetOption = {
  id: string;
  max: number | null;           // null = no limit
  labels: LocalizedString;
  icon: string;
};

export const BUDGET_OPTIONS: BudgetOption[] = [
  { id: "free",    max: 0,    icon: "gift-outline",       labels: { en: "Free only",      de: "Nur kostenlos",  fr: "Uniquement gratuit",
      lb: "Nur kostenlos",
      pt: "Só gratuito",
    } },
  { id: "cheap",   max: 15,   icon: "wallet-outline",     labels: { en: "Up to €15",      de: "Bis 15 €",       fr: "Jusqu'à 15 €",
      lb: "Bis 15 €",
      pt: "Até 15 €",
    } },
  { id: "medium",  max: 30,   icon: "card-outline",       labels: { en: "Up to €30",      de: "Bis 30 €",       fr: "Jusqu'à 30 €",
      lb: "Bis 30 €",
      pt: "Até 30 €",
    } },
  { id: "any",     max: null, icon: "infinite-outline",   labels: { en: "Any budget",     de: "Egal",           fr: "Peu importe",
      lb: "Egal",
      pt: "Qualquer preço",
    } },
];

// ---------------------------------------------------------------------------
// Wizard step copy
// ---------------------------------------------------------------------------

export const ONBOARDING_COPY = {
  welcomeTitle: {
    en: "Welcome to Wat Elo?",
    de: "Willkommen bei Wat Elo?",
    fr: "Bienvenue chez Wat Elo?",
    lb: "Wëllkomm bei Wat Elo?",
    pt: "Bem-vindo ao Wat Elo?",
  },
  welcomeSubtitle: {
    en: "Answer 3 quick questions so we can suggest the right places and events for you.",
    de: "Beantworte 3 kurze Fragen, damit wir dir die passenden Orte & Events zeigen.",
    fr: "Réponds à 3 questions rapides pour voir les activités adaptées.",
    lb: "Beäntwert 3 kuerz Froen, fir dass mir dir déi richteg Plazen a Eventer weisen.",
    pt: "Responda a 3 perguntas rápidas para lhe sugerirmos os locais e eventos certos.",
  },
  personaTitle:  { en: "Who are you?",       de: "Wer bist du?",      fr: "Qui es-tu ?",       lb: "Wien bass du?", pt: "Qual é o seu perfil?", },
  personaSub:    { en: "Pick the one that fits best.",
                    de: "Wähle, was am besten passt.",
                    fr: "Choisis le profil qui te correspond.",
                    lb: "Wielt dat, wat am beschten passt.",
                    pt: "Escolha a opção que melhor se aplica.", },
  ageTitle:      { en: "How old are the kids?", de: "Wie alt sind die Kinder?", fr: "L'âge des enfants ?", lb: "Wéi al sinn d'Kanner?", pt: "Que idade têm as crianças?", },
  ageSub:        { en: "Pick all that apply.",  de: "Mehrfachauswahl möglich.",  fr: "Sélection multiple possible.", lb: "Méifachauswiel méiglech.", pt: "Pode escolher várias opções.", },
  interestsTitle:{ en: "What interests you?",   de: "Was interessiert dich?",    fr: "Qu'est-ce qui t'intéresse ?", lb: "Wat interesséiert dech?", pt: "O que lhe interessa?", },
  interestsSub:  { en: "Pick 3 or more.",       de: "Wähle 3 oder mehr.",         fr: "Choisis-en au moins 3.",       lb: "Wielt 3 oder méi.", pt: "Escolha 3 ou mais.", },
  needsTitle:    { en: "Anything must-have?",   de: "Was ist dir wichtig?",       fr: "Des besoins spécifiques ?",    lb: "Wat ass dir wichteg?", pt: "O que é importante para si?", },
  needsSub:      { en: "Optional — helps us filter out mismatches.",
                    de: "Optional — hilft, unpassende Vorschläge auszublenden.",
                    fr: "Optionnel — pour filtrer les résultats.",
                    lb: "Optional — hëlleft eis, onpassend Virschléi eraus ze filteren.",
                    pt: "Opcional: ajuda-nos a retirar sugestões que não se adequam.", },
  cantonsTitle:  { en: "Where do you spend most time?",
                    de: "Wo bist du meistens unterwegs?",
                    fr: "Où passes-tu le plus de temps ?",
                    lb: "Wou bass du meeschtens ënnerwee?",
                    pt: "Onde passa mais tempo?", },
  cantonsSub:    { en: "Skip to see events all over Luxembourg.",
                    de: "Überspringen, um Events aus ganz Luxemburg zu sehen.",
                    fr: "Passer pour voir tous les événements.",
                    lb: "Iwwersprangen, fir Eventer aus ganz Lëtzebuerg ze gesinn.",
                    pt: "Salte este passo para ver eventos em todo o Luxemburgo.", },
  budgetTitle:   { en: "What's your comfort zone?",
                    de: "Was ist dein Budget?",
                    fr: "Quel budget préfères-tu ?",
                    lb: "Wat ass däi Budget?",
                    pt: "Qual é o seu orçamento?", },
  budgetSub:     { en: "Per adult ticket. We'll rank cheaper options higher.",
                    de: "Pro Erwachsenen-Ticket. Günstigere Optionen werden bevorzugt.",
                    fr: "Par billet adulte. Les moins chers seront priorisés.",
                    lb: "Pro Erwuessenen-Ticket. Méi bëlleg Optiounen ginn bevirzugt.",
                    pt: "Por bilhete de adulto. As opções mais baratas têm prioridade.", },
  doneTitle:     { en: "You're all set!",       de: "Fertig!",                    fr: "C'est parti !",              lb: "Fäerdeg!", pt: "Tudo pronto!", },
  doneSub:       { en: "You can change any of this later in your Profile.",
                    de: "Du kannst das jederzeit in deinem Profil ändern.",
                    fr: "Modifiable à tout moment dans ton profil.",
                    lb: "Dat kanns du zu all Moment am Profil änneren.",
                    pt: "Pode alterar tudo isto mais tarde no seu perfil.", },
  skip:          { en: "Skip for now",          de: "Später einrichten",           fr: "Ignorer pour l'instant",     lb: "Méi spéit maachen", pt: "Saltar por agora", },

  // Counters appended to a subtitle: "Wielt 3 oder méi. · 5 ausgewielt".
  // These were written straight into the JSX in English, so a user who had
  // just chosen Lëtzebuergesch met "5 selected" on the next screen.
  selected:      { en: "selected",              de: "ausgewählt",                  fr: "sélectionnés",               lb: "ausgewielt", pt: "selecionados", },
  // The summary line on the final screen. Singular and plural are separate
  // entries rather than an English-shaped "interest" + "s": the plural is not
  // a suffix in German or Luxembourgish.
  interestOne:   { en: "interest",              de: "Interesse",                   fr: "centre d'intérêt",           lb: "Interessi", pt: "interesse", },
  interestMany:  { en: "interests",             de: "Interessen",                  fr: "centres d'intérêt",          lb: "Interessen", pt: "interesses", },
  skipWarnTitle: { en: "Show me everything?",   de: "Alles anzeigen?",             fr: "Tout afficher ?",            lb: "Alles weisen?", pt: "Mostrar tudo?", },
  skipWarnBody:  {
    en: "Without a profile we cannot personalise your feed. Suggested content may not match your interests.",
    de: "Ohne Profil können wir deinen Feed nicht personalisieren. Die vorgeschlagenen Inhalte entsprechen möglicherweise nicht deinen Interessen.",
    fr: "Sans profil, nous ne pouvons pas personnaliser ton flux. Les suggestions pourraient ne pas te correspondre.",
    lb: "Ouni Profil kënne mir däin Feed net personaliséieren. D'Virschléi passen dann eventuell net zu dengen Interessen.",
    pt: "Sem perfil, não podemos personalizar as sugestões. Podem não corresponder aos seus interesses.",
  },
  skipConfirm:   { en: "Skip anyway",           de: "Trotzdem überspringen",       fr: "Ignorer quand même",         lb: "Trotzdeem iwwersprangen", pt: "Saltar mesmo assim", },
  cancel:        { en: "Cancel",                de: "Zurück",                      fr: "Annuler",                    lb: "Zréck", pt: "Cancelar", },
  next:          { en: "Continue",              de: "Weiter",                       fr: "Continuer",                  lb: "Weider", pt: "Continuar", },
  back:          { en: "Back",                  de: "Zurück",                       fr: "Précédent",
      lb: "Zurück",
      pt: "Voltar",
    },
  finish:        { en: "Show me events",        de: "Los geht's",                   fr: "C'est parti",
      lb: "Los geht's",
      pt: "Ver eventos",
    },
} as const satisfies Record<string, LocalizedString>;

/**
 * The interests after switching from one persona to another. Those ticked in
 * advance go with the persona; those somebody chose themselves stay.
 */
export function interestsFor(next: PersonaId, before: PersonaId | null, now: string[]): string[] {
  const preset = (id: PersonaId | null) => PERSONAS.find((p) => p.id === id)?.defaultInterests ?? [];
  const untouched = [...now].sort().join() === [...preset(before)].sort().join();
  return untouched || now.length === 0 ? preset(next) : now;
}
