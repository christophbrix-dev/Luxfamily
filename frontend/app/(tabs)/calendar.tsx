import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppCard } from "@/src/components/AppCard";
import { Chip } from "@/src/components/Chip";
import { OfflineNote } from "@/src/components/OfflineNote";
import { LoadFailed } from "@/src/components/LoadFailed";
import { useApp } from "@/src/contexts/AppContext";
import { usePlaces } from "@/src/hooks/useLivePlaces";
import { detailHref } from "@/src/utils/toPlace";
import { MONTHS, WEEKDAYS_LONG } from "@/src/i18n/dates";
import { t } from "@/src/i18n/strings";
import { agenda, monthSpan, nextWeekendSpan, tomorrowSpan, weekendSpan, weekSpan } from "@/src/utils/agenda";
import { forReader, kidsAges } from "@/src/utils/homePicks";
import { useNow } from "@/src/hooks/useNow";
import { optionLabel } from "@/src/i18n/optionLabels";
import { isGone, todayIso } from "@/src/utils/eventDates";
import { type Palette, shadowFor } from "@/src/theme";
import { useAppPalette } from "@/src/hooks/useAppPalette";

export default function Calendar() {
  const { palette, shadow } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow), [palette, shadow]);
  const router = useRouter();
  const { lang, userProfile } = useApp();
  const [chip, setChip] = useState<"today" | "tomorrow" | "weekend" | "next" | "7days" | "month0" | "month1" | "month2">("weekend");
  const { places, loading, error, refresh } = usePlaces();

  // Darts on television and a ball until three stood between the children's
  // ideas. On for whoever named a child, and one tap shows everything.
  const ages = useMemo(() => kidsAges(userProfile.persona, userProfile.childAgeGroups), [userProfile.persona, userProfile.childAgeGroups]);
  const small = Boolean(ages?.some(([from]) => from < 15));
  const [kidsOnly, setKidsOnly] = useState(true);

  const now = useNow();
  const today = todayIso(now);
  const months = [0, 1, 2].map((ahead) => ({ id: `month${ahead}` as "month0", ...monthSpan(today, ahead) }));
  const span = chip === "today" ? { from: today, to: today } : chip === "next" ? nextWeekendSpan(today) : chip === "tomorrow" ? tomorrowSpan(today) : chip === "weekend" ? weekendSpan(today) : chip === "7days" ? weekSpan(today)
    : months[Number(chip.slice(-1))];
  const { from, to } = span;
  const { days, running } = useMemo(() => agenda(
    (places ?? []).filter((p) => !p.startDate || !isGone({ start_date: p.startDate, end_date: p.endDate, time: p.time, category: p.category }, now))
      .filter((p) => !small || !kidsOnly || forReader(p, ages)),
    { from, to }, today), [places, from, to, today, now, small, kidsOnly, ages]);

  // Names of our own: the browser's German stood in for Lëtzebuergesch here,
  // and "SAMSTAG, 2. JANUAR" is not what this app speaks.
  const dayLabel = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    const weekday = WEEKDAYS_LONG[lang][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
    const month = MONTHS[lang][m - 1];
    if (lang === "fr") return `${weekday} ${d === 1 ? "1er" : d} ${month.toLowerCase()}`;
    if (lang === "pt") return `${weekday}, ${d} de ${month.toLowerCase()}`;
    return `${weekday}, ${d}${lang === "en" ? "" : "."} ${month}`;
  };
  const groups = [
    ...days.map(([day, items]) => ({ label: dayLabel(day), items })),
    ...(running.length ? [{ label: t("stillRunning", lang), items: running }] : []),
  ];

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.headerRow}>
          <Text style={styles.h1}>{t("calendar", lang)}</Text>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
          style={styles.chipRowOuter}
        >
          <Chip
            label={optionLabel("Today", lang)}
            active={chip === "today"}
            onPress={() => setChip("today")}
            testID="cal-chip-today"
          />
          <Chip
            label={optionLabel("Tomorrow", lang)}
            active={chip === "tomorrow"}
            onPress={() => setChip("tomorrow")}
            testID="cal-chip-tomorrow"
          />
          <Chip
            label={t("thisWeekend", lang)}
            active={chip === "weekend"}
            onPress={() => setChip("weekend")}
            testID="cal-chip-weekend"
          />
          <Chip
            label={optionLabel("Next weekend", lang)}
            active={chip === "next"}
            onPress={() => setChip("next")}
            testID="cal-chip-next"
          />
          <Chip
            label={t("next7Days", lang)}
            active={chip === "7days"}
            onPress={() => setChip("7days")}
            testID="cal-chip-7days"
          />
          {months.map((m) => (
            <Chip
              key={m.id}
              label={MONTHS[lang][m.month]}
              active={chip === m.id}
              onPress={() => setChip(m.id)}
              testID={`cal-chip-${m.id}`}
            />
          ))}
        </ScrollView>

        {small ? (
          <View style={styles.kidsRow}>
            <Chip
              label={`${kidsOnly ? "✓ " : ""}${optionLabel("Kids", lang)}`}
              active={kidsOnly}
              onPress={() => setKidsOnly((on) => !on)}
              testID="cal-chip-kids"
            />
          </View>
        ) : null}
        {/* The chosen chip may lie outside the screen: "1 idea" looked like all there is. */}
        <Text style={styles.spanTxt} testID="cal-span">{from === to ? dayLabel(from) : `${dayLabel(from)} – ${dayLabel(to)}`}</Text>

        <OfflineNote />
        {loading ? (
          <ActivityIndicator color={palette.primary} style={{ marginTop: 32 }} />
        ) : !places && error ? (
          <LoadFailed onRetry={refresh} />
        ) : groups.length === 0 ? (
          <View style={styles.groupList}>
            <Text style={styles.groupLabel}>{t(small && kidsOnly ? "childrenOnlyOff" : "nothingInSpan", lang)}</Text>
            {small && kidsOnly ? (
              <Chip label={t("showEverything", lang)} active={false} onPress={() => setKidsOnly(false)} testID="cal-show-all" />
            ) : null}
          </View>
        ) : (
          <View style={styles.groupList}>
            {groups.map((g) => (
              <View key={g.label} style={styles.group}>
                <Text style={styles.groupLabel}>{g.label}</Text>
                <View style={styles.groupItems}>
                  {g.items.filter(Boolean).map((p) => (
                    <AppCard
                      key={p.id}
                      item={p}
                      onPress={() => router.push(detailHref(p))}
                    />
                  ))}
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (palette: Palette, shadow: ReturnType<typeof shadowFor>) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.background },
  scroll: { padding: 20, paddingBottom: 36 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  h1: { fontSize: 30, fontWeight: "800", color: palette.textPrimary, letterSpacing: -0.5 },
// flexShrink: 0 because maxHeight does not stop a flex child from being
  // squeezed — it only caps how tall it may grow. React Native Web gives
  // every view flexShrink: 1, so this row collapsed to 10px and the filter
  // chips were simply not on screen.
  chipRowOuter: { marginTop: 18, marginBottom: 4, maxHeight: 56, flexShrink: 0, marginHorizontal: -20 },
  chipRow: { gap: 8, alignItems: "center", height: 56, paddingHorizontal: 20 },
  kidsRow: { flexDirection: "row", marginTop: 4 },
  spanTxt: { marginTop: 6, fontSize: 15, fontWeight: "600", color: palette.textSecondary },
  groupList: { marginTop: 14, gap: 28 },
  group: { gap: 12 },
  groupLabel: {
    fontSize: 16,
    fontWeight: "700",
    color: palette.textPrimary,
  },
  groupItems: { gap: 14 },
});
