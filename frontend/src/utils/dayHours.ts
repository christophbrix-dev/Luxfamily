// "Open now, until 20:00", from hours that are written down for each day.
//
// No imports, so scripts/test-day-hours.mjs can run it under plain node.

export type DayState =
  | { kind: "open"; until: string; /** Within the hour: nobody gets there in time. */ soon?: true }
  | { kind: "later"; from: string }
  | { kind: "over" }
  | { kind: "shut" };

const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));

/** "10:00-20:00,21:00-01:00" as pairs; a span past midnight ends the next day. */
const spans = (hours: string) => hours.split(",").filter(Boolean).map((span) => {
  const [from, to] = span.split("-");
  return { from, to, begins: minutes(from), ends: minutes(to) <= minutes(from) ? minutes(to) + 1440 : minutes(to) };
});

/** Less than this is left: a green "open" would send a family to a closed door. */
const SOON = 60;

/** How it is at this moment. Null where nobody wrote the day down. */
export function dayState(days: Readonly<Record<string, string>> | undefined, today: string, now: Date): DayState | null {
  const at = now.getHours() * 60 + now.getMinutes();
  // At half past twelve at night it is the evening before that is still open.
  const before = new Date(Date.parse(`${today}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const hours = days?.[today];
  const late = spans(days?.[before] ?? "").find((s) => s.ends > 1440 && at < s.ends - 1440);
  const open = (until: string, left: number): DayState => (left < SOON && hours !== "00:00-00:00" ? { kind: "open", until, soon: true } : { kind: "open", until });
  if (late) return open(late.to, late.ends - 1440 - at);
  if (hours === undefined) return null;
  const all = spans(hours);
  if (!all.length) return { kind: "shut" };
  const on = all.find((s) => s.begins <= at && at < s.ends);
  if (on) return open(on.to, on.ends - at);
  const next = all.find((s) => s.begins > at);
  return next ? { kind: "later", from: next.from } : { kind: "over" };
}

/** "10:00–20:00", "12:15–13:45, 16:00–21:00". */
export const spansInWords = (hours: string): string => spans(hours).map((s) => `${s.from}–${s.to}`).join(", ");
