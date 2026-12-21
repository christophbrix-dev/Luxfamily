import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState, useMemo } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { useApp } from "@/src/contexts/AppContext";
import { t } from "@/src/i18n/strings";
import { api } from "@/src/utils/api";
import { onAccent, radii, type Palette, shadowFor } from "@/src/theme";
import { useAppPalette } from "@/src/hooks/useAppPalette";

export default function SponsorSuccess() {
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  const { lang } = useApp();
  const router = useRouter();
  const { session_id } = useLocalSearchParams<{ session_id: string }>();
  const [info, setInfo] = useState<{ paid: boolean; amount_total: number; event_id: string; plan: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!session_id) return;
    // The `d.detail ? …` was this screen's own reading of a FastAPI error
    // body — a second implementation of what apiFetch already does, and one
    // that only recognises errors shaped the way FastAPI shapes them.
    api.sponsorSession(session_id)
      .then(setInfo)
      .catch((e) => setErr(e instanceof Error ? e.message : t("lookupFailed", lang)));
  }, [session_id, lang]);

  return (
    <View style={styles.wrap}>
      {!info && !err ? (
        <ActivityIndicator color={palette.primary} />
      ) : err ? (
        <Text style={styles.err}>{err}</Text>
      ) : (
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Ionicons name="checkmark" size={36} color="#fff" />
          </View>
          <Text style={styles.title}>
            {info?.paid ? t("paymentSuccess", lang) : t("paymentAwaiting", lang)}
          </Text>
          <Text style={styles.sub}>
            {info?.paid
              ? `${t("featuredSlotActive", lang)} ${info.plan}.`
              : t("paymentProcessing", lang)}
          </Text>
          <View style={styles.amountBox}>
            <Text style={styles.amountLbl}>{t("totalPaid", lang)}</Text>
            <Text style={styles.amount}>EUR {((info?.amount_total ?? 0) / 100).toFixed(2)}</Text>
          </View>
          <TouchableOpacity onPress={() => router.replace("/(tabs)/events")} style={styles.cta} testID="sponsor-done">
            <Text style={styles.ctaTxt}>{t("backToApp", lang)}</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const makeStyles = (palette: Palette, shadow: ReturnType<typeof shadowFor>, mode: "light" | "dark") => StyleSheet.create({
  wrap: { flex: 1, backgroundColor: palette.surfaceMuted, justifyContent: "center", alignItems: "center", padding: 24 },
  err: { color: palette.red },
  card: {
    backgroundColor: palette.surface,
    borderRadius: radii.xxl,
    padding: 36,
    alignItems: "center",
    gap: 12,
    maxWidth: 460,
    width: "100%",
    ...shadow.card,
  },
  iconCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: palette.primary,
    justifyContent: "center",
    alignItems: "center",
    ...shadow.emerald,
  },
  title: { fontSize: 22, fontWeight: "800", color: palette.textPrimary, textAlign: "center" },
  sub: { color: palette.textSecondary, textAlign: "center", lineHeight: 20 },
  amountBox: {
    width: "100%",
    backgroundColor: palette.surfaceMuted,
    padding: 14,
    borderRadius: radii.md,
    alignItems: "center",
    marginTop: 8,
  },
  amountLbl: { fontSize: 11, color: palette.textMuted, fontWeight: "700", letterSpacing: 0.5 },
  amount: { fontSize: 24, fontWeight: "800", color: palette.primaryDark, marginTop: 4 },
  cta: {
    width: "100%",
    backgroundColor: palette.primary,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: "center",
    marginTop: 8,
    ...shadow.emerald,
  },
  ctaTxt: { color: onAccent(mode), fontWeight: "700", fontSize: 15 },
});
