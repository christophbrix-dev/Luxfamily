// What else a town is called. Two parents from the north typed "Wolz" and
// "Klierf" and found nothing: the events say Wiltz and Clervaux.
//
// From backend/communes_lu.json, only the names that differ by more than an
// accent. scripts/test-event-lists.mjs compares the two.
//
// No imports, so that script can run it under plain node.

const OTHER_NAMES: Record<string, readonly string[]> = {
  "Beaufort": ["Beefort", "Befort"],
  "Beckerich": ["Biekerech"],
  "Berdorf": ["Bäerdref"],
  "Bertrange": ["Bartreng", "Bartringen"],
  "Bettembourg": ["Beetebuerg", "Bettemburg"],
  "Bettendorf": ["Bettenduerf"],
  "Betzdorf": ["Betzder"],
  "Bissen": ["Biissen"],
  "Boulaide": ["Bauschelt", "Bauschleiden"],
  "Bourscheid": ["Buerschent", "Burscheid"],
  "Bous-Waldbredimus": ["Bous-Waldbriedemes"],
  "Clervaux": ["Clerf", "Klierf"],
  "Colmar-Berg": ["Colmer-Bierg"],
  "Consdorf": ["Konsdref"],
  "Contern": ["Conter"],
  "Dalheim": ["Duelem"],
  "Diekirch": ["Dikrech"],
  "Differdange": ["Differdingen", "Déifferdeng"],
  "Dippach": ["Dippech"],
  "Dudelange": ["Diddeleng", "Düdelingen"],
  "Echternach": ["Iechternach"],
  "Erpeldange-sur-Sûre": ["Erpeldingen an der Sauer", "Ierpeldeng op der Sauer"],
  "Esch-sur-Alzette": ["Esch an der Alzette", "Esch-Uelzecht"],
  "Esch-sur-Sûre": ["Esch an der Sauer", "Esch-Sauer"],
  "Ettelbruck": ["Ettelbréck"],
  "Feulen": ["Feelen"],
  "Fischbach": ["Fëschbech"],
  "Flaxweiler": ["Fluessweiler"],
  "Frisange": ["Frisingen", "Fréiseng"],
  "Garnich": ["Garnech"],
  "Goesdorf": ["Géisdref"],
  "Grevenmacher": ["Gréiwemaacher"],
  "Groussbus-Wal": ["Grosbous-Wahl", "Grosbus-Wahl"],
  "Heffingen": ["Hiefenech"],
  "Hesperange": ["Hesper", "Hesperingen"],
  "Junglinster": ["Jonglënster"],
  "Kayl": ["Keel"],
  "Kehlen": ["Kielen"],
  "Koerich": ["Käerch"],
  "Kopstal": ["Koplescht"],
  "Lac de la Haute-Sûre": ["Stauseegemeinde", "Stauséigemeng"],
  "Larochette": ["An der Fiels", "Fels"],
  "Lenningen": ["Lenneng"],
  "Leudelange": ["Leideleng", "Leudelingen"],
  "Lintgen": ["Lëntgen"],
  "Lorentzweiler": ["Luerenzweiler"],
  "Luxembourg": ["Luxemburg", "Lëtzebuerg"],
  "Mersch": ["Miersch"],
  "Mertert": ["Mäertert"],
  "Mertzig": ["Mäerzeg"],
  "Mondercange": ["Monnerech", "Monnerich"],
  "Mondorf-les-Bains": ["Bad Mondorf", "Munneref"],
  "Niederanven": ["Nidderanven", "Niederanwen"],
  "Nommern": ["Noumer"],
  "Parc Hosingen": ["Parc Housen", "Park Hosingen"],
  "Putscheid": ["Pëtscht"],
  "Pétange": ["Petingen", "Péiteng"],
  "Rambrouch": ["Rambruch", "Rammerech"],
  "Reckange-sur-Mess": ["Recken op der Mess", "Reckingen/Mess"],
  "Redange-sur-Attert": ["Redingen-am-Attert", "Réiden op der Atert"],
  "Reisdorf": ["Reisduerf"],
  "Remich": ["Réimech"],
  "Roeser": ["Réiser"],
  "Rosport-Mompach": ["Rouspert-Mompech"],
  "Rumelange": ["Rëmeleng", "Rümelingen"],
  "Saeul": ["Sëll"],
  "Sanem": ["Sassenheim", "Suessem"],
  "Schifflange": ["Schifflingen", "Schëffleng"],
  "Schuttrange": ["Schëtter", "Schüttringen"],
  "Stadtbredimus": ["Briedemes"],
  "Steinfort": ["Stengefort"],
  "Steinsel": ["Steesel"],
  "Strassen": ["Stroossen"],
  "Troisvierges": ["Ulflingen", "Ëlwen"],
  "Useldange": ["Useldeng", "Useldingen"],
  "Vallée de l'Ernz": ["Ernztalgemeinde", "Ärenzdallgemeng"],
  "Vianden": ["Veianen"],
  "Vichten": ["Viichten"],
  "Waldbillig": ["Waldbëlleg"],
  "Walferdange": ["Walfer", "Walferdingen"],
  "Weiler-la-Tour": ["Weiler zum Tuer", "Weiler zum Turm"],
  "Weiswampach": ["Wäiswampech"],
  "Wiltz": ["Wolz"],
  "Wincrange": ["Wintger", "Wëntger"],
  "Winseler": ["Wanseler"],
  "Wormeldange": ["Wormeldingen", "Wuermeldeng"],
  // The canton, which is called shorter than its commune.
  "Redange": ["Réiden", "Redingen"],
};

