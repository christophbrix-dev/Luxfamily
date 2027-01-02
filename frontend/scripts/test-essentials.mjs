// What is read out of an organiser's text, and above all what is not.
//
//   node --experimental-strip-types scripts/test-essentials.mjs
//
// The sentences are from the calendar of December 2026.

import { essentials } from "../src/utils/essentials.ts";

let failures = 0;
function check(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) {
    failures += 1;
    console.log(`  FAIL  ${name}\n        expected ${e}, got ${a}`);
  }
}
const read = (text, title = "") => essentials(title, text);

// --- signing up ----------------------------------------------------------------
for (const [text, want] of [
  ["Vorherige Anmeldung erforderlich: Telefonisch", "required"],
  ["Einschreibung erforderlich Weitere Informationen", "required"],
  ["Umeldung obligatoresch bis den 3. Januar", "required"],
  ["Entrée gratuite sur réservation Attention : places limitées", "required"],
  ["Fräien Entrée op Reservatioun: mail@example.com", "required"],
  ["Inscription obligatoire", "required"],
  ["Umeldung / Anmeldung / Inscription Club Haus", "offered"],
  ["Reservatiounen sinn méiglech per E-Mail", "offered"],
  ["Reservierungen: (+352) 83 41 08-1", "offered"],
  ["Ouni Umeldung, mee wa Froe sinn", "none"],
  ["Ohne Anmeldung, einfach kommen", "none"],
  ["s’inscrit dans une volonté d’interroger la société", null],
  ["et inscrit dans la mémoire des hommes", null],
  ["Réservez la date et rendez-vous dans la fosse !", null],
  ["Konzert der Fanfare.", null], ["", null],
  // "Not needed" must never read as needed, nor the other way round.
  ["Anmeldung nicht erforderlich", "none"], ["Eine Anmeldung ist nicht erforderlich.", "none"], ["Es ist keine vorherige Anmeldung nötig", "none"],
  ["Inscription non requise", "none"], ["Aucune inscription nécessaire", "none"], ["Inscription pas nécessaire", "none"], ["Réservation non obligatoire", "none"],
  ["Umeldung ass net néideg", "none"], ["Keng Umeldung néideg", "none"], ["Umeldung net obligatoresch", "none"],
  ["Registration is not required", "none"], ["No prior registration required", "none"],
  ["Ohne Anmeldung kein Eintritt", "offered"], ["Teilnahme ohne Anmeldung nicht möglich", "offered"], ["Sans réservation, pas d'entrée", "offered"],
  ["Atelier A sans inscription. Atelier B: inscription obligatoire", "offered"],
  ["Anmeldung: Tel. 998236. Vorkenntnisse nicht erforderlich", "offered"], ["Keine Vorkenntnisse erforderlich.", null],
  ["Les inscriptions au workshop (frais : 35€, repas compris) doivent être effectuées", "required"],
  ["Reservatioun vu senger Plaz ass noutwendeg", "required"], ["Teilnahme nur nach vorheriger Anmeldung", "required"],
  ["Um Anmeldung wird gebeten", "required"], ["Anmeldepflichtig", "required"], ["Inscrição obrigatória", "required"],
  ["Anmeldung bis 3. Januar", "offered"], ["Bitte vorher anmelden", "offered"], ["Merci de vous inscrire", "offered"], ["Please register", "offered"],
]) check(text || "no text", read(text).registration, want);
check("umlauts in two characters", read("Umeldung néideg".normalize("NFD")).registration, "required");
check("the page to sign up on", read("LU DE FR Anmeldung: https://example.com/abc Der genaue Treffpunkt").link, "https://example.com/abc");
check("without the full stop behind it", read("Anmeldung: https://a.example/x. Danach").link, "https://a.example/x");
check("no address in disguise", read("Anmeldung: https://a.lu@evil.example/x").link, null);
check("any other link is not", read("Anmeldung erforderlich. Infos: https://example.com/abc").link, null);

// --- the number -----------------------------------------------------------------
const dial = (text) => { const p = read(text).phone; return p && [p.shown, p.dial, p.sms]; };
check("with the country code", dial("Telefonisch unter (+352) 92 17 45 (Mo.–Fr. 08:00–17:00 Uhr"), ["92 17 45", "+352921745", false]);
check("and three groups after it", dial("Tel. : +352 59 30 75 555 Méi Info"), ["59 30 75 555", "+352593075555", false]);
check("without one", dial("Club Haus op der Heed Tel: 998236 Mail: Tarif"), ["998236", "+352998236", false]);
check("glued to an address", dial("E-Mail: office@example.luTel.: 23 66 84 08"), ["23 66 84 08", "+35223668408", false]);
check("an extension", dial("Reservierungen: (+352) 83 41 08-1 / caisse"), ["83 41 08-1", "+3528341081", false]);
check("a mobile number by itself", dial("mellen um 621 000 111"), ["621 000 111", "+352621000111", false]);
check("a message, not a call", dial("Reservatioun via SMS op den 621 000 111."), ["621 000 111", "+352621000111", true]);
check("a time behind it is no part of it", dial("Tel: 99 82 36 18:00 Uhr"), ["99 82 36", "+352998236", false]);
check("nor a date", dial("Tel. 998236 12.03.2027"), ["998236", "+352998236", false]);
check("the one for signing up", dial("Tourist Info Tél. 99 99 99. Anmeldung: Tel. 88 88 88"), ["88 88 88", "+352888888", false]);
check("00352 is ours, 0049 and +49 are not", [dial("Tel. 00352 621 000 111"), dial("(00352) 99 82 36"), dial("Tél. 0049 6501 12345"), dial("Tel. 0033 387 12 34 56")],
  [["621 000 111", "+352621000111", false], ["99 82 36", "+352998236", false], null, null]);
