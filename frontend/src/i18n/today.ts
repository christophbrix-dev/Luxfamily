import type { Lang } from "@/src/data/places";
import { t } from "@/src/i18n/strings";
import type { DayState } from "@/src/utils/dayHours";

/** "Open now, until 20:00", the same words on every screen. */
export const stateInWords = (state: DayState, lang: Lang): string =>
  state.kind === "open" ? t(state.soon ? "closesSoon" : "openUntil", lang).replace("{time}", state.until)
    : state.kind === "later" ? t("opensAt", lang).replace("{time}", state.from)
    : t(state.kind === "over" ? "overToday" : "shutToday", lang);
