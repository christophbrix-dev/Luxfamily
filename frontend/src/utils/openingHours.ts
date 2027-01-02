// Is this place open right now?
//
// The point of the app, in Christoph's words: you are out with friends,
// something turned out to be shut, you look at the phone and it tells you
// where to go instead. That only works if "open" means open. A wrong "open"
// sends someone to a second closed door and costs more trust than showing
// nothing at all.
//
// So this answers one of three things, never two:
//
//   "open"     — certain it is open now
//   "closed"   — certain it is closed now
//   "unknown"  — the notation says something we do not fully understand
//
// OSM's opening_hours grammar is much larger than what is implemented here:
// it has seasons, public holidays, school holidays, sunset offsets, week
// numbers, "open ends". Rather than guess at those, anything containing them
// returns "unknown" and the caller shows the raw text instead. Measured
// against the 3,209 values in the Luxembourg extract, the supported subset —
// 24/7, weekday ranges, several time spans, semicolon-joined rules and `off`
// exceptions — covers most of them, and every one it declines to answer is a
// place we simply do not claim anything about.

export type OpenState = "open" | "closed" | "unknown";

/** Mo=0 … Su=6, matching the order OSM writes them in. */
const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

/**
 * Notation this parser does not implement.
 *
 * Each of these can flip the answer on a given day, so a string containing one
 * is not evaluated at all. "PH off" is the common case: without a Luxembourg
 * holiday calendar there is no way to know whether today counts.
 */
const UNSUPPORTED = /\b(PH|SH|easter|sunrise|sunset|dawn|dusk|week\s+\d)\b|\d{4}|\bJan|\bFeb|\bMar|\bApr|\bMay|\bJun|\bJul|\bAug|\bSep|\bOct|\bNov|\bDec/i;

type Rule = { days: Set<number>; spans: [number, number][]; off: boolean; everyDay?: boolean };

/** "09:30" -> 570. Minutes since midnight; 24:00 stays 1440. */
function toMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59) return null;
  return h * 60 + min;
}

/** "Mo-Fr", "Sa,Su", "We" -> the day numbers they name. */
function parseDays(spec: string): Set<number> | null {
  const out = new Set<number>();
  for (const part of spec.split(",")) {
    const range = /^([A-Za-z]{2})\s*-\s*([A-Za-z]{2})$/.exec(part.trim());
    if (range) {
      const from = DAYS.findIndex((d) => d.toLowerCase() === range[1].toLowerCase());
      const to = DAYS.findIndex((d) => d.toLowerCase() === range[2].toLowerCase());
      if (from < 0 || to < 0) return null;
      // Fr-Mo wraps around the end of the week.
      for (let i = from; ; i = (i + 1) % 7) {
        out.add(i);
        if (i === to) break;
      }
      continue;
    }
    const single = DAYS.findIndex((d) => d.toLowerCase() === part.trim().toLowerCase());
    if (single < 0) return null;
    out.add(single);
  }
  return out.size ? out : null;
}

/** "09:00-12:00,14:00-18:00" -> [[540,720],[840,1080]]. */
function parseSpans(spec: string): [number, number][] | null {
  const spans: [number, number][] = [];
  for (const part of spec.split(",")) {
    const m = /^(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})$/.exec(part.trim());
    if (!m) return null;
    const from = toMinutes(m[1]);
    const to = toMinutes(m[2]);
    if (from === null || to === null) return null;
    spans.push([from, to]);
  }
  return spans.length ? spans : null;
}

function parseRules(value: string): Rule[] | null {
  const rules: Rule[] = [];
  for (const raw of value.split(";")) {
    const rule = raw.trim();
    if (!rule) continue;

    // "Su off" / "Mo-Fr closed": an exception carved out of an earlier rule.
    const offMatch = /^(.*?)\s+(off|closed)$/i.exec(rule);
    if (offMatch) {
      const days = parseDays(offMatch[1]);
      if (!days) return null;
      rules.push({ days, spans: [], off: true });
      continue;
    }

    // "Mo-Fr 09:00-18:00" — days then spans.
    const withDays = /^([A-Za-z]{2}[A-Za-z,\s-]*?)\s+([\d:,\s-]+)$/.exec(rule);
    if (withDays) {
      const days = parseDays(withDays[1]);
      const spans = parseSpans(withDays[2]);
      if (!days || !spans) return null;
      rules.push({ days, spans, off: false });
      continue;
    }

    // "09:00-18:00" with no days means every day.
    const spans = parseSpans(rule);
    if (spans) {
      rules.push({ days: new Set([0, 1, 2, 3, 4, 5, 6]), spans, off: false, everyDay: true });
      continue;
    }

    return null; // something we do not understand: decline the whole string
  }
  return rules.length ? rules : null;
}

/**
 * Open, closed or unknown at `at` — and if open, whether it opened today or is
 * still last night's opening.
 *
 * The last rule that names a day is the one that counts for it, whole: in
 * "Mo-Su 10:00-18:00; Tu 14:00-16:00" Tuesday morning is closed. And a span past
 * midnight belongs to the day it began on, so "Fr 20:00-02:00" is open on
 * Saturday at one, not on Friday at one.
 */
