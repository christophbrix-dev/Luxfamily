/** Keep a place, tell somebody about it, say that something is wrong with it. */
import { Ionicons } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { ReportCard } from "@/src/components/ReportCard";
import { useApp } from "@/src/contexts/AppContext";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { colon } from "@/src/i18n/colon";
import { t } from "@/src/i18n/strings";
import type { Palette } from "@/src/theme";
import { shareText } from "@/src/utils/shareEvent";

/** `id` is what is kept: "pick:migo" or "osm:way/123". */
export function PlaceActions({ id, name, where, url }: { id: string; name: string; where: string; url?: string }) {
  const { palette } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette), [palette]);
  const { lang, saved, toggleSave } = useApp();
  const [shared, setShared] = useState<"shared" | "copied" | "failed" | null>(null);
  const kept = saved.includes(id);
  const share = async () => setShared(await shareText([name, where, url, `— ${t("appTitle", lang)}`].filter(Boolean).join("\n")));
  return (
    <View>
      <View style={styles.row}>
        <TouchableOpacity
          onPress={() => toggleSave(id)}
          style={styles.btn}
          accessibilityRole="button"
          accessibilityLabel={`${t(kept ? "unsave" : "save", lang)}${colon(lang)}${name}`}
          testID={`place-save-${id}`}
        >
          <Ionicons name={kept ? "heart" : "heart-outline"} size={20} color={kept ? palette.red : palette.primaryDark} />
          <Text style={styles.txt}>{t(kept ? "unsave" : "save", lang)}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => void share()}
          style={styles.btn}
          accessibilityRole="button"
          accessibilityLabel={`${t("share", lang)}${colon(lang)}${name}`}
          testID={`place-share-${id}`}
        >
          <Ionicons name="share-outline" size={20} color={palette.primaryDark} />
          <Text style={styles.txt}>{t("share", lang)}</Text>
        </TouchableOpacity>
      </View>
      {shared === "copied" || shared === "failed" ? <Text style={styles.note}>{t(shared === "copied" ? "copied" : "shareFailed", lang)}</Text> : null}
      <ReportCard eventId={id} lang={lang} place />
    </View>
  );
}

const makeStyles = (palette: Palette) => StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  btn: { minHeight: 44, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 6 },
  txt: { fontSize: 14, fontWeight: "700", color: palette.primaryDark },
  note: { fontSize: 13, color: palette.textSecondary },
});
