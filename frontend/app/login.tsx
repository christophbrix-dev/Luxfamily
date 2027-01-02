import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useApp } from "@/src/contexts/AppContext";
import type { Lang } from "@/src/data/places";
import { colon } from "@/src/i18n/colon";
import { t } from "@/src/i18n/strings";
import { onAccent, radii, type Palette, shadowFor } from "@/src/theme";
import { noteWebLoginFailed, webLoginFailed } from "@/src/utils/googleAuth";
import { takeLink } from "@/src/utils/pendingLink";
import { useAppPalette } from "@/src/hooks/useAppPalette";

const LANGS: { code: Lang; label: string; flag: string }[] = [
  { code: "lb", label: "Lëtzebuergesch", flag: "🇱🇺" },
  { code: "de", label: "Deutsch", flag: "🇩🇪" },
  { code: "fr", label: "Français", flag: "🇫🇷" },
  { code: "pt", label: "Português", flag: "🇵🇹" },
  { code: "en", label: "English", flag: "🇬🇧" },
];

export default function Login() {
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  const router = useRouter();
  const { lang, hasOnboarded, signInGuest, signInWithGoogle } = useApp();
  // Straight after deleting, "your favourites stay" would be the wrong thing to read.
  const { deleted } = useLocalSearchParams<{ deleted?: string }>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(webLoginFailed);
  // Said once. The next visit to this screen is not a failed attempt.
  useEffect(() => noteWebLoginFailed(false), []);

  // The onboarding gate in _layout sends a new reader on to /onboarding.
  const start = () => {
    signInGuest();
    // Whoever has answered the questions already is not asked again on the way.
    router.replace((hasOnboarded ? takeLink() : null) ?? "/(tabs)/home");
  };

  const doGoogle = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const res = await signInWithGoogle();
      if (!res) return; // web navigation happened
      if (res.isNewUser) {
        router.replace("/onboarding");
      } else {
        router.replace("/(tabs)/home");
      }
    } catch (e) {
      console.warn("Google sign-in failed:", e);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.hero}>
            <Image
              source={{
                uri: "https://images.unsplash.com/photo-1502086223501-7ea6ecd79368?auto=format&fit=crop&w=1200&q=80",
              }}
              style={styles.heroImage}
            />
            <LinearGradient
              colors={["rgba(0,0,0,0.05)", "rgba(15,23,42,0.85)"]}
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.heroOverlay}>
              {/* Codes, not names: five names do not fit beside each other, and
                  the one left outside was the one just chosen. */}
              <View style={styles.langRow}>
                {/* Asked one screen before. What was chosen stays here as the way back to it. */}
                {LANGS.filter((l) => l.code === lang).map((l) => (
                  <TouchableOpacity
                    key={l.code}
                    onPress={() => router.replace("/pick-language")}
                    style={[
                      styles.langChip,
                      lang === l.code && styles.langChipActive,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`${t("language", lang)}${colon(lang)}${l.label}`}
                    testID={`lang-${l.code}`}
                  >
                    <Text style={styles.langFlag}>{l.flag}</Text>
                    <Text
                      style={[
                        styles.langLabel,
                        lang === l.code && styles.langLabelActive,
                      ]}
                    >
                      {l.code.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={{ flex: 1 }} />
              <Text style={styles.title}>{t("welcomeTitle", lang)}</Text>
              <Text style={styles.subtitle}>{t("welcomeSub", lang)}</Text>
            </View>
          </View>

          <View style={styles.card}>
            <TouchableOpacity
              onPress={start}
              style={styles.cta}
              accessibilityRole="button"
              testID="guest-btn"
            >
              <Text style={styles.ctaTxt}>{t("startWithoutAccount", lang)}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={doGoogle}
              disabled={busy}
              style={[styles.googleBtn, busy && { opacity: 0.6 }]}
              accessibilityRole="button"
              testID="google-btn"
            >
              <Ionicons name="logo-google" size={18} color="#111827" />
              <Text style={styles.googleTxt}>{t("continueWithGoogle", lang)}</Text>
            </TouchableOpacity>
            {failed ? <Text style={styles.failed} testID="google-failed">{t("googleFailed", lang)}</Text> : null}
            <Text style={styles.stays}>{t(deleted ? "dataDeleted" : "favouritesStay", lang)}</Text>
          </View>
        </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (palette: Palette, shadow: ReturnType<typeof shadowFor>, mode: "light" | "dark") => StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.background },
  scroll: { flexGrow: 1 },
  hero: { height: 360, overflow: "hidden" },
  heroImage: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  heroOverlay: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 48,
  },
  langRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  langChip: {
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.18)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
  },
  langChipActive: { backgroundColor: "#fff", borderColor: "#fff" },
  langFlag: { fontSize: 13 },
  langLabel: { fontSize: 12, fontWeight: "600", color: "#fff" },
  langLabelActive: { color: palette.textPrimary },
  title: {
    color: "#fff",
    fontSize: 32,
    fontWeight: "800",
    letterSpacing: -0.5,
    lineHeight: 36,
  },
  subtitle: { color: "rgba(255,255,255,0.85)", fontSize: 14, marginTop: 8, lineHeight: 20 },
  card: {
    marginTop: -28,
    marginHorizontal: 18,
    backgroundColor: palette.surface,
    borderRadius: radii.xxl,
    padding: 22,
    ...shadow.card,
  },
  cta: {
    backgroundColor: palette.primary,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
    marginBottom: 12,
    ...shadow.emerald,
  },
  ctaTxt: { color: onAccent(mode), fontSize: 15, fontWeight: "700" },
  googleBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    paddingVertical: 14,
    borderWidth: 1.5,
    borderColor: palette.border,
    marginBottom: 14,
  },
  googleTxt: { color: "#111827", fontSize: 15, fontWeight: "700" },
  failed: { fontSize: 14, lineHeight: 20, color: palette.textPrimary, textAlign: "center", marginBottom: 12 },
  stays: { fontSize: 13, lineHeight: 18, color: palette.textSecondary, textAlign: "center" },
});
