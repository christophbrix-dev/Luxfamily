import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { useApp } from "@/src/contexts/AppContext";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { t } from "@/src/i18n/strings";
import { onAccent } from "@/src/theme";

/**
 * "We could not load this", with a way to try again.
 *
 * Without a connection the calendar said there were no events and the
 * favourites looked lost. Nothing loaded is not nothing there.
 */
export function LoadFailed({ onRetry }: { onRetry: () => Promise<unknown> | void }) {
  const { palette, effective } = useAppPalette();
  const { lang } = useApp();
  const [busy, setBusy] = useState(false);
  const retry = async () => {
    setBusy(true);
    try {
      await onRetry();
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={styles.wrap} testID="load-failed" accessibilityLiveRegion="polite">
      <Ionicons name="cloud-offline-outline" size={36} color={palette.textSecondary} />
      <Text style={[styles.txt, { color: palette.textPrimary }]}>{t("loadFailed", lang)}</Text>
      <TouchableOpacity
        onPress={() => void retry()}
        disabled={busy}
        style={[styles.btn, { backgroundColor: palette.primary }]}
        accessibilityRole="button"
        testID="load-retry"
      >
        {busy ? <ActivityIndicator color={onAccent(effective)} />
          : <Text style={[styles.btnTxt, { color: onAccent(effective) }]}>{t("tryAgain", lang)}</Text>}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", gap: 12, paddingVertical: 28, paddingHorizontal: 20 },
  txt: { fontSize: 15, lineHeight: 22, textAlign: "center", maxWidth: 300 },
  btn: { minHeight: 44, minWidth: 160, borderRadius: 999, paddingHorizontal: 22, alignItems: "center", justifyContent: "center" },
  btnTxt: { fontSize: 15, fontWeight: "700" },
});
