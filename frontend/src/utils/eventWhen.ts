// When something is on, in the reader's language: "Haut · 19:00".
//
// The rule is in eventDates.ts, which imports nothing so that a test can run
// it. This is where it gets its words, once instead of on every screen.

import type { Lang } from "@/src/data/places";
import { optionLabel, WEEKDAYS } from "@/src/i18n/optionLabels";
import { t } from "@/src/i18n/strings";
import { type DatedEntry, todayIso, whenLabel } from "@/src/utils/eventDates";

export function eventWhen(entry: DatedEntry & { time?: string }, lang: Lang): string {
  return whenLabel(entry, entry.time, todayIso(), {
    today: optionLabel("Today", lang),
    tomorrow: optionLabel("Tomorrow", lang),
    until: t("runsUntil", lang),
    weekdays: WEEKDAYS[lang],
  });
}
