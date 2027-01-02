import { Ionicons } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useApp } from "@/src/contexts/AppContext";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { t } from "@/src/i18n/strings";
import { type Palette } from "@/src/theme";

type Tab = {
  key: "home" | "explore" | "events" | "saved" | "calendar" | "profile";
  href:
    | "/(tabs)/home"
    | "/(tabs)/explore"
    | "/(tabs)/events"
    | "/(tabs)/saved"
    | "/(tabs)/calendar"
    | "/(tabs)/profile";
  icon: keyof typeof Ionicons.glyphMap;
  iconFocused: keyof typeof Ionicons.glyphMap;
};

const TABS: Tab[] = [
  { key: "home", href: "/(tabs)/home", icon: "home-outline", iconFocused: "home" },
  { key: "explore", href: "/(tabs)/explore", icon: "search-outline", iconFocused: "search" },
  { key: "events", href: "/(tabs)/events", icon: "sparkles-outline", iconFocused: "sparkles" },
  { key: "saved", href: "/(tabs)/saved", icon: "heart-outline", iconFocused: "heart" },
  {
    key: "calendar",
    href: "/(tabs)/calendar",
    icon: "calendar-outline",
    iconFocused: "calendar",
  },
  { key: "profile", href: "/(tabs)/profile", icon: "person-outline", iconFocused: "person" },
];

export function BottomTabBar() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { lang } = useApp();
  const { palette } = useAppPalette();
  // Six names beside each other: at 320 points "Explorer" ran into "Événements".
  const { width } = useWindowDimensions();
  const small = width < 360 ? 9 : width < 400 ? 10 : 11;
  const styles = useMemo(() => makeStyles(palette), [palette]);

  return (
    <View
      style={[
        styles.wrap,
        { paddingBottom: Math.max(insets.bottom, 10) },
      ]}
      testID="bottom-tab-bar"
    >
      {TABS.map((tab) => {
        const active = pathname.includes(tab.key);
        return (
          <Pressable
            key={tab.key}
            onPress={() => router.replace(tab.href)}
            style={styles.item}
            accessibilityRole="tab"
            aria-selected={active}
            accessibilityLabel={t(tab.key, lang)}
            testID={`tab-${tab.key}`}
          >
            <Ionicons
              name={active ? tab.iconFocused : tab.icon}
              size={22}
              color={active ? palette.primary : palette.textMuted}
            />
            <Text style={[styles.label, { fontSize: small, letterSpacing: small < 11 ? -0.3 : 0 }, active && styles.labelActive]} numberOfLines={1}>
              {t(tab.key, lang)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (palette: Palette) =>
  StyleSheet.create({
    wrap: {
      flexDirection: "row",
      // Was rgba(255,255,255,0.98) — a literal white, so the bar stayed white
      // across the bottom of every dark screen. It is the one element a reader
      // sees on all six tabs, which is why it was the first thing noticed.
      backgroundColor: palette.surface,
      borderTopWidth: 1,
      borderTopColor: palette.borderSoft,
      paddingTop: 10,
      paddingHorizontal: 2,
    },
    item: {
      // By its own length: "Événements" needs more than "Profil".
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: "auto",
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
      paddingVertical: 4,
    },
    label: { fontSize: 11, color: palette.textMuted, fontWeight: "500" },
    // Not bolder than that: in bold "Événements" was cut off on its own tab.
    labelActive: { color: palette.primary, fontWeight: "600" },
  });
