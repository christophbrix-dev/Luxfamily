import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { townIn } from "@/src/data/lbTowns";
import { BUDGET_OPTIONS, PERSONAS } from "@/src/data/onboarding";
import { agesInWords } from "@/src/i18n/childAge";
import { useApp } from "@/src/contexts/AppContext";
import type { Lang } from "@/src/data/places";
import { ConfirmDialog } from "@/src/components/ConfirmDialog";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { t } from "@/src/i18n/strings";
import { pickLang } from "@/src/i18n/pickLang";
import { radii, type Palette } from "@/src/theme";
import { deleteAccountOnServer } from "@/src/utils/api";

// Lëtzebuergesch first, and present at all: this list had three entries while
// the dictionary was complete in four, so somebody who chose Luxembourgish on
// the welcome screen could never get back to it, and somebody who did not see
// that screen never learned the app speaks it. The country's own language is
// not the one to leave out of a Luxembourg family app.
const LANGS: { code: Lang; label: string; flag: string }[] = [
  { code: "lb", label: "Lëtzebuergesch", flag: "🇱🇺" },
  { code: "de", label: "Deutsch", flag: "🇩🇪" },
  { code: "fr", label: "Français", flag: "🇫🇷" },
  { code: "pt", label: "Português", flag: "🇵🇹" },
  { code: "en", label: "English", flag: "🇬🇧" },
];

