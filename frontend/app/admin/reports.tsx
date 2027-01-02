/** What readers say is wrong, newest first. Their words are shown as text and nothing in them is a link. */
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { useApp } from "@/src/contexts/AppContext";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { t } from "@/src/i18n/strings";
import { onAccent, type Palette, radii, shadowFor } from "@/src/theme";
import { apiFetch, type ReportReason } from "@/src/utils/api";
import { REASONS } from "@/src/utils/reportReasons";

type Report = {
  id: string;
  event_id: string;
  reason: ReportReason;
  note: string;
  event: { title: string; start_date: string | null };
  status: "open" | "done";
  created_at: string;
};

export default function AdminReports() {
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  const { lang } = useApp();
  const router = useRouter();
  const [items, setItems] = useState<Report[] | null>(null);
  const [err, setErr] = useState(false);

  const load = useCallback(async () => {
    try {
      setErr(false);
      setItems(await apiFetch<Report[]>("/api/admin/reports", { admin: true }));
    } catch {
      setErr(true);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const done = async (id: string) => {
    try {
      await apiFetch(`/api/admin/reports/${id}`, { method: "PATCH", body: { status: "done" }, admin: true });
      await load();
    } catch {
      setErr(true);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <View style={styles.topbar}>
        <TouchableOpacity onPress={() => router.replace("/admin/events")} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t("back", lang)}>
          <Ionicons name="chevron-back" size={18} color={palette.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.h1}>{t("reports", lang)}{items ? ` (${items.length})` : ""}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        {err ? <Text style={{ color: palette.red }}>{t("reportFailed", lang)}</Text> : null}
        {items === null ? (err ? null : <ActivityIndicator color={palette.primary} style={{ marginTop: 30 }} />
        ) : items.length === 0 ? (
          <View style={styles.empty}><Text style={styles.emptyTxt}>{t("reportsNone", lang)}</Text></View>
        ) : items.map((r) => (
          <View key={r.id} style={styles.card} testID={`report-row-${r.id}`}>
            <TouchableOpacity style={{ flex: 1, gap: 4 }} onPress={() => router.push(`/event/${r.event_id}`)}>
              <Text style={styles.venue}>{t(REASONS.find(([key]) => key === r.reason)?.[1] ?? "reportOther", lang)}</Text>
              <Text style={styles.meta}>{[r.event.title, r.event.start_date].filter(Boolean).join(" · ")}</Text>
              {r.note ? <Text style={styles.meta}>„{r.note}“</Text> : null}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => void done(r.id)} style={[styles.actionBtn, { backgroundColor: palette.primary }]}>
              <Text style={styles.actionTxt}>{t("reportDone", lang)}</Text>
            </TouchableOpacity>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const makeStyles = (palette: Palette, shadow: ReturnType<typeof shadowFor>, mode: "light" | "dark") => StyleSheet.create({
  topbar: {
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 16,
    backgroundColor: palette.surface,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: palette.borderSoft,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: palette.borderSoft,
    backgroundColor: palette.surface,
    justifyContent: "center",
    alignItems: "center",
  },
  h1: { fontSize: 22, fontWeight: "800", color: palette.textPrimary, letterSpacing: -0.5 },
  sub: { color: palette.textSecondary, fontSize: 12, marginTop: 2 },
  scroll: { padding: 24, gap: 10 },
  empty: { alignItems: "center", padding: 40, gap: 10 },
  emptyTxt: { color: palette.textSecondary },
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    padding: 16,
    backgroundColor: palette.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: palette.borderSoft,
    ...shadow.soft,
  },
  venue: { fontSize: 15, fontWeight: "800", color: palette.textPrimary },
  meta: { color: palette.textSecondary, fontSize: 12 },
  actionBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  actionTxt: { color: onAccent(mode), fontWeight: "700", fontSize: 12 },
});