function evaluate(value: string | null | undefined, at: Date): { state: OpenState; lastNight: boolean } {
  const is = (state: OpenState, lastNight = false) => ({ state, lastNight });
  const text = (value ?? "").trim();
  if (!text) return is("unknown");
  if (text === "24/7") return is("open");
  if (UNSUPPORTED.test(text)) return is("unknown");

  const rules = parseRules(text);
  if (!rules) return is("unknown");
  // "Mo-Sa 09:00-12:00; 13:00-18:00": read strictly, the second half replaces
  // the first on every day. Whoever wrote it meant to add the afternoon.
  if (rules.slice(1).some((rule) => rule.everyDay)) return is("unknown");

  const spansOn = (day: number) => {
    const last = rules.filter((rule) => rule.days.has(day)).at(-1);
    return last && !last.off ? last.spans : [];
  };
  // JS counts Sunday as 0; OSM counts Monday first.
  const day = (at.getDay() + 6) % 7;
  const minutes = at.getHours() * 60 + at.getMinutes();

  if (spansOn(day).some(([from, to]) => minutes >= from && (from > to || minutes < to))) return is("open");
  if (spansOn((day + 6) % 7).some(([from, to]) => from > to && minutes < to)) return is("open", true);
  return is("closed");
}

/**
 * The hours of that one day, "10:00-12:00,14:00-18:00" and "" for closed, as
 * dayHours.ts reads them. Undefined where the notation or the day leaves a doubt.
 */
export function hoursOn(value: string | null | undefined, day: Date): string | undefined {
  const text = (value ?? "").trim();
  if (!text || UNSUPPORTED.test(text) || isHoliday(day)) return undefined;
  const rules = parseRules(text);
  if (!rules || rules.slice(1).some((rule) => rule.everyDay)) return undefined;
  const last = rules.filter((rule) => rule.days.has((day.getDay() + 6) % 7)).at(-1);
  const clock = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  return last && !last.off ? last.spans.map(([from, to]) => `${clock(from)}-${clock(to)}`).join(",") : "";
}

/** Whether `value` says the place is open at `at`. */
export function isOpenAt(value: string | null | undefined, at: Date = new Date()): OpenState {
  return evaluate(value, at).state;
}

/**
 * Kinds of place that shut for months, and whose hours rarely say so.
 *
 * Parc Merveilleux is stored as "Mo-Su 09:30-19:00" and the app called it open
 * on 27 December, in the middle of a winter break that lasts until March. An
 * outdoor pool stood there as open too, and nothing in the data tells an
 * outdoor pool from an indoor one. So all of these are doubted, all year: the
 * dates change, and a table of them would be wrong by next season.
 */
const SEASONAL = new Set([
  "theme_park", "zoo", "swimming", "water_playground", "lake", "water", "minigolf",
  "castle", "farm", "horse", "climbing", "ice_rink",
]);

/**
 * Some museums shut from autumn to spring, and the stored hours of the "Family of
 * Man" did not say so. Doubted only in those months: in summer they stand.
 */
const winterPause = (kind: string, at: Date): boolean => kind === "museum" && (at.getMonth() >= 10 || at.getMonth() <= 2);

/** Easter Sunday, by the Gregorian rule (Meeus). */
function easter(year: number): Date {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return new Date(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}

/**
 * A public holiday in Luxembourg, or the days between Christmas and New Year.
 *
 * Plain weekly hours say nothing about these days, and they are exactly the
 * days on which a family has time to go somewhere.
 */
export function isHoliday(at: Date): boolean {
  const month = at.getMonth() + 1, day = at.getDate();
  if (month === 12 && day >= 24) return true;
  if (["1-1", "5-1", "5-9", "6-23", "8-15", "11-1"].includes(`${month}-${day}`)) return true;
  const sunday = easter(at.getFullYear());
  // Easter Sunday and Monday, Ascension, Whit Sunday and Monday.
  return [0, 1, 39, 49, 50].some((offset) => {
    const d = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + offset);
    return d.getMonth() + 1 === month && d.getDate() === day;
  });
}

/**
 * What may be said about this place right now.
 *
 * "Closed" is taken from the hours as before: nobody opens because of a
 * holiday. "Open" needs more, because it is what makes somebody leave.
 */
export function openState(
  kind: string, value: string | null | undefined, at: Date = new Date(),
): OpenState {
  const { state, lastNight } = evaluate(value, at);
  if (state !== "open" || (value ?? "").trim() === "24/7") return state;
  // At one in the morning it is the evening before that decides.
  const opened = lastNight ? new Date(at.getFullYear(), at.getMonth(), at.getDate() - 1) : at;
  return SEASONAL.has(kind) || winterPause(kind, opened) || isHoliday(opened) ? "unknown" : "open";
}

/** A short label, or null when there is nothing honest to say. */
export function openLabel(
  kind: string,
  value: string | null | undefined,
  lang: "en" | "de" | "fr" | "lb" | "pt",
  at: Date = new Date(),
): string | null {
  const state = openState(kind, value, at);
  if (state === "unknown") return null;
  const words = {
    open: { en: "Open now", de: "Jetzt geöffnet", fr: "Ouvert", lb: "Elo op", pt: "Aberto agora" },
    closed: { en: "Closed", de: "Geschlossen", fr: "Fermé", lb: "Zou", pt: "Fechado" },
  } as const;
  return words[state][lang];
}
