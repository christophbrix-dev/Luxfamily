import React from "react";
import { StyleSheet, Text } from "react-native";

import { useApp } from "@/src/contexts/AppContext";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { useUserLocation } from "@/src/hooks/useUserLocation";
import { t } from "@/src/i18n/strings";

/** Why there are no distances: not allowed, or allowed and not found just now. */
export function LocationNote() {
  const { palette } = useAppPalette();
  const { lang } = useApp();
  const { coords, status } = useUserLocation();
  if (coords || (status !== "denied" && status !== "unavailable")) return null;
  return (
    <Text style={[styles.txt, { color: palette.textSecondary }]} testID={`location-${status}`}>
      {t(status === "denied" ? "locationOff" : "locationNotFound", lang)}
    </Text>
  );
}

const styles = StyleSheet.create({
  txt: { fontSize: 14, lineHeight: 20, textAlign: "center", marginHorizontal: 24, marginVertical: 12 },
});