export default function Profile() {
  const router = useRouter();
  const { lang, setLang, user, signOutUser, forgetEverything, saved, theme, setTheme, userProfile } = useApp();
  // Without an account there is nothing to sign out of and none to delete, only
  // what is stored on this phone. The words say which of the two it is.
  const guest = !user || user.guest === true;

  // Deleting an account is the one irreversible thing this screen can do, and
  // until now it asked with `window.confirm` — which does not exist on a
  // phone. The expression fell through to `: true` there, so on iOS and
  // Android a single tap deleted the account with no question at all. On the
  // web it asked, in a browser dialog that looks nothing like the app.
  const [askingToDelete, setAskingToDelete] = useState(false);

  const [deleteFailed, setDeleteFailed] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // The server first. Unless it confirms, the phone keeps everything and the
  // screen says so: forgetting the phone alone would leave the account behind,
  // with nobody signed in any more who could ask again. No answer does not mean
  // "not deleted" either, it may only have got lost, so the words claim neither.
  const deleteAccount = useCallback(async () => {
    setAskingToDelete(false);
    setDeleteFailed(false);
    const token = await (await import("@/src/utils/googleAuth")).sessionStorage.get();
    if (token) {
      setDeleting(true);
      const done = await deleteAccountOnServer(token).then((r) => r.ok, () => false);
      setDeleting(false);
      if (!done) {
        setDeleteFailed(true);
        return;
      }
    }
    await forgetEverything();
    router.replace({ pathname: "/login", params: { deleted: "1" } });
  }, [forgetEverything, router]);
  const { palette, shadow } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow), [palette, shadow]);
  const initial = (user?.name?.[0] ?? "U").toUpperCase();

  const personaLabel = (() => {
    if (userProfile.persona === "skipped") return t("notSet", lang);
    if (!userProfile.persona) return t("notSet", lang);
    // Look up the human label from PERSONAS data.
    //
    // This used to be an inline require(), with a comment saying it avoided a
    // top-of-file import cycle. There is no cycle: onboarding.ts imports one
    // type from places.ts, and places.ts imports nothing at all. The require
    // also carried a disable for a rule that was not the one firing.
    const p = PERSONAS.find((x) => x.id === userProfile.persona);
    return pickLang(p?.labels, lang) ?? t("notSet", lang);
  })();

  const answers = !userProfile.persona || userProfile.persona === "skipped" ? [] : [
    ...(userProfile.persona === "family" ? [{ edit: "ages", icon: "happy-outline" as const, label: t("age", lang), value: agesInWords(userProfile.childAgeGroups, lang) }] : []),
    { edit: "cantons", icon: "location-outline" as const, label: t("cantonKind", lang), value: userProfile.preferredCantons.map((c) => townIn(lang, c)).join(", ") || t("allCantons", lang) },
    { edit: "budget", icon: "wallet-outline" as const, label: t("budgetWord", lang), value: pickLang(BUDGET_OPTIONS.find((b) => b.id === userProfile.budget)?.labels, lang) ?? "" },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={styles.h1}>{t("profile", lang)}</Text>

        <View style={styles.userCard}>
          <View style={styles.avatar}>
            {guest ? <Ionicons name="person-outline" size={26} color={palette.primaryDark} />
              : <Text style={styles.avatarTxt}>{initial}</Text>}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.userName}>{guest ? t("noAccount", lang) : user.name}</Text>
            <Text style={styles.userSub}>{guest ? t("favouritesStay", lang) : user.email}</Text>
          </View>
        </View>

        <View style={styles.statsRow}>
          <TouchableOpacity style={styles.stat} onPress={() => router.replace("/(tabs)/saved")} accessibilityRole="link" testID="profile-saved">
            <Text style={styles.statVal}>{saved.length}</Text>
            <Text style={styles.statLabel}>{t(saved.length === 1 ? "savedOne" : "saved", lang)}</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionLabel}>{t("language", lang)}</Text>
        <View style={styles.langCard}>
          {LANGS.map((l) => (
            <TouchableOpacity
              key={l.code}
              onPress={() => setLang(l.code)}
              accessibilityRole="radio"
              aria-checked={lang === l.code}
              style={[styles.langRow, lang === l.code && styles.langRowActive]}
              testID={`profile-lang-${l.code}`}
            >
              <Text style={styles.langFlag}>{l.flag}</Text>
              <Text style={styles.langLabel}>{l.label}</Text>
              <View style={{ flex: 1 }} />
              {lang === l.code ? (
                <Ionicons name="checkmark-circle" size={22} color={palette.primary} />
              ) : (
                <Ionicons name="ellipse-outline" size={22} color={palette.textMuted} />
              )}
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.sectionLabel}>{t("settings", lang)}</Text>
        <View style={styles.settingsCard}>
          <TouchableOpacity
            style={styles.settingsRow}
            onPress={() => router.push({ pathname: "/onboarding", params: { edit: "persona" } })}
            accessibilityRole="link"
            testID="profile-row-personalization"
          >
            <View style={styles.settingsIcon}>
              <Ionicons name="sparkles-outline" size={18} color={palette.primary} />
            </View>
            <Text style={styles.settingsTxt}>{t("personalization", lang)}</Text>
            <View style={{ flex: 1 }} />
            <Text style={styles.answer} numberOfLines={1}>{personaLabel}</Text>
            <Ionicons name="chevron-forward" size={18} color={palette.textMuted} />
          </TouchableOpacity>
          {/* Each answer by itself: another canton took seven taps through all the questions. */}
          {answers.map((row) => (
            <TouchableOpacity
              key={row.edit}
              style={styles.settingsRow}
              onPress={() => router.push({ pathname: "/onboarding", params: { edit: row.edit } })}
              accessibilityRole="link"
              testID={`profile-answer-${row.edit}`}
            >
              <View style={styles.settingsIcon}>
                <Ionicons name={row.icon} size={18} color={palette.primary} />
              </View>
              <Text style={styles.settingsTxt}>{row.label}</Text>
              <View style={{ flex: 1 }} />
              <Text style={styles.answer} numberOfLines={1}>{row.value}</Text>
              <Ionicons name="chevron-forward" size={18} color={palette.textMuted} />
            </TouchableOpacity>
          ))}
          {[
            { icon: "color-palette-outline" as const, label: t("colour", lang), to: "/preferences" as const },
            { icon: "business-outline" as const, label: t("forBusinesses", lang), to: "/business" as const },
            { icon: "information-circle-outline" as const, label: t("about", lang), to: "/about" as const },
          ].map((row) => (
            <TouchableOpacity
              key={row.label}
              style={styles.settingsRow}
              onPress={() => router.push(row.to)}
              accessibilityRole="link"
              testID={`profile-row-${row.label.toLowerCase().replace(/\s+/g, "-")}`}
            >
              <View style={styles.settingsIcon}>
                <Ionicons name={row.icon} size={18} color={palette.primary} />
              </View>
              <Text style={styles.settingsTxt}>{row.label}</Text>
              <View style={{ flex: 1 }} />
              <Ionicons name="chevron-forward" size={18} color={palette.textMuted} />
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.sectionLabel}>{t("appearance", lang)}</Text>
        <View style={styles.langCard}>
          {(["light", "dark", "system"] as const).map((mode, idx) => (
            <TouchableOpacity
              key={mode}
              onPress={() => setTheme(mode)}
              accessibilityRole="radio"
              aria-checked={theme === mode}
              style={[styles.langRow, theme === mode && styles.langRowActive, idx === 2 && { borderBottomWidth: 0 }]}
              testID={`profile-theme-${mode}`}
            >
              <Ionicons
                name={mode === "light" ? "sunny-outline" : mode === "dark" ? "moon-outline" : "phone-portrait-outline"}
                size={20}
                color={palette.primary}
              />
              <Text style={styles.langLabel}>
                {mode === "light" ? t("themeLight", lang) : mode === "dark" ? t("themeDarkBeta", lang) : t("themeSystem", lang)}
              </Text>
              <View style={{ flex: 1 }} />
              {theme === mode ? (
                <Ionicons name="checkmark-circle" size={22} color={palette.primary} />
              ) : (
                <Ionicons name="ellipse-outline" size={22} color={palette.textMuted} />
              )}
            </TouchableOpacity>
          ))}
        </View>

        {guest ? (
          // The way back to an account, and for somebody whose session ran out
          // the only way to delete it.
          <TouchableOpacity
            onPress={() => router.push("/login")}
            style={styles.signOutBtn}
            accessibilityRole="button"
            testID="sign-in-btn"
          >
            <Ionicons name="logo-google" size={18} color={palette.primary} />
            <Text style={[styles.signOutTxt, { color: palette.primary }]}>{t("continueWithGoogle", lang)}</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            disabled={deleting}
            onPress={() => {
              signOutUser();
              router.replace("/login");
            }}
            style={styles.signOutBtn}
            accessibilityRole="button"
            testID="sign-out-btn"
          >
            <Ionicons name="log-out-outline" size={18} color={palette.red} />
            <Text style={styles.signOutTxt}>{t("signOut", lang)}</Text>
          </TouchableOpacity>
        )}

        {deleteFailed ? (
          <Text style={styles.deleteFailed} testID="delete-failed">{t("deleteFailed", lang)}</Text>
        ) : null}
        <TouchableOpacity
          onPress={() => setAskingToDelete(true)}
          accessibilityRole="button"
          disabled={deleting}
          accessibilityState={{ disabled: deleting, busy: deleting }}
          style={styles.deleteAccountBtn}
          testID="delete-account-btn"
        >
          {deleting ? <ActivityIndicator size="small" color={palette.textSecondary} />
            : <Ionicons name="trash-outline" size={16} color={palette.textMuted} />}
          <Text style={styles.deleteAccountTxt}>
            {t(guest ? "deleteMyData" : "deleteAccount", lang)}
          </Text>
        </TouchableOpacity>
      </ScrollView>

      <ConfirmDialog
        open={askingToDelete}
        title={t(guest ? "deleteMyData" : "deleteAccount", lang)}
        message={t(guest ? "confirmDeleteData" : "confirmDelete", lang)}
        confirmLabel={t("delete", lang)}
        cancelLabel={t("cancel", lang)}
        destructive
        onConfirm={deleteAccount}
        onCancel={() => setAskingToDelete(false)}
      />
    </SafeAreaView>
  );
}

const makeStyles = (palette: Palette, shadow: ReturnType<typeof import("@/src/theme").shadowFor>) =>
  StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.background },
  scroll: { padding: 20, paddingBottom: 36 },
  h1: { fontSize: 30, fontWeight: "800", color: palette.textPrimary, letterSpacing: -0.5 },
  answer: { flexShrink: 1, maxWidth: 150, textAlign: "right", fontSize: 13, color: palette.textSecondary, marginRight: 8 },
  userCard: {
    marginTop: 18,
    backgroundColor: palette.surface,
    borderRadius: radii.xl,
    padding: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    ...shadow.soft,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: palette.primaryLight,
    justifyContent: "center",
    alignItems: "center",
  },
  avatarTxt: { color: palette.primaryDark, fontWeight: "800", fontSize: 22 },
  userName: { fontSize: 17, fontWeight: "700", color: palette.textPrimary },
  userSub: { fontSize: 13, color: palette.textSecondary, marginTop: 2 },
  statsRow: {
    marginTop: 14,
    flexDirection: "row",
    backgroundColor: palette.surface,
    borderRadius: radii.xl,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "space-around",
    ...shadow.soft,
  },
  stat: { alignItems: "center", flex: 1 },
  statVal: { fontSize: 22, fontWeight: "800", color: palette.textPrimary },
  statLabel: { fontSize: 13, color: palette.textSecondary, marginTop: 2 },
  sectionLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: palette.textSecondary,
    marginTop: 24,
    marginBottom: 10,
    paddingLeft: 4,
  },
  langCard: {
    backgroundColor: palette.surface,
    borderRadius: radii.xl,
    overflow: "hidden",
    ...shadow.soft,
  },
  langRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: palette.borderSoft,
  },
  langRowActive: { backgroundColor: palette.primaryLight + "55" },
  langFlag: { fontSize: 22 },
  langLabel: { fontSize: 15, fontWeight: "600", color: palette.textPrimary },
  settingsCard: {
    backgroundColor: palette.surface,
    borderRadius: radii.xl,
    overflow: "hidden",
    ...shadow.soft,
  },
  settingsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: palette.borderSoft,
  },
  settingsIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: palette.primaryLight,
    justifyContent: "center",
    alignItems: "center",
  },
  settingsTxt: { fontSize: 14, fontWeight: "600", color: palette.textPrimary },
  signOutBtn: {
    marginTop: 28,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    paddingVertical: 14,
  },
  signOutTxt: { color: palette.red, fontWeight: "700", fontSize: 14 },
  deleteFailed: { marginTop: 14, fontSize: 14, lineHeight: 20, color: palette.textPrimary, textAlign: "center" },
  deleteAccountBtn: {
    marginTop: 4,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
  },
  deleteAccountTxt: {
    color: palette.textMuted,
    fontWeight: "600",
    fontSize: 12,
  },
});