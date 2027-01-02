import React from "react";
import { StyleSheet, Text } from "react-native";

import { useApp } from "@/src/contexts/AppContext";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { shortDay } from "@/src/i18n/dates";
import { t } from "@/src/i18n/strings";
import { useLastKnown } from "@/src/utils/offline";

/** "No connection. This is what we had on 2.1.2027." */
export function OfflineNote() {
  const { palette } = useAppPalette();
  const { lang } = useApp();
  const at = useLastKnown();
  if (!at) return null;
  return (
    <Text style={[styles.txt, { color: palette.textPrimary, backgroundColor: palette.surfaceMuted }]} accessibilityLiveRegion="polite" testID="offline-note">
      {t("lastKnown", lang).replace("{day}", shortDay(at.slice(0, 10)))}
    </Text>
  );
}

const styles = StyleSheet.create({
  txt: { marginHorizontal: 20, marginVertical: 8, padding: 12, borderRadius: 12, fontSize: 14, lineHeight: 20, overflow: "hidden" },
});