check("with a dash, no fax, no head count, by call as well", [dial("Téléphone: 203 58 – 100"), dial("Fax: +352 12 34 56"), dial("Tel. 22 33 44 12 Personen"), dial("Inscription par sms ou tél. 621 000 111")],
  [["203 58 – 100", "+35220358100", false], null, ["22 33 44", "+352223344", false], ["621 000 111", "+352621000111", false]]);
check("a time, a year and a price are none", [dial("per Telefon (tëscht 18:00-20:00 Auer)"), dial("Neujahr 2027, 15 €"), dial("+33 6 12 34 56 78")], [null, null, null]);

// --- what children pay ------------------------------------------------------------
const young = (text) => read(text).young;
check("free under three", young("Journée complète 24€, Enfants de moins de 3 ans (gratuit) 0€"), [{ who: "under", age: 3, price: 0 }]);
check("under 26", young("Plein Tarif 12€, Cube Card 10€, <26 ans 6€"), [{ who: "under", age: 26, price: 6 }]);
check("up to 16", young("Erwuessener: 15€ | Kanner (bis 16 inclus): 7€ | Scouten"), [{ who: "upTo", age: 16, price: 7 }]);
check("a span", young("Kinder (6-12 Jahre): 6 €* Familienkarte"), [{ who: "range", from: 6, to: 12, price: 6 }]);
check("the price first", young("Entrée: 10 € 5 € fir Kanner vu 6 bis 12 Joer."), [{ who: "range", from: 6, to: 12, price: 5 }]);
check("children and students", young("Erwachsene: 20 € Kinder und Studenten: 10 €"), [{ who: "children", price: 10 }]);
check("cents", young("Kinder: 2,50 €"), [{ who: "children", price: 2.5 }]);
check("what all pay together, or save, is not their price", ["2 Erwachsene + Kinder: 30 €", "Erwachsene mit Kinder: 25 €", "50 € für Kinder und Eltern", "unter 18 Jahren 5€ Ermäßigung"].map(young), [[], [], [], []]);
check("children and adults alike", young("Kinder und Erwachsene: 10 €"), [{ who: "children", price: 10 }]);
check("a limit is kept or nothing is said", [young("Free for children under 12"), young("gratis für Kinder ab 4 Jahren"), young("Kinder: gratis bis 12 Jahre")], [[{ who: "under", age: 12, price: 0 }], [], []]);
check("no price for them", [young("Ab 16 Jahren, 170 €"), young("für Kinder ab 6 Jahren"), young("Prix littéraire des jeunes"), young("Eintritt 10 €")], [[], [], [], []]);

// --- the language -------------------------------------------------------------------
const spoken = (text, title) => read(text, title).spoken;
check("a row with slashes", spoken("différentes langues au cours de la randonnée (LU/FR/DE/EN)"), ["lb", "fr", "de", "en"]);
check("a row without", spoken("Herborn 75 € LU DE FR Anmeldung"), ["lb", "de", "fr"]);
check("in the title", [spoken("", "Visit for children (FR)"), spoken("", "Führung in deutscher Sprache"), spoken("", "Visite guidée en français")], [["fr"], ["de"], ["fr"]]);
check("a book translated is no language spoken", spoken("traduits en plusieurs langues, chanté en luxembourgeois"), []);
check("subtitles and leaflets", ["Sous-titres FR/EN", "OV st FR/DE", "Texte in FR/DE verfügbar"].map((s) => spoken(s)), [[], [], []]);
check("what is printed is not spoken", ["Broschüre erhältlich DE/FR", "Livret disponible FR/DE/EN", "Anmeldeformular: DE/FR", "Website LU/FR", "Panneaux explicatifs FR/DE"].map((s) => spoken(s)), [[], [], [], [], []]);
check("nor is a film or a book", [spoken("", "Film sous-titré en français"), spoken("", "Livres en français")], [[], []]);
check("capitals are not a row", [spoken("VILLE DE LUXEMBOURG"), spoken("CONCERT DE EN PLEIN AIR")], [[], []]);

if (failures) process.exit(1);
for (const [text, expected] of [["Keine Voranmeldung nötig.", "none"], ["Voranmeldung erforderlich.", "required"], ["Réservation obligatoire pour les groupes.", "offered"],
  ["Anmeldung für Gruppen erforderlich.", "offered"], ["Eintritt frei. Visite guidée sur réservation.", "offered"], ["Anmeldung erforderlich. Gruppen bitte anrufen.", "required"]]) {
  check(`signing up: ${text}`, essentials("", text).registration, expected);
}

console.log("  test-essentials: all checks passed");
