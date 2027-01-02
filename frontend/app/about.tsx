import { Ionicons } from "@expo/vector-icons";
import * as Application from "expo-application";
import { useRouter } from "expo-router";
import React, { useMemo } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useApp } from "@/src/contexts/AppContext";
import { t } from "@/src/i18n/strings";
import { type Palette, shadowFor } from "@/src/theme";
import { useAppPalette } from "@/src/hooks/useAppPalette";

// Privacy, terms and contact pointed at a site that does not exist, and the
// Instagram and Facebook links at pages that belong to somebody else. They come
// back when there is something of our own behind them; privacy and contact are
// required before release.
export default function About() {
  const { palette, shadow } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow), [palette, shadow]);
  const router = useRouter();
  const { lang } = useApp();
  // In a browser there is none, and "1.0.0" stood beside "test version".
  const version = Application.nativeApplicationVersion;

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.topbar}>
        <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/home"))} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t("back", lang)} testID="about-back">
          <Ionicons name="chevron-back" size={20} color={palette.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.h1}>{t("about", lang)}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.hero}>
          <View style={styles.logo}>
            <Ionicons name="sparkles" size={32} color="#fff" />
          </View>
          <Text style={styles.appName}>Wat Elo?</Text>
          <Text style={styles.tagline}>{t("aboutTagline", lang)}</Text>
          {version ? (
            <View style={styles.versionPill}>
              <Text style={styles.versionTxt}>v{version} ({Application.nativeBuildVersion ?? "1"})</Text>
            </View>
          ) : null}
        </View>

        <Text style={styles.note}>{t("aboutPreview", lang)}</Text>
        <Text style={styles.note}>{t("onlyLuxembourg", lang)}</Text>
        <Text style={styles.note}>{t("aboutSources", lang)}</Text>

        <Text style={styles.footer}>
          {t("madeInLuxembourg", lang)} {"\n"}© {new Date().getFullYear()} Wat Elo?
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (palette: Palette, shadow: ReturnType<typeof shadowFor>) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.background },
  topbar: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: palette.borderSoft,
  },
  iconBtn: { width: 38, height: 38, borderRadius: 19, justifyContent: "center", alignItems: "center" },
  h1: { flex: 1, fontSize: 18, fontWeight: "800", color: palette.textPrimary },
  scroll: { padding: 20, gap: 18 },
  hero: { alignItems: "center", padding: 28, gap: 8 },
  logo: {
    width: 80,
    height: 80,
    borderRadius: 22,
    backgroundColor: palette.primary,
    justifyContent: "center",
    alignItems: "center",
    ...shadow.emerald,
  },
  appName: { fontSize: 22, fontWeight: "800", color: palette.textPrimary, marginTop: 16 },
  tagline: { fontSize: 13, color: palette.textSecondary, textAlign: "center", maxWidth: 280, lineHeight: 19 },
  versionPill: {
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: palette.surfaceMuted,
  },
  versionTxt: { fontSize: 11, fontWeight: "700", color: palette.textSecondary, letterSpacing: 0.5 },
  note: { fontSize: 13, color: palette.textSecondary, lineHeight: 19 },
  footer: { textAlign: "center", color: palette.textMuted, fontSize: 11, lineHeight: 18, marginTop: 12 },
});
