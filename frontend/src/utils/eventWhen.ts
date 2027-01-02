// When something is on, in the reader's language: "Haut · 19:00".
//
// The rule is in eventDates.ts, which imports nothing so that a test can run
// it. This is where it gets its words, once instead of on every screen.

import type { Lang } from "@/src/data/places";
import { dayAndMonth } from "@/src/i18n/dates";
import { optionLabel, WEEKDAYS } from "@/src/i18n/optionLabels";
import { t } from "@/src/i18n/strings";
import { type DatedEntry, firstDayOnly, todayIso, whenLabel } from "@/src/utils/eventDates";

export function eventWhen(entry: DatedEntry & { time?: string; status?: string | null }, lang: Lang): string {
  return whenLabel(entry, entry.time, todayIso(), {
    today: optionLabel("Today", lang),
    tomorrow: optionLabel("Tomorrow", lang),
    until: t("runsUntil", lang),
    weekdays: WEEKDAYS[lang],
    day: lang === "de" || lang === "lb" ? undefined : (iso) => dayAndMonth(iso, lang),
    running: t("stillOn", lang),
    since: t("sinceTime", lang),
    // Called off it is not "still on".
  }, entry.status ? undefined : new Date());
}

/** The hour, and whose it is where the thing lasts several days. */
export function timeText(entry: DatedEntry & { time?: string }, lang: Lang): string {
  if (!entry.time) return t("timeNotStated", lang);
  return firstDayOnly(entry.start_date, entry.end_date, entry.time) ? t("firstDay", lang).replace("{time}", entry.time) : entry.time;
}
