// When an entry is relevant, and what the card should say about its dates.
//
// The list used to show an event from the day it started onwards, which for a
// concert is the same thing and for 135 multi-day entries is not. "Mount vum
// Bongert" runs the whole of October; it was in the app on 1 October and gone
// on the 2nd. Nine events were running on the day this was written and the app
// showed none of them.
//
// No imports on purpose. The rule is small, it decides what a reader sees, and
// a leaf module is the shape this codebase can test — scripts/test-event-dates
// runs it directly.

/** A date-only ISO string, YYYY-MM-DD. Comparable with `<` as plain text. */
export type IsoDate = string;

export type DatedEntry = {
  start_date: IsoDate;
  end_date?: IsoDate | null;
};

/**
 * The first day this entry is still relevant, seen from `today`.
 *
 * `max(start_date, today)`: something running since August is relevant now,
 * not in August. Sorting and grouping by the raw start date put it at the top
 * of the list under an "August" heading, in a list of things still to come.
 *
 * The backend sorts by the same rule. It is expressed twice because it is a
 * display decision on one side and an index decision on the other — the thing
 * to keep identical is the rule, and both sides have it in a named function
 * with tests rather than inline in a comparison.
 */
export function relevantFrom(startDate: IsoDate, today: IsoDate): IsoDate {
  return startDate < today ? today : startDate;
}

/**
 * What the card should say about the dates, beyond the day in the date box.
 *
 * Three cases, and the difference between the last two is the difference
 * between knowing and guessing:
 *
 *  - `none` — it starts today or later. The date box already says everything.
 *  - `runsUntil` — it began earlier and states an end that has not passed.
 *    We know it is on; the card can say so and name the last day.
 *  - `startedOn` — it began earlier and states no end. 299 of 1,435 events are
 *    in this shape. Whether it is still on is not in the data, so the card
 *    says when it started and claims nothing further.
 */
export type DateNote =
  | { kind: "none" }
  | { kind: "runsUntil"; date: IsoDate }
  | { kind: "startedOn"; date: IsoDate };

export function dateNote(entry: DatedEntry, today: IsoDate): DateNote {
  if (entry.start_date >= today) return { kind: "none" };
  if (entry.end_date && entry.end_date >= today) {
    return { kind: "runsUntil", date: entry.end_date };
  }
  return { kind: "startedOn", date: entry.start_date };
}

/**
 * The day to print in the card's date box.
 *
 * For a running event that is today, not the day it began: the box answers
 * "when can I go", and "31 AUG" on something you can visit this afternoon
 * reads as an error. The note beside it carries the real span.
 */
export function boxDate(entry: DatedEntry, today: IsoDate): IsoDate {
  return relevantFrom(entry.start_date, today);
}

export type WhenWords = {
  today: string; tomorrow: string; until: string; weekdays: readonly string[];
  /** "5 janv.": "mar 5.1." may be Tuesday or March to a French reader. */
  day?: (iso: IsoDate) => string;
  /** "still on, until {time}", "today, since {time}". */
  running?: string; since?: string;
};

/**
 * The one line a card needs: "Haut · 19:00", "Sa 26.12. · 14:00".
 *
 * Something already running says how long it still does, because its opening
 * day answers a question nobody has any more.
 */
