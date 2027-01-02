// "Friday at ten" is no suggestion for a child of six: it is at school then.
//
// The holidays are the ministry's, read on 2 January 2027 at
// https://men.public.lu/fr/vacances-scolaires.html. After the last one nothing
// is claimed until somebody adds the next year.
//
// No imports, so scripts/test-daylight.mjs can run it under plain node.

const HOLIDAYS: readonly (readonly [from: string, to: string])[] = [
  ["2026-10-31", "2026-11-08"], ["2026-12-19", "2027-01-03"], ["2027-02-06", "2027-02-14"], ["2027-03-27", "2027-04-11"],
  ["2027-05-29", "2027-06-06"], ["2027-07-16", "2027-09-14"], ["2027-10-30", "2027-11-07"], ["2027-12-18", "2028-01-02"],
  ["2028-02-12", "2028-02-20"], ["2028-04-01", "2028-04-16"], ["2028-05-27", "2028-06-04"], ["2028-07-14", "2028-09-14"],
];
/** Public holidays on a weekday in term time, and Saint Nicholas for the primary schools. */
const FREE = ["2027-05-06", "2027-05-17", "2027-06-23", "2027-12-06", "2028-04-17", "2028-05-01", "2028-05-09", "2028-05-25", "2028-06-05", "2028-06-23"];
const FIRST = "2026-09-15", LAST = "2028-09-14";
/** School is compulsory from four on; the two-year-olds in the précoce may stay at home. */
const AT_SCHOOL = [4, 17] as const;

/** A school day whose morning is taken. Afternoons differ from commune to commune. */
function isSchoolMorning(iso: string, time: string | undefined): boolean {
  const hour = /^(\d{1,2}):\d{2}/.exec((time ?? "").trim());
  if (!hour || Number(hour[1]) < 7 || Number(hour[1]) >= 12 || iso < FIRST || iso > LAST) return false;
  const day = new Date(`${iso}T12:00:00`);
  return day.getDay() >= 1 && day.getDay() <= 5 && !FREE.includes(iso) && !HOLIDAYS.some(([from, to]) => iso >= from && iso <= to);
}

/** One of the children it would suit sits in class then. */
export function duringSchool(
  event: { startDate?: string; endDate?: string | null; time?: string; ageStated?: boolean; ageMin: number; ageMax: number },
  ages: readonly (readonly [number, number])[],
): boolean {
  if (!event.startDate || (event.endDate && event.endDate > event.startDate) || !isSchoolMorning(event.startDate, event.time)) return false;
  return ages.some(([from, to]) => to >= AT_SCHOOL[0] && from <= AT_SCHOOL[1]
    && (!event.ageStated || (event.ageMin <= to && event.ageMax >= Math.max(from, AT_SCHOOL[0]))));
}
