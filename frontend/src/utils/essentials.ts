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

const SIGN_UP = "(?:anmeldung|einschreibung|umeldung|aschreiwung|inscriptions?|réservations?|reservierung(?:en)?|reservationen|reservatioun(?:en)?|registration|booking)";
const NONE = /\b(?:ouni (?:umeldung|reservatioun)|ohne (?:vorherige )?(?:anmeldung|reservierung)|keine (?:anmeldung|reservierung)|sans (?:inscription|réservation)|no (?:registration|booking))\b/i;
const REQUIRED = new RegExp([
  `${SIGN_UP}(?:\\s+\\p{L}+){0,2}\\s+(?:erforderlich|obligatoresch|obligatoire|nötig|notwendig|néideg|requise?s?|nécessaire|indispensable|required|mandatory|necessary)`,
  "\\b(?:nur (?:mit|nach) (?:vor)?anmeldung|sur (?:inscription|réservation)|op (?:umeldung|reservatioun)|nëmmen op umeldung)(?!\\p{L})",
].join("|"), "iu");
const OFFERED = new RegExp([
  `${SIGN_UP}\\s*(?:/\\s*${SIGN_UP}\\s*)*(?:/|:|sinn méiglech|möglich|possible|iwwer |via |per |par |unter |ënner |um )`,
  "Umeldung / Anmeldung / Inscription", "ze reservéieren", "reservéiert är plaz",
].join("|"), "iu");
const LINK = new RegExp(`${SIGN_UP}\\s*:?\\s*(https://[^\\s<>"]+)`, "iu");

const CALL = /\(?\+\s?352\)?|\b(?:t[ée]l(?:[ée]phone|efon)?|telefonesch|telefonisch|gsm|phone|sms|whatsapp)(?!\p{L})[^\d+(\n]{0,14}(?=\d)|Tel\.\s?:\s?(?=\d)|\b(?=6\d1[ .]?\d{3}[ .]?\d{3}\b)/giu;

/** The digits from here on, group by group, up to where a time or a date begins. */
function numberAt(text: string, start: number): { shown: string; dial: string } | null {
  let shown = "", digits = "";
  const group = /[\s./-]*(\d+)/y;
  group.lastIndex = start;
  for (let m = group.exec(text); m; m = group.exec(text)) {
    const next = text.slice(group.lastIndex, group.lastIndex + 2);
    const joint = m[0].slice(0, m[0].length - m[1].length);
    // "18:00", "19h", "12.03.": no part of a number any more.
    if (/^(?:[:h]\d?|\.\d)/.test(next) && digits.length >= 6) break;
    if (joint.length > 2 || digits.length + m[1].length > 9) break;
    shown += (shown ? joint.replace(/\s+/g, " ") : "") + m[1];
    digits += m[1];
  }
  return digits.length >= 6 ? { shown, dial: `+352${digits}` } : null;
}

function phoneIn(text: string): Phone | null {
  const all: { at: number; found: Phone }[] = [];
  for (const m of text.matchAll(CALL)) {
    // "(tel: +352 …": the country code is a sign of its own and comes next.
    const found = numberAt(text, (m.index ?? 0) + m[0].length);
    if (found) all.push({ at: m.index ?? 0, found: { ...found, sms: /^sms/i.test(m[0]) } });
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
  `${PRICE}\\s(?:fir|für|pour|for)\\s(?:d'|les\\s|die\\s)?${KIDS}(?:\\s(?:vun?|von|de)\\s(\\d{1,2})\\s(?:bis|à)\\s(\\d{1,2})|\\s(?:bis|jusqu'à)\\s(\\d{1,2})|\\s(?:ënner|unter|de moins de)\\s(\\d{1,2}))?`, "giu");

const amount = (paid: string | undefined) => (paid ? Number(paid.replace(",", ".")) : 0);

function youngIn(text: string): YoungPrice[] {
  const out: YoungPrice[] = [];
  const add = (p: YoungPrice) => {
    if (!out.some((known) => JSON.stringify(known) === JSON.stringify(p))) out.push(p);
  };
  for (const m of text.matchAll(UNDER)) add({ who: "under", age: Number(m[1]), price: amount(m[2]) });
  for (const [, upTo, from, to, paid] of text.matchAll(KIDS_THEN_PRICE)) {
    add(upTo ? { who: "upTo", age: Number(upTo), price: amount(paid) }
      : from ? { who: "range", from: Number(from), to: Number(to), price: amount(paid) }
      : { who: "children", price: amount(paid) });
  }
  for (const [, paid, , from, to, upTo, under] of text.matchAll(PRICE_THEN_KIDS)) {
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
const TITLE: readonly [SpokenLang, RegExp][] = [
  ["en", /\(EN\)|\bin english\b|\ben anglais\b/i], ["de", /\(DE\)|\bauf deutsch\b|\bin deutscher sprache\b|\ben allemand\b/i],
  ["fr", /\(FR\)|\ben français|\bauf französisch\b|\bin french\b/i],
  ["lb", /\((?:LU|LB)\)|\bop lëtzebuergesch|\bauf luxemburgisch\b|\ben luxembourgeois\b/i],
];

function spokenIn(title: string, text: string): SpokenLang[] {
  const row = ROW.exec(text)?.[0].match(/[A-Z]{2}/g);
  if (row) return [...new Set(row.map((code) => CODES[code]))];
  return TITLE.filter(([, sign]) => sign.test(title)).map(([lang]) => lang);
}

export function essentials(title: string, description: string): Essentials {
  const text = description.normalize("NFC").replace(/\s+/g, " ");
  const link = LINK.exec(text)?.[1] ?? null;
  const registration = NONE.test(text) ? "none" : REQUIRED.test(text) ? "required" : link || OFFERED.test(text) ? "offered" : null;
  return {
    registration, link: registration === "none" ? null : link, phone: phoneIn(text),
    young: youngIn(text), spoken: spokenIn(title.normalize("NFC"), text),
  };
}
