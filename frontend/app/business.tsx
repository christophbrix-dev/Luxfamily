import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useState, useMemo } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useApp } from "@/src/contexts/AppContext";
import { t } from "@/src/i18n/strings";
import { onAccent, radii, type Palette, shadowFor } from "@/src/theme";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { api } from "@/src/utils/api";

export default function Business() {
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  const router = useRouter();
  const [name, setName] = useState("");
  const [venue, setVenue] = useState("");
  const [email, setEmail] = useState("");
  const [ig, setIg] = useState("");
  const [fb, setFb] = useState("");
  const [website, setWebsite] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [failed, setFailed] = useState(false);
  const [problem, setProblem] = useState<"bizMissing" | "bizBadEmail" | null>(null);
  const { lang } = useApp();

  const [sending, setSending] = useState(false);
  const submit = async () => {
    if (sending) return;
    // An empty form used to do nothing at all, and a mistyped address came back
    // as "try again later".
    const missing = !name.trim() || !email.trim() || !venue.trim();
    const problem = missing ? "bizMissing" : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) ? null : "bizBadEmail";
    setProblem(problem);
    setFailed(false);
    if (problem) return;
    setSending(true);
    try {
      await api.submitPartner({
        name: name.trim(),
        venue: venue.trim(),
        email: email.trim(),
        website: website.trim(),
        instagram: ig.trim(),
        facebook: fb.trim(),
      });
      setSubmitted(true);
    } catch {
      // This used to open a mail to an address on a domain that does not
      // exist, and then showed "Submission sent" either way.
      setFailed(true);
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.topbar}>
          <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/home"))} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t("back", lang)} testID="business-back">
            <Ionicons name="chevron-back" size={20} color={palette.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.h1}>{t("forBusinesses", lang)}</Text>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.intro}>
            <View style={styles.introBadge}>
              <Ionicons name="business-outline" size={20} color={palette.primaryDark} />
            </View>
            <Text style={styles.introTitle}>{t("bizIntroTitle", lang)}</Text>
            <Text style={styles.introTxt}>{t("bizIntro", lang)}</Text>
          </View>

          {submitted ? (
            <View style={styles.successCard}>
              <Ionicons name="checkmark-circle" size={40} color={palette.primary} />
              <Text style={styles.successTitle}>{t("bizSentTitle", lang)}</Text>
              <Text style={styles.successTxt}>{t("bizSent", lang)}</Text>
            </View>
          ) : (
            <>
              <View style={styles.formCard}>
                <Field label={t("bizName", lang)} value={name} onChange={setName} testID="biz-name" />
                <Field label={t("bizVenue", lang)} value={venue} onChange={setVenue} testID="biz-venue" />
                <Field
                  label={t("bizEmail", lang)}
                  value={email}
                  onChange={setEmail}
                  keyboardType="email-address"
                  testID="biz-email"
                />
                <Field
                  label={t("bizWebsite", lang)}
                  value={website}
                  onChange={setWebsite}
                  placeholder="https://..."
                  testID="biz-website"
                />
                <Field
                  label={t("bizInstagram", lang)}
                  value={ig}
                  onChange={setIg}
                  placeholder="@…"
                  testID="biz-ig"
                />
                <Field
                  label={t("bizFacebook", lang)}
                  value={fb}
                  onChange={setFb}
                  placeholder="facebook.com/…"
                  testID="biz-fb"
                />
                {problem ? (
                  <Text style={styles.failedTxt} testID="biz-problem">{t(problem, lang)}</Text>
                ) : null}
                {failed ? (
                  <Text style={styles.failedTxt} testID="biz-failed">{t("bizFailed", lang)}</Text>
                ) : null}
                <TouchableOpacity onPress={submit} disabled={sending} style={[styles.cta, sending && { opacity: 0.6 }]} accessibilityRole="button" aria-busy={sending} testID="biz-submit">
                  <Text style={styles.ctaTxt}>{t(sending ? "sending" : "bizSend", lang)}</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.reality}>
                <Ionicons name="information-circle-outline" size={16} color={palette.textSecondary} />
                <Text style={styles.realityTxt}>{t("bizNoMeta", lang)}</Text>
              </View>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  keyboardType,
  testID,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "email-address";
  testID?: string;
}) {
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        accessibilityLabel={label}
        placeholderTextColor={palette.textMuted}
        style={styles.input}
        autoCapitalize={keyboardType === "email-address" ? "none" : "sentences"}
        keyboardType={keyboardType ?? "default"}
        testID={testID}
      />
    </View>
  );
}

const makeStyles = (palette: Palette, shadow: ReturnType<typeof shadowFor>, mode: "light" | "dark") => StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.background },
  topbar: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: palette.borderSoft,
  },
  iconBtn: { width: 38, height: 38, borderRadius: 19, justifyContent: "center", alignItems: "center" },
  h1: { flex: 1, fontSize: 18, fontWeight: "800", color: palette.textPrimary },
  scroll: { padding: 20, gap: 18 },
  intro: { gap: 10, paddingBottom: 4 },
  introBadge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: palette.primaryLight,
    justifyContent: "center",
    alignItems: "center",
  },
  introTitle: { fontSize: 20, fontWeight: "800", color: palette.textPrimary },
  introTxt: { fontSize: 13, color: palette.textSecondary, lineHeight: 19 },
  formCard: { backgroundColor: palette.surface, borderRadius: radii.lg, padding: 18, gap: 12, ...shadow.soft },
  label: { fontSize: 12, fontWeight: "700", color: palette.textSecondary },
  input: {
    backgroundColor: palette.surfaceMuted,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: palette.textPrimary,
  },
  cta: {
    marginTop: 6,
    backgroundColor: palette.primary,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: "center",
    ...shadow.emerald,
  },
  failedTxt: { color: palette.red, fontSize: 13, lineHeight: 19 },
  ctaTxt: { color: onAccent(mode), fontWeight: "700", fontSize: 15 },
  reality: {
    flexDirection: "row",
    gap: 8,
    alignItems: "flex-start",
    backgroundColor: palette.surfaceMuted,
    padding: 14,
    borderRadius: radii.md,
  },
  realityTxt: { flex: 1, fontSize: 12, color: palette.textSecondary, lineHeight: 18 },
  successCard: {
    alignItems: "center",
    gap: 10,
    backgroundColor: palette.surface,
    padding: 30,
    borderRadius: radii.lg,
    ...shadow.soft,
  },
  successTitle: { fontSize: 18, fontWeight: "800", color: palette.textPrimary, marginTop: 4 },
  successTxt: { color: palette.textSecondary, textAlign: "center", lineHeight: 20 },
});
