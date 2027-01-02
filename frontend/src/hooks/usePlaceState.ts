import { useApp } from "@/src/contexts/AppContext";
import { PICKS } from "@/src/data/picks";
import { SAME_PLACE } from "@/src/data/samePlaces";
import { shutForSeason } from "@/src/data/seasons";
import { useNow } from "@/src/hooks/useNow";
import { usePickHours } from "@/src/hooks/usePickHours";
import { shortDay } from "@/src/i18n/dates";
import { t } from "@/src/i18n/strings";
import { stateInWords } from "@/src/i18n/today";
import type { ApiPlace } from "@/src/utils/api";
import { dayState } from "@/src/utils/dayHours";
import { todayIso } from "@/src/utils/eventDates";
import { openLabel } from "@/src/utils/openingHours";
import { outdoorPoolInWinter } from "@/src/utils/placeLists";

/**
 * In one line what we know about a place today, the same on both screens with
 * places: one said "closed" about the pool of Wiltz and the other nothing.
 */
export function usePlaceState(): (p: ApiPlace) => string {
  const { lang } = useApp();
  const byDay = usePickHours();
  const now = useNow();
  return (p) => {
    const today = todayIso(now), shut = shutForSeason(p.id, today);
    if (shut) return shut.kind === "ended" ? t(shut.silent ? "seasonUnknown" : "seasonEnded", lang) : `${t("reopens", lang)} ${shortDay(shut.on)}`;
    const pick = PICKS.find((one) => one.id === SAME_PLACE[p.id]);
    if (pick?.reopens && today < pick.reopens) return `${t("reopens", lang)} ${shortDay(pick.reopens)}`;
    const day = pick ? dayState(byDay?.[pick.id]?.days, today, now) : null;
    if (day) return stateInWords(day, lang);
    if (pick?.bookAhead) return t("bookAhead", lang);
    if (!p.opening_hours && outdoorPoolInWinter(p, today)) return t("outdoorWinter", lang);
    return openLabel(p.kind, p.opening_hours, lang) ?? "";
  };
}
