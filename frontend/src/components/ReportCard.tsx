/** "Stëmmt eppes net?" One tap for what is wrong, a sentence only for whoever likes to. */
import { Ionicons } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import { AccessibilityInfo, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";

import type { Lang } from "@/src/data/places";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { t } from "@/src/i18n/strings";
import { onAccent, type Palette, radii } from "@/src/theme";
import { api, type ReportReason } from "@/src/utils/api";
import { PLACE_REASONS, REASONS } from "@/src/utils/reportReasons";

/** `place`: what is reported is a place, and `eventId` its id. */
export function ReportCard({ eventId, lang, place = false, onOpen }: { eventId: string; lang: Lang; place?: boolean; /** It has grown: bring it into sight. */ onOpen?: () => void }) {
  const { palette, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, effective), [palette, effective]);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");

  // "Something else" without a word tells nobody anything.
  const speechless = reason === "other" && note.trim().length < 3;
  const send = async () => {
    if (!reason || state === "sending" || speechless) return;
    setState("sending");
    try {
      await api.report({ event_id: eventId, reason, note: note.trim(), lang });
      setState("sent");
      AccessibilityInfo.announceForAccessibility(t("reportThanks", lang));
    } catch {
      setState("failed");
    }
  };

  if (state === "sent") {
    return <Text style={styles.thanks} accessibilityLiveRegion="polite" testID="report-thanks">{t("reportThanks", lang)}</Text>;
  }
  if (!open) {
    return (
      <TouchableOpacity style={styles.ask} onPress={() => { setOpen(true); onOpen?.(); }} accessibilityRole="button" testID="report-open">
        <Ionicons name="flag-outline" size={18} color={palette.textSecondary} />
        <Text style={styles.askTxt}>{t("reportAsk", lang)}</Text>
      </TouchableOpacity>
    );
  }
  return (
    <View style={styles.card} testID="report-card">
      <View style={styles.head}>
        <Text style={[styles.title, { flex: 1 }]} accessibilityRole="header">{t("reportWhat", lang)}</Text>
        <TouchableOpacity onPress={() => setOpen(false)} style={styles.close} accessibilityRole="button" accessibilityLabel={t("cancel", lang)} testID="report-close">
          <Ionicons name="close" size={22} color={palette.textSecondary} />
        </TouchableOpacity>
      </View>
      <View style={styles.reasons} accessibilityRole="radiogroup" accessibilityLabel={t("reportWhat", lang)}>
        {(place ? PLACE_REASONS : REASONS).map(([key, label]) => (
          <TouchableOpacity
            key={key}
            style={[styles.chip, reason === key && styles.chipOn]}
            onPress={() => { setReason(key); onOpen?.(); }}
            accessibilityRole="radio"
            aria-checked={reason === key}
            testID={`report-${key}`}
          >
            <Text style={[styles.chipTxt, reason === key && styles.chipTxtOn]}>{t(label, lang)}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {reason ? (
        <>
          <Text style={styles.label}>{t(reason === "other" ? "reportSay" : "reportNote", lang)}</Text>
          <TextInput
            style={styles.input}
            value={note}
            onChangeText={setNote}
            maxLength={500}
            multiline
            accessibilityLabel={t("reportNote", lang)}
            testID="report-note"
          />
          <Text style={styles.small}>{t(place ? "reportPrivatePlace" : "reportPrivate", lang)}</Text>
          {state === "failed" ? <Text style={styles.failed} accessibilityLiveRegion="polite" testID="report-failed">{t("reportFailed", lang)}</Text> : null}
          <TouchableOpacity
            style={[styles.send, (state === "sending" || speechless) && { opacity: 0.5 }]}
            onPress={() => void send()}
            disabled={state === "sending" || speechless}
            accessibilityRole="button"
            testID="report-send"
          >
            <Text style={styles.sendTxt}>{t(state === "sending" ? "sending" : "reportSend", lang)}</Text>
          </TouchableOpacity>
        </>
      ) : null}
    </View>
  );
}

const makeStyles = (palette: Palette, mode: "light" | "dark") => StyleSheet.create({
  ask: { marginTop: 16, minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  askTxt: { fontSize: 15, fontWeight: "700", color: palette.textSecondary, textDecorationLine: "underline" },
  thanks: { marginTop: 16, paddingVertical: 14, textAlign: "center", fontSize: 15, fontWeight: "700", color: palette.primaryDark },
  card: { marginTop: 16, padding: 16, gap: 12, borderRadius: radii.lg, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border },
  head: { flexDirection: "row", alignItems: "center" },
  close: { width: 44, height: 44, margin: -8, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 17, fontWeight: "800", color: palette.textPrimary },
  reasons: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: palette.border },
  chipOn: { backgroundColor: palette.primary, borderColor: palette.primary },
  chipTxt: { fontSize: 15, fontWeight: "600", color: palette.textPrimary },
  chipTxtOn: { color: onAccent(mode) },
  label: { fontSize: 14, color: palette.textPrimary },
  // 16 or more: an iPhone zooms the page into a smaller field.
  input: { minHeight: 72, padding: 12, fontSize: 16, textAlignVertical: "top", borderRadius: radii.md, borderWidth: 1, borderColor: palette.border, color: palette.textPrimary },
  small: { fontSize: 13, lineHeight: 18, color: palette.textSecondary },
  failed: { fontSize: 14, color: palette.red },
  send: { minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 999, backgroundColor: palette.primary },
  sendTxt: { fontSize: 16, fontWeight: "800", color: onAccent(mode) },
});
