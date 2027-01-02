// What one has to know before setting out: must we sign up, whom do we call,
// what do the children pay, which language is spoken.
//
// A family that reads no German had all of it in front of them and saw none of
// it: "Vorherige Anmeldung erforderlich" and the number stood in the middle of
// a long German text. These are read out of that text and said in the reader's
// language, with words of our own. Nothing is translated and nothing concluded:
// where the text says nothing, nothing appears.
//
// No imports, so scripts/test-essentials.mjs can run it under plain node.

export type SpokenLang = "lb" | "de" | "fr" | "en" | "pt";
/** What those of this age pay; 0 is free. */
export type YoungPrice =
  | { who: "under" | "upTo"; age: number; price: number }
  | { who: "range"; from: number; to: number; price: number }
  | { who: "children"; price: number };
/** `sms` where the organiser asks for a message and not a call. */
export type Phone = { shown: string; dial: string; sms: boolean };
export type Essentials = {
  registration: "required" | "offered" | "none" | null;
  link: string | null;
  phone: Phone | null;
  young: YoungPrice[];
  spoken: SpokenLang[];
};

// "Voranmeldung" and "pre-registration" as well: the "keine" stands before the whole word.
const SIGN_UP = "(?<![\\p{L}-])[\\p{L}-]*(?:anmeldung|einschreibung|umeldung|aschreiwung|inscriptions?|réservations?|reservierung(?:en)?|reservationen|reservatioun(?:en)?|registration|booking|inscrição|reserva)(?!\\p{L})";
const NEEDED = "(?:erforderlich|obligatoresch|obligatoire|obligatorisch|nötig|notwendig|noutwendeg|néideg|requise?s?|nécessaire|indispensable|required|mandatory|necessary|obrigatória)(?!\\p{L})";
const NOT = "(?:nicht|net|non|pas|not|keine?|keng|aucune|no|sans|ohne|ouni|without|sem)";
// "Anmeldung ist nicht erforderlich", with what stands before and between. By
// number, not by name: Hermes, which runs this on a phone, hands over no names.
const NEED = new RegExp(`((?:\\p{L}+['’\\s]\\s?){0,3})${SIGN_UP}((?:\\s+[\\p{L}'’]+){0,4}?)\\s+${NEEDED}`, "giu");
const HAS_NOT = new RegExp(`(?:^|[\\s'’])${NOT}(?=$|[\\s'’])`, "iu");
const WITHOUT = new RegExp(`(?<!\\p{L})(?:ohne|ouni|sans|keine|keng|no|without|sem)\\s+(?:\\p{L}+\\s+)?${SIGN_UP}`, "iu");
const ONLY_WITH = new RegExp([
  "(?<!\\p{L})(?:nur|nëmmen) (?:mit|nach|mat|no|op) (?:\\p{L}+ )?(?:vor)?(?:anmeldung|umeldung|reservierung|reservatioun)(?!\\p{L})",
  "(?<!\\p{L})(?:sur (?:inscription|réservation)|op (?:umeldung|reservatioun))(?!\\p{L})",
  "um (?:vorherige )?anmeldung wird gebeten|anmeldepflichtig", "inscriptions?[^.]{0,80}? doivent être",
].join("|"), "iu");
const FOR_SOME = /(?<!\p{L})(?:gruppen?|groupes?|groups?|schulklassen?|klassen?|classes|scolaires|visites?|führung(?:en)?|tours?)(?!\p{L})/iu;
const OFFERED = new RegExp([
  `${SIGN_UP}\\s*(?:/|:|sinn méiglech|möglich|possible|iwwer |via |per |par |bis |jusqu|unter |ënner |um )`,
  "ze reservéieren", "reservéiert är plaz", "bitte (?:\\p{L}+ ){0,3}anmelden", "please register", "merci de (?:bien vouloir )?vous inscrire", "mell[dt]? (?:dech|iech) un(?!\\p{L})",
].join("|"), "iu");
const LINK = new RegExp(`${SIGN_UP}\\s*:?\\s*(https://[^\\s<>"]+)`, "iu");

