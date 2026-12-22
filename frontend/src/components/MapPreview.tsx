import React, { useMemo } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";

import { useAppPalette } from "@/src/hooks/useAppPalette";
import { type Palette, radii } from "@/src/theme";

type Props = {
  lat: number;
  lng: number;
  label?: string;
  height?: number;
  /** Only the commune is known: show the area, and no pin claiming a door. */
  approximate?: boolean;
};

// OpenStreetMap embed via iframe — no API key needed. Works on iOS, Android & Web.
export function MapPreview({ lat, lng, label = "Place", height = 180, approximate = false }: Props) {
  const { palette } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette), [palette]);
  const reach = approximate ? 5 : 1;
  const bbox = [lng - 0.005 * reach, lat - 0.003 * reach, lng + 0.005 * reach, lat + 0.003 * reach].join(",");
  const marker = approximate ? "" : `&marker=${lat},${lng}`;
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik${marker}`;
  const html = `
    <html><head><meta name="viewport" content="initial-scale=1, maximum-scale=1, user-scalable=no" /><style>
      html,body,iframe{margin:0;padding:0;border:0;width:100%;height:100%;}
    </style></head><body>
      <iframe src="${src}" allowfullscreen></iframe>
    </body></html>`;

  if (Platform.OS === "web") {
    const IFrame: any = "iframe";
    return (
      <View style={[styles.wrap, { height }]} testID="map-preview">
        <IFrame
          title={label}
          src={src}
          style={{ border: 0, width: "100%", height: "100%" }}
          allowFullScreen
        />
      </View>
    );
  }

  return (
    <View style={[styles.wrap, { height }]} testID="map-preview">
      <WebView
        originWhitelist={["*"]}
        source={{ html }}
        style={styles.web}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
      />
    </View>
  );
}

const makeStyles = (palette: Palette) =>
  StyleSheet.create({
    wrap: {
      width: "100%",
      borderRadius: radii.lg,
      overflow: "hidden",
      backgroundColor: palette.surfaceMuted,
    },
    web: { flex: 1, backgroundColor: "transparent" },
  });
