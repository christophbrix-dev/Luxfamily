// The same page in the reader's language. A French family tapped "Site web" and
// stood before an English text, while the French one was a click away.
//
// Each address is the one the page itself links to for that language, read on
// 2 January 2027. Where none is named, the one in picks.ts stands for all.
//
// No imports, so scripts/test-picks.mjs can run it under plain node.

const PAGES: Record<string, { de?: string; fr?: string; en?: string }> = {
  "migo": { de: "https://www.migo.lu/de", en: "https://www.migo.lu/en" },
  "fuussekaul": { de: "https://www.fuussekaul.lu/de/fur-kinder/indoor-spielplatz", fr: "https://www.fuussekaul.lu/fr/pour-enfants/aire-de-jeux-interieure" },
  "all-in": { de: "https://www.visitluxembourg.com/de/attraktion/all-in-family-fun-center-heiderscheid", fr: "https://www.visitluxembourg.com/fr/attraction/all-in-family-fun-center-heiderscheid" },
  "arkadium": { de: "https://www.visitluxembourg.com/de/attraktion/arkadium", fr: "https://www.visitluxembourg.com/fr/attraction/arkadium" },
  "fun-city": { de: "https://www.visitluxembourg.com/de/attraktion/fun-city", fr: "https://www.visitluxembourg.com/fr/attraction/fun-city" },
  "beaufort": { de: "https://www.visitluxembourg.com/de/attraktion/indoor-spielplatz-und-bowling-center", fr: "https://www.visitluxembourg.com/fr/attraction/aire-de-jeux-et-bowling-center" },
  "lultzhausen": { de: "https://www.visitluxembourg.com/de/attraktion/indoorspielplatz-in-der-jugendherberge-lultzhausen", en: "https://www.visitluxembourg.com/place/indoor-playground-at-youth-hostel-lultzhausen", fr: "https://www.visitluxembourg.com/fr/attraction/aire-de-jeux-indoor-a-lauberge-de-jeunesse-lultzhausen" },
  "les-thermes": { de: "https://www.visitluxembourg.com/de/attraktion/les-thermes", fr: "https://www.visitluxembourg.com/fr/attraction/les-thermes" },
  "piko": { de: "https://www.visitluxembourg.com/de/attraktion/piko-piscine-kordall-rodange", en: "https://www.visitluxembourg.com/place/piko-piscine-kordall-rodange" },
  "reidener-schwemm": { de: "https://www.visitluxembourg.com/de/attraktion/reidener-schwemm", fr: "https://www.visitluxembourg.com/fr/attraction/reidener-schwemm" },
  "aquasud": { de: "https://www.visitluxembourg.com/de/attraktion/aquasud", fr: "https://www.visitluxembourg.com/fr/attraction/aquasud" },
  "plomm": { de: "https://www.plomm.lu/de/", en: "https://www.plomm.lu/en/" },
  "science-center": { de: "https://www.science-center.lu/de", en: "https://www.science-center.lu/en", fr: "https://www.science-center.lu/fr" },
  "naturmusee": { de: "https://mnhn.public.lu/de.html", en: "https://mnhn.public.lu/en.html", fr: "https://mnhn.public.lu/fr/planifiez-votre-visite.html" },
  "mudam": { de: "https://www.mudam.com/de/", fr: "https://www.mudam.com/fr/" },
  "nationalmusee": { de: "https://www.nationalmusee.lu/de/", en: "https://www.nationalmusee.lu/en/", fr: "https://www.nationalmusee.lu/fr/" },
  "pirateschiff": { de: "https://www.visitluxembourg.com/de/attraktion/spielplatz-avenue-monterey-piratenschiff", fr: "https://www.visitluxembourg.com/fr/attraction/aire-jeux-avenue-monterey-bateau-pirate" },
  "bambesch": { de: "https://www.visitluxembourg.com/de/attraktion/waldspielplatz-bambesch", fr: "https://www.visitluxembourg.com/fr/attraction/aire-jeux-en-foret-bambesch" },
  "merl": { fr: "https://www.luxembourg-city.com/fr/adresse/parc/aire-de-jeux-parc-merl" },
  "parc-merveilleux": { en: "https://www.parc-merveilleux.lu/en/", fr: "https://www.parc-merveilleux.lu/fr/" },
  "robbesscheier": { de: "https://www.robbesscheier.lu/de", fr: "https://www.robbesscheier.lu/fr" },
  "waassersenneswee": { de: "https://www.visit-eislek.lu/de/tour/wassersenneswee", fr: "https://www.visit-eislek.lu/fr/tour/wassersenneswee" },
  "deierepad": { de: "https://www.visit-eislek.lu/de/tour/tierpfad-kautenbach", fr: "https://www.visit-eislek.lu/fr/tour/sentier-animalier-de-kautenbach" },
  "mam-robi": { de: "https://www.visit-eislek.lu/de/tour/mam-robi-duerch-de-besch", fr: "https://www.visit-eislek.lu/fr/tour/circuit-pedestre-sentier-de-decouvert-mam-robi-duerch-de-besch" },
  "tiergarten-clervaux": { de: "https://www.visit-eislek.lu/de/tour/wildpark-clervaux", fr: "https://www.visit-eislek.lu/fr/tour/ancien-parc-animalier-clervaux" },
  "insekten-hachiville": { de: "https://www.visit-eislek.lu/de/tour/insekten-erlebnispfad", fr: "https://www.visit-eislek.lu/fr/tour/sentier-decouverte-des-insectes" },
  "bat-tunnel": { de: "https://www.visit-eislek.lu/de/tour/entdeckungspfad-der-fledermaustunnel", fr: "https://www.visit-eislek.lu/fr/tour/sentier-decouverte-le-tunnel-des-chauves-souris" },
  "bedigen": { de: "https://www.visit-eislek.lu/de/attraktion/naturerlebnispark-in-bedigen", fr: "https://www.visit-eislek.lu/fr/attraction/parc-decouverte-de-la-nature-in-bedigen" },
  "sennesraich": { de: "https://www.sennesraich.lu/de/" },
  "neipeitsch": { de: "https://www.visitluxembourg.com/de/attraktion/padagogeschen-bauerenhaff-an-neipeitsch", fr: "https://www.visitluxembourg.com/fr/attraction/padagogeschen-bauerenhaff-an-neipeitsch" },
  "knapphaff": { de: "https://www.visitluxembourg.com/de/attraktion/um-knapphaff", fr: "https://www.visitluxembourg.com/fr/attraction/um-knapphaff" },
  "bechel": { de: "https://www.visitluxembourg.com/de/attraktion/haff-om-bechel", fr: "https://www.visitluxembourg.com/fr/attraction/haff-om-bechel" },
  "hols-thein": { de: "https://www.visitluxembourg.com/de/attraktion/hols-thein", fr: "https://www.visitluxembourg.com/fr/attraction/hols-thein" },
  "baby-hotline-cafe": { fr: "https://www.liewensufank.lu/fr/2026/04/06/willkommen-im-baby-hotline-cafe/" },
  "villa-vauban-bebes": { de: "https://www.luxembourg-city.com/de/ansicht/other/visite-guidee-parents-bebes-wcd47j", fr: "https://www.luxembourg-city.com/fr/adresse/other/visite-guidee-parents-bebes-wcd47j" },
  "aquanatour": { de: "https://www.visitluxembourg.com/de/attraktion/erlebnisbad-aquanatour", fr: "https://www.visitluxembourg.com/fr/attraction/centre-aquatique-aquanatour" },
  "wiltz-pool": { de: "https://www.visitluxembourg.com/de/attraktion/schwimmbad-wiltz", fr: "https://www.visitluxembourg.com/fr/attraction/piscine-wiltz" },
  "eltereforum-marnach": { de: "https://eltereforum.lu/de/notre-agenda", fr: "https://eltereforum.lu/fr/notre-agenda" },
  "eltereforum-ettelbruck": { de: "https://eltereforum.lu/de/notre-agenda", fr: "https://eltereforum.lu/fr/notre-agenda" },
  "eltereforum-belval": { de: "https://eltereforum.lu/de/notre-agenda", fr: "https://eltereforum.lu/fr/notre-agenda" },
};

/** German for Lëtzebuergesch and French for Portuguese, as everywhere in the app. */
export function pageFor(id: string, lang: string, usual: string | undefined): string | undefined {
  const field = lang === "lb" ? "de" : lang === "pt" ? "fr" : (lang as "de" | "fr" | "en");
  return PAGES[id]?.[field] ?? usual;
}
