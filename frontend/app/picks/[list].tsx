/** One of the hand-picked lists: rain, sun, wheelchair, calmer, with a baby. */
import { Ionicons } from "@expo/vector-icons";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { PICK_LABELS } from "@/src/components/PickTiles";
import { LocationNote } from "@/src/components/LocationNote";
import { useApp } from "@/src/contexts/AppContext";
import { homeCantons } from "@/src/utils/cantons";
import { BABY, isPickList, PICK_SIGNS, type PickList, type PickRow, picksFor, huntingTime, shutSoon, WHAT } from "@/src/data/picks";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { distanceKm, useUserLocation } from "@/src/hooks/useUserLocation";
import { townIn } from "@/src/data/lbTowns";
import { kmFromTown } from "@/src/i18n/fromTown";
import { weekdayName } from "@/src/i18n/dates";
import { t } from "@/src/i18n/strings";
import { onAccent, type Palette, radii, shadowFor } from "@/src/theme";
import { todayIso } from "@/src/utils/eventDates";
import { api } from "@/src/utils/api";
import { openMaps } from "@/src/utils/openMaps";
import { readableHours } from "@/src/utils/placeWords";

/** What the reader has to know before trusting the list. */
const NOTES: Partial<Record<PickList, string>> = { wheelchair: "wheelchairNote", calm: "calmNote", baby: "babyNote" };

/** "20.3.2027", the same in every language the app speaks. */
const day = (iso: string) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}.${iso.slice(0, 4)}`;

export default function Picks() {
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  const router = useRouter();
  const { lang, userProfile } = useApp();
  const params = useLocalSearchParams<{ list: string }>();
  const list: PickList = isPickList(params.list) ? params.list : "rain";
  const { coords, status, request } = useUserLocation();
  const home = useMemo(() => homeCantons(userProfile.preferredCantons), [userProfile.preferredCantons]);
  const rows = useMemo(() => picksFor(list, todayIso(), coords, distanceKm, home), [list, coords, home]);
  // Hours are looked up each time, never written down here. If that fails the
  // list is what it was before: places, and the advice to check.
  const [hours, setHours] = useState<Record<string, string>>({});
  const wanted = rows.map((p) => p.osm).filter(Boolean).join(" ");
  useEffect(() => {
    if (!wanted) return;
    let here = true;
    api.osmPlaces({ ids: wanted.split(" ") })
      .then((places) => here && setHours(Object.fromEntries(places.map((p) => [p.id, p.opening_hours ?? ""]))))
      .catch(() => {});
    return () => { here = false; };
  }, [wanted]);
  const note = NOTES[list];
  // An old or mistyped link: the start page, not the rain list under a wrong name.
  if (!isPickList(params.list)) return <Redirect href="/(tabs)/home" />;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/home"))}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel={t("back", lang)}
          testID="picks-back"
        >
          <Ionicons name="chevron-back" size={22} color={palette.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>{PICK_SIGNS[list]} {t(PICK_LABELS[list], lang)}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {note ? <Text style={styles.note}>{t(note, lang)}</Text> : null}
        <Text style={styles.note}>{t("checkOpen", lang)}</Text>
        {!coords && status !== "denied" ? (
          <TouchableOpacity style={styles.near} onPress={() => void request()} testID="picks-near-me">
            <Ionicons name="locate" size={18} color={palette.primaryDark} />
            <Text style={styles.nearTxt}>{t("enableLocation", lang)}</Text>
          </TouchableOpacity>
        ) : null}
        {/* Sorted from their canton, it would be wrong to say it cannot be sorted. */}
        {home.length && status === "denied" ? null : <LocationNote />}
        {rows.map((p) => <PickCard key={p.id} pick={p} hours={p.closed ? "" : hours[p.osm ?? ""]} showAccess={list === "wheelchair"} showBaby={list === "baby"} />)}
      </ScrollView>
    </SafeAreaView>
  );
}

function PickCard({ pick, hours, showAccess, showBaby }: { pick: PickRow; hours?: string; showAccess: boolean; showBaby: boolean }) {
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  const { lang } = useApp();
  const { url, access } = pick;
  const soon = shutSoon(pick, todayIso());
  const shutLines = pick.closed ? [] : [
    soon.today ? t(soon.today === "date" ? "shutToday" : "shutTodayUsually", lang) : null,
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
          {pick.what === "trail" && huntingTime(todayIso()) ? <Text style={styles.warn} testID={`pick-hunt-${pick.id}`}>{t("huntingTime", lang)}</Text> : null}
          {hours ? (
            <Text style={styles.meta} testID={`pick-hours-${pick.id}`}>
              🕒 {readableHours(hours, lang)}{"\n"}{t("hoursFromOsm", lang)}
            </Text>
          ) : null}
          {pick.closed && pick.reopens ? (
            <Text style={styles.warn}>{t("reopens", lang)} {day(pick.reopens)}</Text>
          ) : null}
          {shutLines.map((line) => <Text key={line} style={styles.warn} testID={`pick-shut-${pick.id}`}>{line}</Text>)}
          {pick.shut && !pick.closed ? (
            <Text style={styles.meta}>
              {t("shutOn", lang)} {pick.shut.map((weekday) => weekdayName(weekday, lang)).join(", ")}
            </Text>
          ) : null}
          {pick.bookAhead ? <Text style={styles.warn}>{t("bookAhead", lang)}</Text> : null}
          {pick.setDates ? <Text style={styles.warn}>{t("setDates", lang)}</Text> : null}
          {pick.callFirst ? <Text style={styles.warn}>{t("callFirst", lang)}</Text> : null}
        </View>
      </View>
      <View style={styles.actions}>
        {url ? (
          <TouchableOpacity
            style={[styles.btn, styles.btnMain]}
            onPress={() => void Linking.openURL(url).catch(() => {})}
            accessibilityRole="link"
            accessibilityLabel={`${t("website", lang)}: ${pick.name}, ${pick.town}`}
            testID={`pick-web-${pick.id}`}
          >
            <Text style={styles.btnMainTxt}>{t("website", lang)}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={styles.btn}
          onPress={() => openMaps(pick.lat ?? 0, pick.lng ?? 0, pick.name, pick.address)}
          accessibilityRole="link"
          accessibilityLabel={`${t("openInMaps", lang)}: ${pick.name}, ${pick.town}`}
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
            accessibilityLabel={`${t("babySource", lang)}${all.length > 1 ? ` ${index + 1}` : ""}: ${pick.name}, ${pick.town}`}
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
            accessibilityLabel={`${t("accessSource", lang)}: ${pick.name}, ${pick.town}`}
            testID={`pick-access-${pick.id}`}
          >
            <Text style={styles.btnTxt}>♿ {t("accessSource", lang)}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

const makeStyles = (palette: Palette, shadow: ReturnType<typeof shadowFor>, mode: "light" | "dark") =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: palette.background },
    header: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
    back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    title: { flex: 1, fontSize: 24, fontWeight: "800", color: palette.textPrimary },
    body: { paddingHorizontal: 20, paddingBottom: 32, gap: 12 },
    note: { fontSize: 14, lineHeight: 20, color: palette.textSecondary },
    near: {
      flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
      minHeight: 48, borderRadius: radii.md, backgroundColor: palette.primaryLight,
    },
    nearTxt: { fontSize: 14, fontWeight: "700", color: palette.primaryDark },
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
  });
