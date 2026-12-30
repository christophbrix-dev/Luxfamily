import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useMemo } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppCard } from "@/src/components/AppCard";
import { LoadFailed } from "@/src/components/LoadFailed";
import { useApp } from "@/src/contexts/AppContext";
import { usePlaces } from "@/src/hooks/useLivePlaces";
import { detailHref } from "@/src/utils/toPlace";
import { t } from "@/src/i18n/strings";
import { type Palette, shadowFor } from "@/src/theme";
import { useAppPalette } from "@/src/hooks/useAppPalette";

export default function Saved() {
  const { palette, shadow } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow), [palette, shadow]);
  const router = useRouter();
  const { lang, saved } = useApp();
  const { places, loading, error, refresh } = usePlaces();
  // There were three tabs here. Only events can be saved, so two of them were
  // always empty — and one of those was the tab the screen opened on: a saved
  // concert looked lost.
  const filtered = useMemo(
    () => (places ?? []).filter((p) => saved.includes(p.sourceId ?? String(p.id))),
    [places, saved],
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={styles.h1}>{t("saved", lang)}</Text>

        <View style={styles.list}>
          {loading ? (
            <ActivityIndicator color={palette.primary} style={{ marginTop: 32 }} />
          ) : !places && error ? (
            <LoadFailed onRetry={refresh} />
          ) : saved.length > 0 && filtered.length === 0 ? (
            <View style={styles.empty} testID="saved-over">
              <Ionicons name="time-outline" size={42} color={palette.textMuted} />
              <Text style={styles.emptyTxt}>{t("savedAreOver", lang)}</Text>
            </View>
          ) : filtered.length === 0 ? (
            <View style={styles.empty} testID="saved-empty">
              <Ionicons name="heart-outline" size={42} color={palette.textMuted} />
              <Text style={styles.emptyTxt}>{t("noSaved", lang)}</Text>
            </View>
          ) : (
            filtered.map((p) => (
              <AppCard
                key={p.id}
                item={p}
                onPress={() => router.push(detailHref(p))}
              />
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (palette: Palette, shadow: ReturnType<typeof shadowFor>) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.background },
  scroll: { padding: 20, paddingBottom: 32 },
  h1: { fontSize: 30, fontWeight: "800", color: palette.textPrimary, letterSpacing: -0.5 },
  list: { gap: 14, marginTop: 12 },
  empty: { alignItems: "center", padding: 36, gap: 10 },
  emptyTxt: {
    textAlign: "center",
    color: palette.textSecondary,
    fontSize: 14,
    maxWidth: 260,
    lineHeight: 20,
  },
});
