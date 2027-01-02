import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppCard } from "@/src/components/AppCard";
import { PickCard } from "@/src/components/PickCard";
import { PlaceRow } from "@/src/components/PlaceRow";
import { asRow, PICKS } from "@/src/data/picks";
import { distanceKm, useUserLocation } from "@/src/hooks/useUserLocation";
import { homeCantons } from "@/src/utils/cantons";
import { usePickHours } from "@/src/hooks/usePickHours";
import { api, type ApiPlace, type PlacesMeta } from "@/src/utils/api";
import { todayIso } from "@/src/utils/eventDates";
import { OfflineNote } from "@/src/components/OfflineNote";
import { LoadFailed } from "@/src/components/LoadFailed";
import { useApp } from "@/src/contexts/AppContext";
import { usePlaces } from "@/src/hooks/useLivePlaces";
import { detailHref } from "@/src/utils/toPlace";
import { t } from "@/src/i18n/strings";
import { type Palette, shadowFor } from "@/src/theme";
import { useAppPalette } from "@/src/hooks/useAppPalette";

export default function Saved() {
  const { palette, shadow } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow), [palette, shadow]);
  const router = useRouter();
  const { lang, saved, userProfile } = useApp();
  const { coords } = useUserLocation();
  const homes = useMemo(() => homeCantons(userProfile.preferredCantons), [userProfile.preferredCantons]);
  const { places, loading, error, refresh } = usePlaces();
  // There were three tabs here. Only events can be saved, so two of them were
  // always empty — and one of those was the tab the screen opened on: a saved
  // concert looked lost.
  const filtered = useMemo(
    () => (places ?? []).filter((p) => saved.includes(p.sourceId ?? String(p.id))),
    [places, saved],
  );

  // Places are kept in the same list, as "osm:way/123" or "pick:migo".
  const wanted = saved.filter((id) => id.startsWith("osm:")).join(" ");
  const [spots, setSpots] = useState<ApiPlace[]>([]);
  const [meta, setMeta] = useState<PlacesMeta | null>(null);
  useEffect(() => {
    if (!wanted) { setSpots([]); return; }
    let here = true;
    api.osmPlaces({ ids: wanted.split(" ").slice(0, 50) }).then((rows) => here && setSpots(rows)).catch(() => {});
    api.placesMeta().then((m) => here && setMeta(m)).catch(() => {});
    return () => { here = false; };
  }, [wanted]);
  const byDay = usePickHours();
  const picks = PICKS.filter((p) => saved.includes(`pick:${p.id}`));
  const anyPlace = spots.length + picks.length > 0;
  const savedEvents = saved.some((id) => !/^(?:osm|pick):/.test(id));

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={styles.h1}>{t("saved", lang)}</Text>

        <OfflineNote />
        <View style={styles.list}>
          {loading ? (
            <ActivityIndicator color={palette.primary} style={{ marginTop: 32 }} />
          ) : !places && error ? (
            <LoadFailed onRetry={refresh} />
          ) : savedEvents && filtered.length === 0 ? (
            <View style={styles.empty} testID="saved-over">
              <Ionicons name="time-outline" size={42} color={palette.textMuted} />
              <Text style={styles.emptyTxt}>{t("savedAreOver", lang)}</Text>
            </View>
          ) : filtered.length === 0 && (anyPlace || wanted) ? null : filtered.length === 0 ? (
            <View style={styles.empty} testID="saved-empty">
              <Ionicons name="heart-outline" size={42} color={palette.textMuted} />
              <Text style={styles.emptyTxt}>{t("noSaved", lang)}</Text>
            </View>
          ) : (
            filtered.map((p) => (
              <AppCard
                key={p.id}
                item={p}
                onPress={() => router.push(detailHref(p))}
              />
            ))
          )}
        </View>
        {anyPlace ? (
          <View style={styles.list} testID="saved-places">
            <Text style={styles.h2} accessibilityRole="header">{t("savedPlaces", lang)}</Text>
            {picks.map((p) => <PickCard key={p.id} pick={asRow(p, todayIso(), coords, distanceKm, homes)} days={byDay?.[p.id]} loading={byDay === null} />)}
            {spots.map((p) => <PlaceRow key={p.id} place={p} meta={meta} />)}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (palette: Palette, shadow: ReturnType<typeof shadowFor>) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.background },
  scroll: { padding: 20, paddingBottom: 32 },
  h1: { fontSize: 30, fontWeight: "800", color: palette.textPrimary, letterSpacing: -0.5 },
  h2: { fontSize: 20, fontWeight: "700", color: palette.textPrimary, marginTop: 12 },
  list: { gap: 14, marginTop: 12 },
  empty: { alignItems: "center", padding: 36, gap: 10 },
  emptyTxt: {
    textAlign: "center",
    color: palette.textSecondary,
    fontSize: 14,
    maxWidth: 260,
    lineHeight: 20,
  },
});
