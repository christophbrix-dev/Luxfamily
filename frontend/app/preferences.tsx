import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useMemo } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AccentPicker } from "@/src/components/AccentPicker";
import { useApp } from "@/src/contexts/AppContext";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { t } from "@/src/i18n/strings";
import { radii, type Palette, shadowFor } from "@/src/theme";

/**
 * The colour, which takes effect the moment it is picked.
 *
 * Ages, cantons, categories and a switch for notifications stood here too.
 * They were stored and nothing ever read them. What the suggestions do go by
 * is asked in the onboarding, and changed under "Personalisation".
 */
export default function Preferences() {
  const { palette, shadow } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow), [palette, shadow]);
  const router = useRouter();
  const { lang } = useApp();
  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.topbar}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/profile"))}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel={t("back", lang)}
          testID="prefs-back"
        >
          <Ionicons name="chevron-back" size={20} color={palette.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.h1}>{t("colour", lang)}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.section}>
          <AccentPicker />
        </View>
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
  iconBtn: { width: 44, height: 44, borderRadius: 22, justifyContent: "center", alignItems: "center" },
  h1: { flex: 1, fontSize: 18, fontWeight: "800", color: palette.textPrimary },
  scroll: { padding: 20 },
  section: { backgroundColor: palette.surface, padding: 18, borderRadius: radii.lg, ...shadow.soft },
});
