/**
 * First-run language picker. Shown on cold-start before login/onboarding
 * when the user has never chosen a language.  Once a language is confirmed
 * we persist it and route to /login.
 */
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ONBOARDING_COPY } from "@/src/data/onboarding";
import { pickLang } from "@/src/i18n/pickLang";
import { t } from "@/src/i18n/strings";
import { useApp } from "@/src/contexts/AppContext";
import type { Lang } from "@/src/data/places";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { type Palette, onAccent, radii, shadowFor } from "@/src/theme";

type Option = {
  code: Lang;
  native: string;   // language name in that language
  english: string;  // English name (so users always understand)
  flag: string;
  hello: string;    // greeting in that language for a friendly touch
};

// Ordering — put Luxembourgish first ("Wat Elo?" is a Luxembourgish app after
// all), then the country's official languages (DE, FR), then Portuguese, the
// largest foreign community, then English.
const LANGS: Option[] = [
  { code: "lb", native: "Lëtzebuergesch", english: "Luxembourgish", flag: "🇱🇺", hello: "Moien!"      },
  { code: "de", native: "Deutsch",         english: "German",       flag: "🇩🇪", hello: "Hallo!"       },
  { code: "fr", native: "Français",        english: "French",       flag: "🇫🇷", hello: "Bonjour !"    },
  { code: "pt", native: "Português",       english: "Portuguese",   flag: "🇵🇹", hello: "Olá!"         },
  { code: "en", native: "English",         english: "English",      flag: "🇬🇧", hello: "Hello!"       },
];

/** The phone's own language where the app speaks it; Lëtzebuergesch, which no phone offers, for all others. */
function phoneLang(): Lang {
  const own = Intl.DateTimeFormat().resolvedOptions().locale.slice(0, 2).toLowerCase();
  const web = typeof navigator !== "undefined" && navigator.language ? navigator.language.slice(0, 2).toLowerCase() : own;
  return LANGS.find((l) => l.code === web)?.code ?? "lb";
}

export default function PickLanguage() {
  const { palette, shadow, gradient, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  const router = useRouter();
  // On a short phone the greeting makes room: the list used to end exactly
  // below the fourth language, with nothing to say there was a fifth.
  const short = useWindowDimensions().height < 740;
  const { lang, langPicked, setLang, markLangPicked } = useApp();
  // Luxembourgish, as originally intended. This said "de" with a note that it
  // was temporary until the dictionary carried lb entries; that condition was
  // met when the translation reached 316 of 316, and the note outlived it.
  const [selected, setSelected] = useState<Lang>(() => (langPicked ? lang : phoneLang()));

  const onConfirm = () => {
    setLang(selected);
    markLangPicked();
    router.replace("/login");
  };

  return (
    <SafeAreaView style={styles.safe}>
      <LinearGradient
        // Was three emerald literals; now the chosen accent, so the very first
        // screen of the app is already in the reader's colour.
        colors={gradient}
        style={[styles.hero, short && styles.heroShort]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      >
        {short ? null : <Text style={styles.wave}>👋</Text>}
        <Text style={styles.brand}>Wat Elo?</Text>
        {short ? null : <Text style={styles.tagline}>{t("aboutTagline", selected)}</Text>}
      </LinearGradient>

      <View style={styles.card}>
        <Text style={styles.title}>{t("chooseLanguage", selected)}</Text>
        <Text style={styles.sub}>
          Choose your language · Wiel deng Sprooch · Wähle deine Sprache · Choisissez votre langue · Escolha o seu idioma
        </Text>

        {/* The list scrolls and the button does not. Five languages are taller
            than a small phone, and nobody gets into the app past a button that
            is below the edge of the screen. */}
        <ScrollView style={styles.scroll} contentContainerStyle={styles.list}>
          {LANGS.map((opt) => {
            const isActive = selected === opt.code;
            return (
              <TouchableOpacity
                key={opt.code}
                onPress={() => setSelected(opt.code)}
                activeOpacity={0.85}
                style={[styles.row, isActive && styles.rowActive]}
                accessibilityRole="radio"
                aria-checked={isActive}
                testID={`lang-pick-${opt.code}`}
              >
                <Text style={styles.flag}>{opt.flag}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.native, isActive && styles.nativeActive]}>
                    {opt.native}
                  </Text>
                  <Text style={[styles.english, isActive && styles.englishActive]}>
                    {opt.english} · {opt.hello}
                  </Text>
                </View>
                {isActive ? (
                  <View style={styles.check}>
                    <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                  </View>
                ) : (
                  <View style={styles.dot} />
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <TouchableOpacity onPress={onConfirm} style={styles.cta} testID="lang-continue">
          <Text style={styles.ctaTxt}>{pickLang(ONBOARDING_COPY.next, selected)}</Text>
          <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (
  palette: Palette,
  shadow: ReturnType<typeof shadowFor>,
  mode: "light" | "dark",
) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: palette.background },
    hero: {
      paddingTop: 24,
      paddingBottom: 40,
      alignItems: "center",
      justifyContent: "center",
      borderBottomLeftRadius: 32,
      borderBottomRightRadius: 32,
    },
    heroShort: { paddingTop: 12, paddingBottom: 32 },
    wave: { fontSize: 44, marginBottom: 8 },
    brand: {
      fontSize: 34,
      fontWeight: "800",
      color: "#FFFFFF",
      letterSpacing: -1,
    },
    tagline: { color: "rgba(255,255,255,0.9)", fontSize: 15, lineHeight: 21, marginTop: 6, textAlign: "center", paddingHorizontal: 32, maxWidth: 360 },
    card: {
      marginTop: -20,
      marginHorizontal: 20,
      backgroundColor: palette.surface,
      borderRadius: radii.xxl,
      padding: 24,
      ...shadow.card,
      flex: 1,
    },
    title: {
      fontSize: 22,
      fontWeight: "800",
      color: palette.textPrimary,
      textAlign: "center",
    },
    sub: {
      fontSize: 12,
      color: palette.textMuted,
      textAlign: "center",
      marginTop: 6,
      marginBottom: 20,
      lineHeight: 18,
    },
    scroll: { flexGrow: 0, flexShrink: 1 },
    list: { gap: 8 },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderRadius: radii.md,
      backgroundColor: palette.surfaceMuted,
      borderWidth: 2,
      borderColor: "transparent",
    },
    rowActive: {
      backgroundColor: palette.primaryLight,
      borderColor: palette.primary,
    },
    flag: { fontSize: 32 },
    native: { fontSize: 16, fontWeight: "700", color: palette.textPrimary },
    nativeActive: { color: palette.primaryDark },
    english: { fontSize: 12, color: palette.textMuted, marginTop: 2 },
    englishActive: { color: palette.primaryDark, opacity: 0.85 },
    dot: {
      width: 22,
      height: 22,
      borderRadius: 999,
      borderWidth: 2,
      borderColor: palette.border,
    },
    check: {
      width: 22,
      height: 22,
      borderRadius: 999,
      backgroundColor: palette.primary,
      justifyContent: "center",
      alignItems: "center",
    },
    cta: {
      marginTop: 20,
      backgroundColor: palette.primary,
      borderRadius: radii.md,
      paddingVertical: 16,
      flexDirection: "row",
      justifyContent: "center",
      alignItems: "center",
      gap: 10,
      ...shadow.emerald,
    },
    ctaTxt: { color: onAccent(mode), fontSize: 16, fontWeight: "700" },
  });