export function whenLabel(
  entry: DatedEntry, time: string | undefined, today: IsoDate, words: WhenWords, now?: Date,
): string {
  const day = words.day ?? ((iso: IsoDate) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}.`);
  const noon = (iso: IsoDate) => Date.parse(`${iso}T12:00:00Z`);
  if (entry.start_date < today) {
    return entry.end_date && entry.end_date >= today
      ? `${words.until} ${day(entry.end_date)}` : day(entry.start_date);
  }
  const ahead = Math.round((noon(entry.start_date) - noon(today)) / 86_400_000);
  const label = ahead === 0 ? words.today
    : ahead === 1 ? words.tomorrow
    : `${words.weekdays[new Date(noon(entry.start_date)).getUTCDay()]} ${day(entry.start_date)}`;
  // "Haut · 11:00" stood under "tomorrow" on a tournament of two days.
  const last = lastDay({ ...entry, time });
  const span = last && last > entry.start_date ? `${label} – ${day(last)}` : label;
  // At half past six "today · 16:30" reads like missed, and it was on until ten.
  if (now && ahead === 0 && span === label) {
    const timed = { ...entry, time }, from = begunAt(timed, now), hours = RANGE.exec((time ?? "").trim());
    if (from && hours && words.running) return words.running.replace("{time}", `${hours[3]}:${hours[4]}`);
    // Two hours after it began nobody knows whether it still is.
    if (from && !hours && words.since && !tooLateToday(timed, now)) return `${label} · ${words.since.replace("{time}", from)}`;
  }
  const begins = time?.match(/^\d{1,2}:\d{2}/)?.[0];
  // The hour of the first day says nothing about the second: a tournament began
  // at eleven on Saturday and at ten on Sunday.
  return begins && !(span !== label && firstDayOnly(entry.start_date, entry.end_date, time)) ? `${span} · ${begins}` : span;
}

/** One hour for several days: it is when the first one begins. */
export const firstDayOnly = (start: IsoDate, end: IsoDate | null | undefined, time: string | undefined): boolean =>
  Boolean(end && end > start && ONLY_BEGINS.test((time ?? "").trim()));

const RANGE = /^(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})$/;
const ONLY_BEGINS = /^(\d{1,2}):(\d{2})$/;

type Timed = DatedEntry & { time?: string; category?: readonly string[] };

const nextDay = (iso: IsoDate) => new Date(Date.parse(`${iso}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const minutes = (h: string, m: string) => Number(h) * 60 + Number(m);
const clockOf = (now: Date) => now.getHours() * 60 + now.getMinutes();

/** From when to when, in minutes; `night` when it ends after midnight. */
function range(time: string | undefined): { from: number; to: number; night: boolean } | null {
  const m = RANGE.exec((time ?? "").trim());
  if (!m) return null;
  const from = minutes(m[1], m[2]), to = minutes(m[3], m[4]);
  return { from, to, night: to <= from };
}

/**
 * The last day it can be gone to. A New Year's party "21:00 - 03:00" from the
 * 31st to the 1st is one night, not something still on the next afternoon.
 */
export function lastDay(entry: Timed): IsoDate | null {
  if (!entry.end_date) return null;
  return range(entry.time)?.night && entry.end_date === nextDay(entry.start_date) ? entry.start_date : entry.end_date;
}

/** It is over. Only where that is known: without a stated end nothing is claimed. */
export function isOver(entry: Timed, now: Date): boolean {
  const today = todayIso(now);
  if (!entry.end_date && entry.start_date < today) return false;
  const last = lastDay(entry) ?? entry.start_date;
  const hours = range(entry.time);
  const ends = hours?.night ? nextDay(last) : last;
  return ends < today || (ends === today && hours !== null && hours.to <= clockOf(now));
}

/** Less than this is left: nobody puts the children into the car for it. */
const WORTH_GOING = 60;
const ONE_SITTING = 180;
/** What has a beginning one has to be there for. */
const SITTINGS = ["Workshops", "Theatre", "Music"];

/**
 * Too late to suggest for today; it may well be open again tomorrow. Of one day
 * without a stated end, two hours after it began: it may still be on, but nobody
 * should set out for it on our advice.
 */
export function tooLateToday(entry: Timed, now: Date): boolean {
  const hours = range(entry.time), at = clockOf(now);
  if (hours) {
    if (isOver(entry, now) || (!hours.night && hours.to - at < WORTH_GOING)) return true;
    // A workshop of two hours that has begun goes on without who comes late; a
    // Christmas village from half past four to ten does not.
    // Nor does a flea market, or an exhibition that is on every afternoon.
    const sitting = (entry.category ?? []).some((c) => SITTINGS.includes(c)) && (lastDay(entry) ?? entry.start_date) === entry.start_date;
    return sitting && !hours.night && hours.to - hours.from <= ONE_SITTING && hours.from < at;
  }
  const begins = ONLY_BEGINS.exec((entry.time ?? "").trim());
  const last = lastDay(entry);
  if (!begins || (last && last !== entry.start_date)) return false;
  return minutes(begins[1], begins[2]) + 120 <= clockOf(now);
}

/**
 * Today's date in the reader's own calendar, as YYYY-MM-DD.
 *
 * Not `toISOString().slice(0, 10)`, which is UTC: between midnight and 01:00
 * or 02:00 Luxembourg time that still returns yesterday, and every event of
 * the new day would be labelled as having started "yesterday" for the first
 * hours of its own morning.
 */
export function todayIso(now: Date = new Date()): IsoDate {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Nothing to set out for any more: over, or of today only and too late for it. */
export function isGone(entry: Timed, now: Date): boolean {
  const today = todayIso(now);
  return isOver(entry, now) || (entry.start_date === today && (lastDay(entry) ?? today) === today && tooLateToday(entry, now));
}

/** "15:00" when it began earlier today, for the event's own page. */
export function begunAt(entry: Timed, now: Date): string | null {
  const from = /^\d{1,2}:\d{2}/.exec((entry.time ?? "").trim())?.[0];
  if (!from || entry.start_date !== todayIso(now) || isOver(entry, now)) return null;
  const [h, m] = from.split(":");
  return minutes(h, m) <= clockOf(now) ? from : null;
}

const clockOfEntry = (entry: Timed) => (/^\d{1,2}:\d{2}/.exec(entry.time ?? "")?.[0] ?? "99:99").padStart(5, "0");

/**
 * By day, and within a day as it goes: nine before nineteen, then what states no
 * hour, and last what has been running for weeks. The list read 19:00, 09:30, 16:30.
 */
export function byWhen(a: Timed, b: Timed, today: IsoDate): number {
  const key = (entry: Timed) =>
    `${relevantFrom(entry.start_date, today)} ${entry.start_date < today ? 1 : 0} ${clockOfEntry(entry)}`;
  const [x, y] = [key(a), key(b)];
  return x < y ? -1 : x > y ? 1 : 0;
}

/** It can be gone to on one of these days. */
export const isWithin = (entry: Timed, from: IsoDate, to: IsoDate): boolean =>
  entry.start_date <= to && (lastDay(entry) ?? entry.start_date) >= from;
