import { useRouter } from "expo-router";
import React from "react";
import { StyleSheet, Text, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useApp } from "@/src/contexts/AppContext";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { t } from "@/src/i18n/strings";
import { onAccent } from "@/src/theme";

/** An old or mistyped link, in the reader's language instead of the router's. */
export default function NotFound() {
  const { palette, effective } = useAppPalette();
  const { lang } = useApp();
  const router = useRouter();
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]}>
      <Text style={[styles.txt, { color: palette.textPrimary }]}>{t("pageNotFound", lang)}</Text>
      <TouchableOpacity
        onPress={() => router.replace("/")}
        style={[styles.btn, { backgroundColor: palette.primary }]}
        accessibilityRole="button"
        testID="not-found-home"
      >
        <Text style={[styles.btnTxt, { color: onAccent(effective) }]}>{t("toStart", lang)}</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, alignItems: "center", justifyContent: "center", gap: 18, padding: 28 },
  txt: { fontSize: 18, fontWeight: "700", textAlign: "center" },
  btn: { minHeight: 44, borderRadius: 999, paddingHorizontal: 24, justifyContent: "center" },
  btnTxt: { fontSize: 15, fontWeight: "700" },
});