/**
 * Must one sign up? A wrong "no" leaves a family at the door and a wrong "yes"
 * keeps one at home, so where a text says both, or "ohne Anmeldung kein
 * Eintritt", it is only said that there is something to ask the organiser.
 */
function registrationIn(text: string, link: string | null): Essentials["registration"] {
  const only = ONLY_WITH.exec(text);
  // Within the sentence: "Anmeldung erforderlich. Gruppen bitte anrufen." is for all.
  const forSome = (from: number, to: number) => {
    const before = text.slice(Math.max(0, from - 30), from).split(/[.!?]\s/).pop() ?? "";
    return FOR_SOME.test(before + text.slice(from, to) + text.slice(to, to + 30).split(/[.!?]/)[0]);
  };
  let yes = false, no = false, unclear = false;
  // Only the groups, or the guided tour beside what one walks into: worth a
  // question, and no "must". backend/sign_up.py goes by the same rules.
  if (only) {
    if (forSome(only.index, only.index + only[0].length)) unclear = true;
    else yes = true;
  }
  for (const m of text.matchAll(NEED)) {
    if (HAS_NOT.test(`${m[1] ?? ""} ${m[2] ?? ""}`)) no = true;
    else if (forSome(m.index ?? 0, (m.index ?? 0) + m[0].length)) unclear = true;
    else yes = true;
  }
  for (const sentence of text.split(/(?<=[.!?])\s/)) {
    const m = WITHOUT.exec(sentence);
    if (!m || new RegExp(`${NEEDED}`, "iu").test(sentence.slice(m.index, m.index + m[0].length + 40))) continue;
    if (HAS_NOT.test(sentence.slice(m.index + m[0].length))) unclear = true;
    else no = true;
  }
  // The whole may still need it, whatever is said of a part.
  if (yes && !no) return "required";
  if ((yes && no) || unclear) return "offered";
  if (no) return "none";
  return yes ? "required" : link || OFFERED.test(text) ? "offered" : null;
}

