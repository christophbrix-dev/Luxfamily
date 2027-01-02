import React from "react";
import { StyleSheet, Text } from "react-native";

import { useApp } from "@/src/contexts/AppContext";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { useUserLocation } from "@/src/hooks/useUserLocation";
import { measuredFrom } from "@/src/i18n/fromTown";
import { t } from "@/src/i18n/strings";

/** Why there are no distances: not allowed, or allowed and not found just now. */
export function LocationNote({ from }: { /** The canton the list goes by instead. */ from?: string }) {
  const { palette } = useAppPalette();
  const { lang } = useApp();
  const { coords, status } = useUserLocation();
  if (coords || (status !== "denied" && status !== "unavailable")) return null;
  return (
    <Text style={[styles.txt, { color: palette.textSecondary }]} testID={`location-${status}`}>
      {from ? measuredFrom(from, lang) : t(status === "denied" ? "locationOff" : "locationNotFound", lang)}
    </Text>
  );
}

const styles = StyleSheet.create({
  txt: { fontSize: 14, lineHeight: 20, textAlign: "center", marginHorizontal: 24, marginVertical: 12 },
});