/** "Wiltz" is "Wolz" as well; for a town we have no other name for, nothing. */
export function otherNames(town: string | null | undefined): readonly string[] {
  return OTHER_NAMES[(town ?? "").normalize("NFC")] ?? [];
}

export const folded = (name: string): string => name.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

// Typed like a commune and the name of a part of one, or of its canton.
const PARTS: Record<string, string> = {
  Esch: "Esch-sur-Alzette", Redange: "Redange-sur-Attert", "Réiden": "Redange-sur-Attert", Redingen: "Redange-sur-Attert", Capellen: "Mamer",
  Bascharage: "Käerjeng", "Nidderkäerjeng": "Käerjeng", Mondorf: "Mondorf-les-Bains", Munneref: "Mondorf-les-Bains", Hosingen: "Parc Hosingen",
  Housen: "Parc Hosingen", Noertrange: "Winseler", Nörtringen: "Winseler", "Näertrech": "Winseler", Berle: "Winseler", "Bärel": "Winseler", Doncols: "Winseler",
  Munshausen: "Clervaux", Marnach: "Clervaux", Heinerscheid: "Clervaux", Eschweiler: "Wiltz", Weidingen: "Wiltz", Lultzhausen: "Esch-sur-Sûre",
};

/** Just across the border: there the app knows nothing, and says so. */
export const isAbroad = (question: string): boolean =>
  /^(bastogne|bastnach|baaschtnech|houffalize|saint-?vith|st\.? ?vith|arlon|arel|trier|treves|tréier|bitburg|prum|thionville|diddenuewen|metz|longwy|saarbrucken|saarburg)$/.test(folded(question));

/** The commune somebody typed, under any of its names and whole; null for everything else. */
export function communeAsked(question: string, communes: readonly string[]): string | null {
  const asked = folded(question);
  if (asked.length < 3) return null;
  const part = Object.keys(PARTS).find((name) => folded(name) === asked);
  if (part) return PARTS[part];
  return communes.find((town) => [town, ...otherNames(town)].some((name) => folded(name) === asked)) ?? null;
}

/**
 * The names the map has for what somebody typed: "Wanseler" and "Wans" are
 * Winseler, "Housen" is Hosingen. From three letters on, by how it begins.
 */
export function townsBehind(question: string, lbNames: Readonly<Record<string, string>>): string[] {
  const asked = folded(question);
  if (asked.length < 3) return [];
  const names = [...Object.entries(OTHER_NAMES), ...Object.entries(lbNames).map(([town, name]) => [town, [name]] as const)];
  const hits = names.filter(([town, others]) => !folded(town).includes(asked) && others.some((name) => folded(name).startsWith(asked))).map(([town]) => town);
  return [...new Set(hits)].slice(0, 8);
}
