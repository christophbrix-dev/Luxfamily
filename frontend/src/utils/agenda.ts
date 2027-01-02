// Which events the calendar shows, and under which day.
//
// On 30 December "this month" was two days long, January could not be chosen,
// an exhibition running since autumn was missing from every weekend, and a day
// listed seven in the evening above nine in the morning.
//
// No imports, so scripts/test-agenda.mjs runs this directly.

export type Dated = { startDate?: string; endDate?: string | null; time?: string };
export type Span = { from: string; to: string };

const pad = (n: number) => String(n).padStart(2, "0");
const parts = (iso: string) => iso.split("-").map(Number) as [number, number, number];
/** Counted in UTC, so that no clock change moves a day. */
const plusDays = (iso: string, days: number) => {
  const [y, m, d] = parts(iso);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

/** Up to this many days an event is listed under each of them. */
const MANY_DAYS = 3;

/** Saturday and Sunday ahead; on a Sunday, that day alone. */
export function weekendSpan(today: string): Span {
  const [y, m, d] = parts(today);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  if (day === 0) return { from: today, to: today };
  const saturday = plusDays(today, 6 - day);
  return { from: saturday, to: plusDays(saturday, 1) };
}

/** Saturday and Sunday of the week after that. */
export function nextWeekendSpan(today: string): Span {
  const { from } = weekendSpan(today);
  const [y, m, d] = parts(from);
  const saturday = plusDays(from, new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0 ? 6 : 7);
  return { from: saturday, to: plusDays(saturday, 1) };
}

export function tomorrowSpan(today: string): Span {
  return { from: plusDays(today, 1), to: plusDays(today, 1) };
}

export function weekSpan(today: string): Span {
  return { from: today, to: plusDays(today, 6) };
}

/** This month from today on, or one of the next ones from its first day. */
export function monthSpan(today: string, ahead: number): Span & { year: number; month: number } {
  const [y, m] = parts(today);
  const first = new Date(Date.UTC(y, m - 1 + ahead, 1));
  const year = first.getUTCFullYear(), month = first.getUTCMonth();
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const from = `${year}-${pad(month + 1)}-01`;
  return { from: from < today ? today : from, to: `${year}-${pad(month + 1)}-${pad(last)}`, year, month };
}

/** Nine before nineteen; an event without a time after those that have one. */
function byTime(a: Dated, b: Dated): number {
  const at = (p: Dated) => /^(\d{1,2}):(\d{2})/.exec(p.time ?? "");
  const [x, y] = [at(a), at(b)];
  if (!x || !y) return Number(!x) - Number(!y);
  return Number(x[1]) * 60 + Number(x[2]) - Number(y[1]) * 60 - Number(y[2]);
}

/** "21:00 - 03:00" from the 31st to the 1st is one night, and not a second day. */
function lastDate(p: Dated): string | null | undefined {
  const hours = /^(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})$/.exec((p.time ?? "").trim());
  const night = hours && Number(hours[3]) * 60 + Number(hours[4]) <= Number(hours[1]) * 60 + Number(hours[2]);
  return night && p.startDate && p.endDate === plusDays(p.startDate, 1) ? p.startDate : p.endDate;
}

/**
 * What begins inside the span, by day, and apart from it what is on already.
 * Only with a stated end: without one nobody knows. An exhibition that opens in
 * three weeks is not "still on" in the month after; there it stands under the
 * first day of the span, like everything else one can go to that day.
 */
export function agenda<T extends Dated>(all: readonly T[], span: Span, today: string): { days: [string, T[]][]; running: T[] } {
  const days = new Map<string, T[]>();
  const running: T[] = [];
  for (const entry of all) {
    if (!entry.startDate) continue;
    const p = { ...entry, startDate: entry.startDate, endDate: lastDate(entry) };
    if (p.startDate < span.from) {
      if (!p.endDate || p.endDate < span.from) continue;
      if (p.startDate <= today && p.endDate > plusDays(p.startDate, MANY_DAYS - 1)) running.push(entry);
      else {
        const short = p.endDate <= plusDays(p.startDate, MANY_DAYS - 1);
        for (let day = span.from; day <= (short && p.endDate < span.to ? p.endDate : short ? span.to : span.from); day = plusDays(day, 1)) {
          days.set(day, [...(days.get(day) ?? []), entry]);
        }
      }
    } else if (p.startDate <= span.to) {
      // A tournament on Saturday and Sunday is on both. What runs for weeks
      // stands under its first day only, or it would fill every day.
      const last = p.endDate && p.endDate <= plusDays(p.startDate, MANY_DAYS - 1) ? p.endDate : p.startDate;
      for (let day = p.startDate; day <= last && day <= span.to; day = plusDays(day, 1)) {
        days.set(day, [...(days.get(day) ?? []), entry]);
      }
    }
  }
  return {
    days: [...days.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, items]) => [day, items.sort(byTime)]),
    running: running.sort((a, b) => ((a.endDate as string) < (b.endDate as string) ? -1 : 1)),
  };
}
