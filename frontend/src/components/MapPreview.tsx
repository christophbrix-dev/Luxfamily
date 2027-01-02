import React, { useRef } from "react";
import { StyleSheet, View } from "react-native";

import LeafletMap, { type LeafletMapHandle } from "@/src/components/LeafletMap";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { radii } from "@/src/theme";

type Props = {
  lat: number;
  lng: number;
  height?: number;
  /** Only the commune is known: show the area, and no pin claiming a door. */
  approximate?: boolean;
};

/**
 * The same map as on "Explore", to look at. It was a frame from openstreetmap.org,
 * with a German line across half of a small phone and white in dark mode.
 */
export function MapPreview({ lat, lng, height = 180, approximate = false }: Props) {
  const { palette, effective } = useAppPalette();
  const map = useRef<LeafletMapHandle | null>(null);
  const draw = () => {
    map.current?.setStill();
    map.current?.setTheme(effective);
    map.current?.setAccent(palette.primary, palette.primarySoft);
    if (!approximate) map.current?.setPlaces([{ id: "here", lat, lng, name: "", colour: palette.primary, sign: "📍" }]);
    map.current?.focus(lat, lng, approximate ? 13 : 16);
  };
  return (
    // Not to be dragged: a finger that scrolls the page would hang in it.
    <View style={[styles.wrap, { height, backgroundColor: palette.surfaceMuted }]} pointerEvents="none" testID="map-preview">
      <LeafletMap ref={map} style={styles.map} onReady={draw} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%", borderRadius: radii.lg, overflow: "hidden" },
  map: { flex: 1 },
});
