/** One of the hand-picked lists: rain, sun, wheelchair, calmer, with a baby. */
import { Ionicons } from "@expo/vector-icons";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { PICK_LABELS } from "@/src/components/PickTiles";
import { PickCard } from "@/src/components/PickCard";
import { OfflineNote } from "@/src/components/OfflineNote";
import { LocationNote } from "@/src/components/LocationNote";
import { useApp } from "@/src/contexts/AppContext";
import { homeCantons } from "@/src/utils/cantons";
import { isPickList, PICK_SIGNS, PICKS, type PickList, picksFor } from "@/src/data/picks";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { distanceKm, useUserLocation } from "@/src/hooks/useUserLocation";
import { t } from "@/src/i18n/strings";
import { onAccent, type Palette, radii, shadowFor } from "@/src/theme";
import { useNow } from "@/src/hooks/useNow";
import { usePickHours } from "@/src/hooks/usePickHours";
import { optionLabel } from "@/src/i18n/optionLabels";
import { dayState } from "@/src/utils/dayHours";
import { darkTonight } from "@/src/utils/daylight";
import { hoursOn } from "@/src/utils/openingHours";
import { todayIso } from "@/src/utils/eventDates";
import { api } from "@/src/utils/api";

/** What the reader has to know before trusting the list. */
const NOTES: Partial<Record<PickList, string>> = { wheelchair: "wheelchairNote", calm: "calmNote", baby: "babyNote" };

export default function Picks() {
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  const router = useRouter();
  const { lang, userProfile } = useApp();
  const params = useLocalSearchParams<{ list: string }>();
  const list: PickList = isPickList(params.list) ? params.list : "rain";
  const { coords, status, request } = useUserLocation();
  const home = useMemo(() => homeCantons(userProfile.preferredCantons), [userProfile.preferredCantons]);
  const now = useNow();
  const byDay = usePickHours();
  // In the evening the same question is about tomorrow: MIGO, three kilometres
  // away and open from ten, stood last but one because it had just closed.
  const [chosen, setChosen] = useState<"Today" | "Tomorrow" | null>(null);
  const dark = list === "sun" && darkTonight(now);
  const tomorrow = (chosen ?? (dark ? "Tomorrow" : "Today")) === "Tomorrow";
  // Hours are looked up each time, never written down here. If that fails the
  // list is what it was before: places, and the advice to check.
  const [hours, setHours] = useState<Record<string, string>>({});
  const wanted = PICKS.filter((p) => p.lists.includes(list)).map((p) => p.osm).filter(Boolean).join(" ");
  useEffect(() => {
    if (!wanted) return;
    let here = true;
    api.osmPlaces({ ids: wanted.split(" ") })
      .then((places) => here && setHours(Object.fromEntries(places.map((p) => [p.id, p.opening_hours ?? ""]))))
      .catch(() => {});
    return () => { here = false; };
  }, [wanted]);
  const rows = useMemo(() => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (tomorrow ? 1 : 0));
    const iso = todayIso(day);
    return picksFor(list, iso, coords, distanceKm, home, (p) => {
      const osm = hoursOn(hours[p.osm ?? ""], day);
      const days = byDay?.[p.id]?.days ?? (osm === undefined ? undefined : { [iso]: osm });
      if (tomorrow) return days?.[iso] === undefined ? null : days[iso] ? "open" : "shut";
      const state = dayState(days, iso, now);
      return !state ? null : state.kind === "open" ? (state.soon ? "soon" : "open") : state.kind === "later" ? "later" : "shut";
    });
  }, [list, coords, home, byDay, hours, now, tomorrow]);
  const [askedNear, setAskedNear] = useState(false);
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
        <View style={styles.days} accessibilityRole="radiogroup">
          {(["Today", "Tomorrow"] as const).map((day) => {
            const on = (day === "Tomorrow") === tomorrow;
            return (
              <TouchableOpacity
                key={day} style={[styles.day, on && styles.dayOn]} onPress={() => setChosen(day)}
                accessibilityRole="radio" aria-checked={on} testID={`picks-${day.toLowerCase()}`}
              >
                <Text style={[styles.dayTxt, on && styles.dayTxtOn]}>{optionLabel(day, lang)}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {dark ? <Text style={styles.note} testID="picks-dark">{t(tomorrow ? "darkNow" : "darkToday", lang)}</Text> : null}
        <Text style={styles.note}>{t("checkOpen", lang)}</Text>
        {!coords && status !== "denied" ? (
          <TouchableOpacity style={styles.near} onPress={() => { setAskedNear(true); void request(); }} testID="picks-near-me">
            <Ionicons name="locate" size={18} color={palette.primaryDark} />
            <Text style={styles.nearTxt}>{t("enableLocation", lang)}</Text>
          </TouchableOpacity>
        ) : null}
        {/* Sorted from their canton it needs no excuse, unless they pressed the button. */}
        {home.length && !askedNear ? null : <LocationNote from={home[0]?.canton} />}
        <OfflineNote />
        {rows.map((p) => <PickCard key={p.id} pick={p} tomorrow={tomorrow} hours={p.closed ? "" : hours[p.osm ?? ""]} days={byDay?.[p.id]} loading={byDay === null} showAccess={list === "wheelchair"} showBaby={list === "baby"} />)}
      </ScrollView>
    </SafeAreaView>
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
    days: { flexDirection: "row", gap: 8 },
    day: {
      flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center",
      borderRadius: radii.md, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface,
    },
    dayOn: { backgroundColor: palette.primary, borderColor: palette.primary },
    dayTxt: { fontSize: 15, fontWeight: "700", color: palette.textPrimary },
    dayTxtOn: { color: onAccent(mode) },
    near: {
      flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
      minHeight: 48, borderRadius: radii.md, backgroundColor: palette.primaryLight,
    },
    nearTxt: { fontSize: 14, fontWeight: "700", color: palette.primaryDark },
  });
