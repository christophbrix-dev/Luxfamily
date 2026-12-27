/**
 * "Wat brauch Dir haut?" — four doors on the start page.
 *
 * Parents do not think "category: culture". They think "it is raining, where
 * do we go now?". What the sky is doing decides which door comes first.
 */
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { useApp } from "@/src/contexts/AppContext";
import { listOrder, PICK_SIGNS, type PickList } from "@/src/data/picks";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { t } from "@/src/i18n/strings";
import { type Palette, radii } from "@/src/theme";
import { fetchLuxembourgWeather } from "@/src/utils/weather";

export const PICK_LABELS: Record<PickList, string> = {
  rain: "pickRain", sun: "pickSun", wheelchair: "wheelchair", calm: "pickCalm",
};

export function PickTiles() {
  const { palette } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette), [palette]);
  const router = useRouter();
  const { lang } = useApp();
  // Undefined while the forecast is on its way: the doors must not change
  // places under a thumb that is already coming down.
  const [code, setCode] = useState<number | null | undefined>(undefined);

  // On every visit to the start page, not only the first: it may have started
  // to rain since breakfast. The answer is kept for ten minutes.
  useFocusEffect(useCallback(() => {
    let alive = true;
    fetchLuxembourgWeather().then((now) => {
      if (alive) setCode(now?.weatherCode ?? null);
    });
    return () => {
      alive = false;
    };
  }, []));

  // But nobody waits long for a forecast.
  useEffect(() => {
    const timer = setTimeout(() => setCode((now) => (now === undefined ? null : now)), 1500);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{t("homeNeed", lang)}</Text>
      <View style={styles.grid}>
        {listOrder(code ?? null).map((list) => (
          <TouchableOpacity
            key={list}
            style={[styles.tile, code === undefined && styles.waiting]}
            disabled={code === undefined}
            onPress={() => router.push({ pathname: "/picks/[list]", params: { list } })}
            activeOpacity={0.85}
            accessibilityRole="button"
            testID={`home-pick-${list}`}
          >
            <Text style={styles.sign}>{PICK_SIGNS[list]}</Text>
            <Text style={styles.label} numberOfLines={2}>{t(PICK_LABELS[list], lang)}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const makeStyles = (palette: Palette) => StyleSheet.create({
  wrap: { paddingHorizontal: 20, marginTop: 18, gap: 10 },
  title: { fontSize: 18, fontWeight: "700", color: palette.textPrimary },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: {
    flexGrow: 1, flexBasis: "45%", minHeight: 56,
    flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10,
    borderRadius: radii.md, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface,
  },
  waiting: { opacity: 0 },
  sign: { fontSize: 22 },
  label: { flex: 1, fontSize: 15, fontWeight: "700", color: palette.textPrimary },
});