const CALL = /\(?(?:\+|00)\s?352\)?|(?<!\p{L})(?:t[ée]l(?:[ée]phone|efon)?|telefonesch|telefonisch|gsm|phone|sms|whatsapp)(?!\p{L})[^\d+(\n]{0,14}(?=\d)|Tel\.\s?:\s?(?=\d)|(?<!\d)(?=6\d1[ .]?\d{3}[ .]?\d{3}(?!\d))/giu;
// "12 Personen", "18 Auer": the group before such a word is not dialled.
const COUNTED = /^\s?(?:pers|auer|uhr|joer|jahre|ans\b|pl[aä]tz|places|euro|€|h\b|minut)/i;

/** The digits from here on, group by group, up to where a time or a date begins. */
function numberAt(text: string, start: number): { shown: string; dial: string } | null {
  let shown = "", digits = "";
  const group = /([\s./–-]*)(\d+)/y;
  group.lastIndex = start;
  for (let m = group.exec(text); m; m = group.exec(text)) {
    const [, joint, more] = m;
    // "18:00", "19h", "12.03.": no part of a number any more.
    if (digits.length >= 6 && (/^(?:[:h]\d?|\.\d)/.test(text.slice(group.lastIndex, group.lastIndex + 2))
      || COUNTED.test(text.slice(group.lastIndex, group.lastIndex + 8)))) break;
    if (joint.length > 2 && !/^ [–-] $/.test(joint)) break;
    shown += (shown ? joint.replace(/\s+/g, " ") : "") + more;
    digits += more;
  }
  // Another country's, or two numbers run together: none is better than half of one.
  return digits.length >= 6 && digits.length <= 9 && !digits.startsWith("0") ? { shown, dial: `+352${digits}` } : null;
}

function phoneIn(text: string): Phone | null {
  const all: { at: number; found: Phone }[] = [];
  for (const m of text.matchAll(CALL)) {
    if (/fax[\s:.]*$/i.test(text.slice(Math.max(0, (m.index ?? 0) - 8), m.index))) continue;
    // "(tel: +352 …": the country code is a sign of its own and comes next.
    const found = numberAt(text, (m.index ?? 0) + m[0].length);
    if (found) all.push({ at: m.index ?? 0, found: { ...found, sms: /^sms/i.test(m[0]) && !/t[ée]l/i.test(m[0]) } });
  }
  // Where the text says to sign up, the number after that is the one.
  const ask = text.search(new RegExp(SIGN_UP, "iu"));
  return (all.find((p) => ask >= 0 && p.at > ask) ?? all[0])?.found ?? null;
}

const PRICE = "(?:(\\d{1,3}(?:[.,]\\d{1,2})?)\\s?(?:€|euro\\b)|(gratuite?|gratis|kostenlos|frei|fräi|free)(?!\\p{L}))";
const YEARS = "(?:ans|jahren?|joer|years?)";
const KIDS = "(?:kinder|kanner|enfants?|children)";
const UNDER = new RegExp(`(?:<\\s?|unter |moins de |under |ënner )(\\d{1,2})\\s?${YEARS}[^\\d€|,;]{0,8}${PRICE}`, "giu");
const KIDS_THEN_PRICE = new RegExp(
  `${KIDS}\\s*(?:\\((?:(?:bis|jusqu'à|up to)\\s(\\d{1,2})|(\\d{1,2})\\s?[-–]\\s?(\\d{1,2}))[^)\\d]*\\))?\\s*(?:(?:und|et|a|and)\\s\\p{L}+\\s*)?:\\s*${PRICE}`, "giu");
const PRICE_THEN_KIDS = new RegExp(
  `${PRICE}\\s(?:fir|für|pour|for)\\s(?:d'|les\\s|die\\s)?${KIDS}(?:\\s(?:vun?|von|de)\\s(\\d{1,2})\\s(?:bis|à)\\s(\\d{1,2})|\\s(?:bis|jusqu'à|up to)\\s(\\d{1,2})|\\s(?:ënner|unter|de moins de|under)\\s(\\d{1,2}))?`, "giu");

// "2 Erwachsene + Kinder: 30 €" is what all of them pay together, "5 €
// Ermäßigung" what they save, and "gratis für Kinder ab 4" has a limit of its own.
const TOGETHER_BEFORE = /(?:[+&]|(?<!\p{L})(?:mit|mat|avec|with|und|et|and|a|an))\s*(?:\d+\s*)?$/iu;
const TOGETHER_AFTER = /^\s*(?:[+&]|(?:und|et|and|a|an|mit|mat|avec|with)(?!\p{L}))/iu;
const SAVED = /^\s*(?:erm[äa]|rabatt|r[ée]duc|reduk|remise|discount|off(?!\p{L})|nolooss|méi bëlleg)/iu;
const OWN_LIMIT = /^[^.€|;:,]{0,14}\d/;

const amount = (paid: string | undefined) => (paid ? Number(paid.replace(",", ".")) : 0);

function youngIn(text: string): YoungPrice[] {
  const out: YoungPrice[] = [];
  const add = (p: YoungPrice) => {
    if (!out.some((known) => JSON.stringify(known) === JSON.stringify(p))) out.push(p);
  };
  const before = (m: RegExpMatchArray) => text.slice(Math.max(0, (m.index ?? 0) - 12), m.index);
  const after = (m: RegExpMatchArray) => text.slice((m.index ?? 0) + m[0].length).slice(0, 24);
  for (const m of text.matchAll(UNDER)) if (!SAVED.test(after(m))) add({ who: "under", age: Number(m[1]), price: amount(m[2]) });
  for (const m of text.matchAll(KIDS_THEN_PRICE)) {
    const [, upTo, from, to, paid] = m;
    if (TOGETHER_BEFORE.test(before(m)) || SAVED.test(after(m)) || (!paid && OWN_LIMIT.test(after(m)))) continue;
    add(upTo ? { who: "upTo", age: Number(upTo), price: amount(paid) }
      : from ? { who: "range", from: Number(from), to: Number(to), price: amount(paid) }
      : { who: "children", price: amount(paid) });
  }
  for (const m of text.matchAll(PRICE_THEN_KIDS)) {
    const [, paid, , from, to, upTo, under] = m;
    if (TOGETHER_AFTER.test(after(m)) || (!from && !upTo && !under && OWN_LIMIT.test(after(m)))) continue;
    add(from ? { who: "range", from: Number(from), to: Number(to), price: amount(paid) }
      : upTo ? { who: "upTo", age: Number(upTo), price: amount(paid) }
      : under ? { who: "under", age: Number(under), price: amount(paid) }
      : { who: "children", price: amount(paid) });
  }
  return out.slice(0, 3);
}

const CODES: Record<string, SpokenLang> = { LU: "lb", LB: "lb", DE: "de", FR: "fr", EN: "en", PT: "pt" };
// "LU/FR/DE/EN", or "LU DE FR" as the nature parks write it. In capitals "DE"
// is a French word too, so without a slash the row has to begin with LU.
const ROW = /\b(?:LU|LB|DE|FR|EN|PT)(?:\s?\/\s?(?:LU|LB|DE|FR|EN|PT)\b)+|\bLU(?:\s(?:DE|FR|EN|PT)\b)+/;
// With slashes it is also how leaflets, forms and boards are labelled: only where
// the line is about languages. backend/written_in.py goes by the same rules.
const ABOUT = /sprach|sproch|langue|language|lingua|l[ií]ngua|gesproch|geschwat|\bparl/i;
const PRINTED = /sous-titr|subtit|untertit|ënnertit|\b(?:st|vo|ov|film|kino|livres?|books?)\b|cin[ée]|text|buch|bücher|bicher|flyer|dokument|formul/i;
const TITLE: readonly [SpokenLang, RegExp][] = [
  ["en", /\(EN\)|\bin english\b|\ben anglais\b/i], ["de", /\(DE\)|\bauf deutsch\b|\bin deutscher sprache\b|\ben allemand\b/i],
  ["fr", /\(FR\)|\ben français|\bauf französisch\b|\bin french\b/i],
  ["lb", /\((?:LU|LB)\)|\bop lëtzebuergesch|\bauf luxemburgisch\b|\ben luxembourgeois\b/i],
];

function spokenIn(title: string, text: string): SpokenLang[] {
  const found = ROW.exec(text);
  if (found) {
    const before = text.slice(Math.max(0, found.index - 60), found.index);
    if (!PRINTED.test(before.slice(-25)) && (!found[0].includes("/") || ABOUT.test(before))) {
      return [...new Set((found[0].match(/[A-Z]{2}/g) ?? []).map((code) => CODES[code]))];
    }
  }
  return PRINTED.test(title) ? [] : TITLE.filter(([, sign]) => sign.test(title)).map(([lang]) => lang);
}

export function essentials(title: string, description: string): Essentials {
  const text = description.normalize("NFC").replace(/\s+/g, " ");
  const address = LINK.exec(text)?.[1].replace(/[.,;:!?)]+$/, "") ?? null;
  // "https://a.lu@evil.com" leads to the second, not to the first.
  const link = address?.split("/")[2].includes("@") ? null : address;
  const registration = registrationIn(text, link);
  return {
    registration, link: registration === "none" ? null : link, phone: phoneIn(text),
    young: youngIn(text), spoken: spokenIn(title.normalize("NFC"), text),
  };
}
