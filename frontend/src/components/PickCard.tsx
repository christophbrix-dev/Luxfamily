/** One hand-picked place: what it is, whether it is open today, what it costs. */
import React, { useMemo, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Linking, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { PlaceActions } from "@/src/components/PlaceActions";
import { useApp } from "@/src/contexts/AppContext";
import { townIn } from "@/src/data/lbTowns";
import { pageFor } from "@/src/data/pickPages";
import { BABY, huntingTime, type PickRow, shutSoon, WHAT } from "@/src/data/picks";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { useNow } from "@/src/hooks/useNow";
import { stateInWords } from "@/src/i18n/today";
import { WEEKDAYS } from "@/src/i18n/optionLabels";
import { hoursOn } from "@/src/utils/openingHours";
import { shortDay, weekdayName } from "@/src/i18n/dates";
import { kmFromTown } from "@/src/i18n/fromTown";
import { colon } from "@/src/i18n/colon";
import { t } from "@/src/i18n/strings";
import { onAccent, type Palette, radii, shadowFor } from "@/src/theme";
import type { PickHours } from "@/src/utils/api";
import { dayState, spansInWords } from "@/src/utils/dayHours";
import { todayIso } from "@/src/utils/eventDates";
import { openMaps } from "@/src/utils/openMaps";
import { readableHours } from "@/src/utils/placeWords";

/** No door and no hours: a playground, a path, a lake. */
const ALWAYS_THERE: readonly PickRow["what"][] = ["playground", "trail", "lake", "natureParkWalk"];

/** `hours`: what OpenStreetMap has for every week. `days`: what the tourist office has for each day. */
export function PickCard({ pick, hours, days, loading = false, tomorrow: forTomorrow = false, showAccess = false, showBaby = false }: {
  pick: PickRow; hours?: string; days?: PickHours; /** The hours are on their way. */ loading?: boolean; /** They want to go tomorrow. */ tomorrow?: boolean; showAccess?: boolean; showBaby?: boolean;
}) {
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  const { lang, saved, toggleSave } = useApp();
  const router = useRouter();
  const kept = saved.includes(`pick:${pick.id}`);
  const { access } = pick;
  const url = pageFor(pick.id, lang, pick.url);
  const [more, setMore] = useState(false);
  const now = useNow();
  const today = todayIso(now), tomorrow = todayIso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  // From the hours of every week where the tourist office has none.
  const ownState = pick.closed ? null : dayState(days?.days, today, now);
  const next = days?.days[tomorrow];
  const weekly = hours && !ownState ? { [today]: hoursOn(hours, now), [tomorrow]: hoursOn(hours, new Date(`${tomorrow}T12:00:00`)) } : {};
  const state = ownState ?? (weekly[today] === undefined ? null : dayState({ [today]: weekly[today] }, today, now));
  const then = next ?? weekly[tomorrow];
  // A pool that is open on three evenings: "closed today" alone is no help.
  const ahead = pick.fewHours && !pick.closed
    ? Object.entries(days?.days ?? {}).filter(([day, spans]) => spans && day > today).sort().slice(0, 3)
      .map(([day, spans]) => `${WEEKDAYS[lang][new Date(`${day}T12:00:00`).getDay()]} ${shortDay(day).replace(/\d{4}$/, "")} ${spansInWords(spans)}`) : [];
  const soon = shutSoon(pick, today);
  // Written down for the very day, it beats what is usual on that weekday.
  const shutLines = pick.closed || (forTomorrow ? then !== undefined : state) ? [] : [
    soon.today && !forTomorrow ? t(soon.today === "date" ? "shutToday" : "shutTodayUsually", lang) : null,
    soon.tomorrow ? t(soon.tomorrow === "date" ? "shutTomorrow" : "shutTomorrowUsually", lang) : null,
  ].filter((line) => line !== null);
  return (
    <View style={styles.card} testID={`pick-${pick.id}`}>
      <View style={styles.cardTop}>
        <Text style={styles.sign}>{pick.sign}</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{pick.name}</Text>
          <Text style={styles.what}>{WHAT[pick.what][lang]}</Text>
          {showBaby && pick.baby ? pick.baby.says.map((fact) => (
            <Text key={fact} style={styles.fact} testID={`pick-baby-${pick.id}-${fact}`}>✓ {BABY[fact][lang]}</Text>
          )) : null}
          <Text style={styles.meta}>
            {[townIn(lang, pick.town), pick.distanceKm !== undefined ? `${pick.village ? "≈ " : ""}${pick.distanceKm.toFixed(0)} km` : null]
              .filter(Boolean).join(" · ")}
          </Text>
          {pick.fromHome && pick.fromHome.km >= 1.5 ? (
            <Text style={styles.meta} testID={`pick-far-${pick.id}`}>
              {kmFromTown(pick.fromHome, lang, "fromCanton")}
            </Text>
          ) : null}
          {pick.walk ? (
            <Text style={styles.meta} testID={`pick-walk-${pick.id}`}>
              🥾 {[`${String(pick.walk.km).replace(".", lang === "en" ? "." : ",")} km`, pick.walk.hard ? t(pick.walk.hard === "easy" ? "walkEasy" : "walkMedium", lang) : null].filter(Boolean).join(" · ")}
            </Text>
          ) : null}
          {pick.walk ? <Text style={styles.meta}>{t("pushchairUnknown", lang)}</Text> : null}
          {pick.what === "trail" && huntingTime(today) ? <Text style={styles.warn} testID={`pick-hunt-${pick.id}`}>{t("huntingTime", lang)}</Text> : null}
          {forTomorrow && then !== undefined && !pick.closed ? (
            <Text style={[styles.today, then !== "" && styles.open]} testID={`pick-tomorrow-${pick.id}`}>
              {then ? t("tomorrowOpen", lang).replace("{time}", spansInWords(then)) : t("shutTomorrow", lang)}
            </Text>
          ) : null}
          {state && !forTomorrow ? (
            <View testID={`pick-today-${pick.id}`}>
              <Text style={[styles.today, state.kind === "open" && !state.soon && styles.open]}>
                {stateInWords(state, lang)}
              </Text>
              {then !== undefined ? (
                <Text style={styles.meta}>{then ? t("tomorrowHours", lang).replace("{time}", spansInWords(then)) : t("shutTomorrow", lang)}</Text>
              ) : null}
            </View>
          ) : null}
          {ahead.length ? <Text style={styles.meta} testID={`pick-next-${pick.id}`}>{t("nextOpen", lang).replace("{days}", ahead.join(" · "))}</Text> : null}
          {ownState ? (
            <Text style={styles.source}>
                {t("hoursReadAt", lang).replace("{source}", (days?.source_url ?? "").split("/")[2]?.replace("www.", "") ?? "").replace("{day}", shortDay((days?.read_at ?? today).slice(0, 10)))}
              </Text>
          ) : null}
          {hours && !ownState ? (
            <Text style={styles.meta} testID={`pick-hours-${pick.id}`}>
              🕒 {readableHours(hours, lang)}{"\n"}{t("hoursFromOsm", lang)}
            </Text>
          ) : null}
          {(forTomorrow ? then === undefined : !state) && !hours && !pick.closed && !shutLines.length && !pick.setDates && !pick.callFirst && !pick.bookAhead && !ALWAYS_THERE.includes(pick.what) ? (
            <Text style={styles.meta}>{t(loading ? "loadingHours" : forTomorrow ? "hoursUnknownTomorrow" : "hoursUnknown", lang)}</Text>
          ) : null}
          {pick.price ? (
            <Text style={styles.meta} testID={`pick-price-${pick.id}`}>
              💶 {t("priceRead", lang).replace("{price}", [
                `${t("childrenOnly", lang)} ${pick.price.child.map(([ages, cost]) => `${ages ? `${ages}${colon(lang)}` : ""}${cost === "0" ? t("freeOfCharge", lang) : `${cost} €`}`).join(", ")}`,
                pick.price.adult ? `${t("adultsPay", lang)} ${pick.price.adult} €` : null,
                pick.price.along ? `${t("adultsWith", lang)} ${pick.price.along} €` : null,
                pick.price.hours ? `${pick.price.hours} h` : null,
                pick.price.longer ? t(pick.price.longer, lang) : null,
              ].filter(Boolean).join(" · ")).replace("{day}", shortDay(pick.price.read))}
            </Text>
          ) : null}
          {!pick.price && !ALWAYS_THERE.includes(pick.what) && !pick.baby?.says.includes("freeNoSignUp") ? (
            <Text style={styles.meta}>{t("priceNotStated", lang)}</Text>
          ) : null}
          {pick.closed && pick.reopens ? (
            <Text style={styles.warn}>{t("reopens", lang)} {shortDay(pick.reopens)}</Text>
          ) : null}
          {shutLines.map((line) => <Text key={line} style={styles.warn} testID={`pick-shut-${pick.id}`}>{line}</Text>)}
          {pick.shut && !pick.closed && !state ? (
            <Text style={styles.meta}>
              {t("shutOn", lang)} {pick.shut.map((weekday) => weekdayName(weekday, lang)).join(", ")}
            </Text>
          ) : null}
          {pick.fewHours ? <Text style={styles.meta}>{t("fewHours", lang)}</Text> : null}
          {pick.bookAhead ? <Text style={styles.warn}>{t("bookAhead", lang)}</Text> : null}
          {pick.setDates ? <Text style={styles.warn}>{t("setDates", lang)}</Text> : null}
          {pick.callFirst ? <Text style={styles.warn}>{t("callFirst", lang)}</Text> : null}
        </View>
        <View style={styles.corner}>
          <TouchableOpacity
            style={styles.icon}
            onPress={() => toggleSave(`pick:${pick.id}`)}
            accessibilityRole="button"
            accessibilityLabel={`${t(kept ? "unsave" : "save", lang)}${colon(lang)}${pick.name}`}
            testID={`pick-save-${pick.id}`}
          >
            <Ionicons name={kept ? "heart" : "heart-outline"} size={22} color={kept ? palette.red : palette.textSecondary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.icon}
            onPress={() => setMore((on) => !on)}
            accessibilityRole="button"
            accessibilityLabel={`${t("moreFor", lang)}${colon(lang)}${pick.name}`}
            aria-expanded={more}
            testID={`pick-more-${pick.id}`}
          >
            <Ionicons name={more ? "chevron-up" : "ellipsis-horizontal"} size={22} color={palette.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>
      <View style={styles.actions}>
        {url ? (
          <TouchableOpacity
            style={[styles.btn, styles.btnMain]}
            onPress={() => void Linking.openURL(url).catch(() => {})}
            accessibilityRole="link"
            accessibilityLabel={`${t("website", lang)}${colon(lang)}${pick.name}, ${pick.town}`}
            testID={`pick-web-${pick.id}`}
          >
            <Text style={styles.btnMainTxt}>{t("website", lang)}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={styles.btn}
          onPress={() => openMaps(pick.lat ?? 0, pick.lng ?? 0, pick.name, pick.address)}
          accessibilityRole="link"
          accessibilityLabel={`${t("openInMaps", lang)}${colon(lang)}${pick.name}, ${pick.town}`}
          testID={`pick-map-${pick.id}`}
        >
          <Text style={styles.btnTxt}>{t("openInMaps", lang)}</Text>
        </TouchableOpacity>
        {showBaby ? pick.baby?.sources.filter((source) => source !== url).map((source, index, all) => (
          <TouchableOpacity
            key={source}
            style={styles.btn}
            onPress={() => void Linking.openURL(source).catch(() => {})}
            accessibilityRole="link"
            accessibilityLabel={`${t("babySource", lang)}${all.length > 1 ? ` ${index + 1}` : ""}${colon(lang)}${pick.name}, ${pick.town}`}
            testID={`pick-source-${pick.id}-${index}`}
          >
            <Text style={styles.btnTxt}>{t("babySource", lang)}{all.length > 1 ? ` ${index + 1}` : ""}</Text>
          </TouchableOpacity>
        )) : null}
        {showAccess && access ? (
          <TouchableOpacity
            style={styles.btn}
            onPress={() => void Linking.openURL(access).catch(() => {})}
            accessibilityRole="link"
            accessibilityLabel={`${t("accessSource", lang)}${colon(lang)}${pick.name}, ${pick.town}`}
            testID={`pick-access-${pick.id}`}
          >
            <Text style={styles.btnTxt}>♿ {t("accessSource", lang)}</Text>
          </TouchableOpacity>
        ) : null}
        {pick.events ? (
          <TouchableOpacity
            style={styles.btn}
            onPress={() => router.push({ pathname: "/(tabs)/explore", params: { q: pick.events, at: String(Date.now()) } })}
            accessibilityRole="link"
            accessibilityLabel={`${t("eventsThere", lang)}${colon(lang)}${pick.name}`}
            testID={`pick-events-${pick.id}`}
          >
            <Text style={styles.btnTxt}>{t("eventsThere", lang)}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {more ? <PlaceActions id={`pick:${pick.id}`} name={pick.name} where={townIn(lang, pick.town)} url={url} /> : null}
    </View>
  );
}

const makeStyles = (palette: Palette, shadow: ReturnType<typeof shadowFor>, mode: "light" | "dark") =>
  StyleSheet.create({
    card: { padding: 16, gap: 12, borderRadius: radii.lg, backgroundColor: palette.surface, ...shadow.card },
    cardTop: { flexDirection: "row", gap: 12 },
    sign: { fontSize: 28 },
    name: { fontSize: 17, fontWeight: "700", color: palette.textPrimary },
    what: { fontSize: 14, lineHeight: 20, color: palette.textPrimary, marginTop: 2 },
    fact: { fontSize: 15, lineHeight: 21, fontWeight: "600", color: palette.primaryDark, marginTop: 2 },
    meta: { fontSize: 14, color: palette.textSecondary, marginTop: 2 },
    warn: { fontSize: 14, fontWeight: "700", color: palette.textPrimary, marginTop: 4 },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    btn: {
      minHeight: 44, paddingHorizontal: 16, justifyContent: "center",
      borderRadius: 999, borderWidth: 1, borderColor: palette.border,
    },
    btnTxt: { fontSize: 14, fontWeight: "700", color: palette.textPrimary },
    btnMain: { backgroundColor: palette.primary, borderColor: palette.primary },
    btnMainTxt: { fontSize: 14, fontWeight: "700", color: onAccent(mode) },
    corner: { marginTop: -8, marginRight: -8 },
    icon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    today: { fontSize: 16, fontWeight: "800", color: palette.textPrimary, marginTop: 6 },
    open: { color: palette.primaryDark },
    source: { fontSize: 12, lineHeight: 17, color: palette.textSecondary, marginTop: 2 },
  });
