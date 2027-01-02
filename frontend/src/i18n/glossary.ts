// What a Lëtzebuergesch title is about, for who does not read it.
//
// "Kannerfuesbal" stood there without a word of French, and a family new to the
// country passed it by. Only words that mean one thing, and only what the word
// itself says: a "Minnie Maus Bal" is a ball, for whom is not in its name.
//
// No imports, so scripts/test-event-lists.mjs can run it under plain node.

type Meaning = { de: string; fr: string; en: string; pt: string };

const WORDS: readonly (readonly [RegExp, Meaning])[] = [
  [/kanner-?(?:fues|fas)\w*(?:bal|party)|kannerfuesent/i, { de: "Kinderfasching", fr: "bal de carnaval pour enfants", en: "children's carnival party", pt: "festa de Carnaval para crianças" }],
  [/\bfues(?:ent|bal|party)|\bfasbal/i, { de: "Fastnacht", fr: "fête de carnaval", en: "carnival party", pt: "festa de Carnaval" }],
  [/kavalkad/i, { de: "Karnevalsumzug", fr: "cortège de carnaval", en: "carnival parade", pt: "cortejo de Carnaval" }],
  [/bicherbus/i, { de: "Bücherbus, eine fahrende Bibliothek", fr: "bibliobus, une bibliothèque mobile", en: "library bus", pt: "biblioteca itinerante" }],
  [/bue?rgbrennen/i, { de: "Burgbrennen, großes Feuer am Winterende", fr: "grand feu de la fin de l'hiver", en: "bonfire at the end of winter", pt: "grande fogueira do fim do inverno" }],
  [/liichtmëss|liichtebengel/i, { de: "Lichtmess, Kinder ziehen singend von Haus zu Haus", fr: "Chandeleur, les enfants chantent de porte en porte", en: "Candlemas, children sing from door to door", pt: "Candelária, as crianças cantam de porta em porta" }],
  [/flou(?:maart|moart)/i, { de: "Flohmarkt", fr: "marché aux puces", en: "flea market", pt: "feira da ladra" }],
  [/trëppeltour/i, { de: "Spaziergang in der Gruppe", fr: "promenade en groupe", en: "group walk", pt: "passeio a pé em grupo" }],
  [/spill(?:owend|nomëtteg|enomëtteg)/i, { de: "Spieletreff", fr: "rencontre autour de jeux de société", en: "board games meet-up", pt: "encontro de jogos de tabuleiro" }],
  [/jugendturn[ée]ier/i, { de: "Jugendturnier", fr: "tournoi de jeunes", en: "youth tournament", pt: "torneio de jovens" }],
  [/neijoer\w*[- ]?con[cz]ert/i, { de: "Neujahrskonzert", fr: "concert du Nouvel An", en: "New Year's concert", pt: "concerto de Ano Novo" }],
  [/krabbelgrupp/i, { de: "Krabbelgruppe", fr: "groupe pour bébés", en: "baby group", pt: "grupo de bebés" }],
];

/** The title's word in the reader's language, or "". Not where the title says it already. */
export function titleMeans(title: string, lang: string): string {
  if (lang === "lb") return "";
  const name = title.normalize("NFC");
  const found = WORDS.find(([word]) => word.test(name))?.[1][lang as keyof Meaning] ?? "";
  return found && !name.toLowerCase().includes(found.split(",")[0].toLowerCase()) ? found : "";
}
