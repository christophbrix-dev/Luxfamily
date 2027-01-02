/**
 * "Wat brauchs du haut?" — five doors on the start page.
 *
 * Parents do not think "category: culture". They think "it is raining, where
 * do we go now?". What the sky is doing decides which door comes first.
 */
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from "react-native";

import { useApp } from "@/src/contexts/AppContext";
import { listOrder, PICK_SIGNS, type PickList } from "@/src/data/picks";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { useWeather } from "@/src/hooks/useWeather";
import { t } from "@/src/i18n/strings";
import { type Palette, radii } from "@/src/theme";
import { darkTonight } from "@/src/utils/daylight";
import { ageSpan } from "@/src/utils/homePicks";

export const PICK_LABELS: Record<PickList, string> = {
  rain: "pickRain", sun: "pickSun", wheelchair: "wheelchair", calm: "pickCalm", baby: "pickBaby",
};

export function PickTiles() {
  const { palette } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette), [palette]);
  const router = useRouter();
  const { lang, userProfile } = useApp();
  const baby = userProfile.persona === "family" && userProfile.childAgeGroups.some((age) => ageSpan(age)[0] < 2);
  const { snap } = useWeather();
  const low = useWindowDimensions().height < 700;
  // Undefined while the forecast is on its way: the doors must not change
  // places under a thumb that is already coming down. But nobody waits long.
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 1500);
    return () => clearTimeout(timer);
  }, []);
  const code = snap === undefined && !late ? undefined : snap?.weatherCode ?? null;

  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, low && { fontSize: 16 }]}>{t("homeNeed", lang)}</Text>
      <View style={styles.grid}>
        {listOrder(code ?? null, baby, snap?.isDay === false || darkTonight(new Date())).map((list) => (
          <TouchableOpacity
            key={list}
            style={[styles.tile, low && styles.tileLow, code === undefined && styles.waiting]}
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
  tileLow: { minHeight: 48, paddingVertical: 4 },
  sign: { fontSize: 22 },
  label: { flex: 1, fontSize: 15, fontWeight: "700", color: palette.textPrimary },
});
