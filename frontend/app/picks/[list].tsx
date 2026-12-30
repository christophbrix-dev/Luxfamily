/** One of the hand-picked lists: rain, sun, wheelchair, calmer. */
import { Ionicons } from "@expo/vector-icons";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo } from "react";
import { Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { PICK_LABELS } from "@/src/components/PickTiles";
import { LocationNote } from "@/src/components/LocationNote";
import { useApp } from "@/src/contexts/AppContext";
import { homePoints } from "@/src/utils/cantons";
import { isPickList, PICK_SIGNS, type PickList, type PickRow, picksFor, WHAT } from "@/src/data/picks";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { distanceKm, useUserLocation } from "@/src/hooks/useUserLocation";
import { t } from "@/src/i18n/strings";
import { onAccent, type Palette, radii, shadowFor } from "@/src/theme";
import { todayIso } from "@/src/utils/eventDates";
import { openMaps } from "@/src/utils/openMaps";

/** What the reader has to know before trusting the list. */
const NOTES: Partial<Record<PickList, string>> = { wheelchair: "wheelchairNote", calm: "calmNote" };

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
  const rows = useMemo(() => picksFor(list, todayIso(), coords, distanceKm, homePoints(userProfile.preferredCantons)),
    [list, coords, userProfile.preferredCantons]);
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
        <LocationNote />
        {rows.map((p) => <PickCard key={p.id} pick={p} showAccess={list === "wheelchair"} />)}
      </ScrollView>
    </SafeAreaView>
  );
}

function PickCard({ pick, showAccess }: { pick: PickRow; showAccess: boolean }) {
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  const { lang } = useApp();
  const { url, access } = pick;
  return (
    <View style={styles.card} testID={`pick-${pick.id}`}>
      <View style={styles.cardTop}>
        <Text style={styles.sign}>{pick.sign}</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{pick.name}</Text>
          <Text style={styles.what}>{WHAT[pick.what][lang]}</Text>
          <Text style={styles.meta}>
            {[pick.town, pick.distanceKm !== undefined ? `${pick.distanceKm.toFixed(0)} km` : null]
              .filter(Boolean).join(" · ")}
          </Text>
          {pick.closed && pick.reopens ? (
            <Text style={styles.warn}>{t("reopens", lang)} {day(pick.reopens)}</Text>
          ) : null}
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
