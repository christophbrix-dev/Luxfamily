import React, { useMemo } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { Chip } from "@/src/components/Chip";
import { useApp } from "@/src/contexts/AppContext";
import { agesInWords } from "@/src/i18n/childAge";
import { AGE_OPTIONS, CATEGORIES, DATE_OPTIONS, DISTANCE_OPTIONS } from "@/src/data/places";
import { optionLabel } from "@/src/i18n/optionLabels";
import { t } from "@/src/i18n/strings";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { onAccent, type Palette, radii, shadowFor, spacing } from "@/src/theme";

// No indoor/outdoor here. In December 2026 all 807 upcoming events were stored
// as plain "Event", so "Dobannen" answered with nothing, always. The
// server still understands the question, for the day we know the answer.
//
// Nor wheelchair, sensory friendly or free parking, for the same reason: not
// one event says so. "Rollstull" then answers "0", and a family reads that as
// "nothing here is for us" when the truth is that nobody has told us.
export type Filters = {
  /** Any of AGE_OPTIONS; none is every age. */
  age: string[];
  category: string[];
  date: string;
  /** One of DISTANCE_OPTIONS. "Anywhere" by default — see below. */
  distance: string;
};

export const DEFAULT_FILTERS: Filters = {
  age: [],
  category: [],
  date: "Anytime",
  // Not a radius by default. Defaulting to "10 km" would mean the app either
  // raises a location prompt nobody asked for on first launch, or silently
  // shows an unfiltered list while a chip claims otherwise.
  distance: "Anywhere",
};

type Props = {
  open: boolean;
  filters: Filters;
  onChange: (f: Filters) => void;
  onClose: () => void;
  /**
   * Whether the app knows where the user is, and how to ask.
   *
   * Passed in rather than read here so the sheet stays a presentational
   * component and the screen keeps one source of position.
   */
  /** How many the choice leads to; left out while it is being asked. */
  count?: number;
  hasLocation?: boolean;
  /** The town distances are measured from where there is no position. */
  measuredFrom?: string | null;
  /** The categories something is filed under; null while unknown. */
  present?: ReadonlySet<string> | null;
  onRequestLocation?: () => void;
};

export function FilterSheet({
  open,
  filters,
  onChange,
  onClose,
  count,
  hasLocation = false,
  measuredFrom = null,
  present = null,
  onRequestLocation,
}: Props) {
  const { lang, userProfile } = useApp();
  // What the reader said at the beginning, in one tap rather than in groups of ours.
  const own = userProfile.persona === "family" ? userProfile.childAgeGroups : [];
  const ownOn = own.length > 0 && own.length === filters.age.length && own.every((age) => filters.age.includes(age));
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  // A radius that is chosen but cannot be applied. The chip stays lit — the
  // user did choose it — and the sheet says plainly that it is not in effect,
  // with the one button that would make it work.
  const radiusIdle = filters.distance !== "Anywhere" && !hasLocation;

  return (
    <Modal
      animationType="slide"
      transparent
      visible={open}
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.sheet} testID="filter-sheet">
        <View style={styles.handle} />
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={onClose}
            hitSlop={10}
            style={styles.closeBtn}
            accessibilityRole="button"
            accessibilityLabel={t("close", lang)}
            testID="filter-close-btn"
          >
            <Text style={styles.closeTxt}>✕</Text>
          </TouchableOpacity>
          <Text style={styles.title}>{t("filter", lang)}</Text>
          <TouchableOpacity
            onPress={() => onChange(DEFAULT_FILTERS)}
            testID="filter-reset-btn"
          >
            <Text style={styles.resetTxt}>{t("reset", lang)}</Text>
          </TouchableOpacity>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
          <Section label={t("age", lang)}>
            {own.length ? (
              <Chip
                label={t("yourChildren", lang).replace("{ages}", agesInWords(own, lang))}
                active={ownOn}
                onPress={() => onChange({ ...filters, age: ownOn ? [] : own })}
                testID="filter-age-own"
              />
            ) : null}
            {AGE_OPTIONS.map((a) => (
              <Chip
                key={a}
                label={optionLabel(a, lang)}
                active={!ownOn && filters.age.includes(a)}
                onPress={() =>
                  onChange({
                    ...filters,
                    age: ownOn ? [a] : filters.age.includes(a) ? filters.age.filter((x) => x !== a) : [...filters.age, a],
                  })
                }
                testID={`filter-age-${a}`}
              />
            ))}
          </Section>

          <Section label={t("date", lang)}>
            {DATE_OPTIONS.map((d) => (
              <Chip
                key={d}
                label={optionLabel(d, lang)}
                active={filters.date === d}
                onPress={() => onChange({ ...filters, date: d })}
                testID={`filter-date-${d}`}
              />
            ))}
          </Section>

          <Section label={t("distance", lang)}>
            {DISTANCE_OPTIONS.map((d) => (
              <Chip
                key={d}
                label={d === "Anywhere" ? t("anywhere", lang) : d}
                active={filters.distance === d}
                onPress={() => {
                  onChange({ ...filters, distance: d });
                  // Asking at the moment a radius is picked is the one point
                  // where the prompt is obviously the user's own doing.
                  if (d !== "Anywhere" && !hasLocation) onRequestLocation?.();
                }}
                testID={`filter-distance-${d}`}
              />
            ))}
          </Section>

          {filters.distance !== "Anywhere" && hasLocation && measuredFrom ? (
            <Text style={styles.noticeTxt} testID="filter-measured-from">{t("withinOf", lang).replace("{town}", measuredFrom)}</Text>
          ) : null}
          {radiusIdle ? (
            <View style={styles.notice} testID="filter-distance-notice">
              <Text style={styles.noticeTxt}>{t("distanceNoLocation", lang)}</Text>
              {onRequestLocation ? (
                <TouchableOpacity
                  onPress={onRequestLocation}
                  testID="filter-distance-share-location"
                >
                  <Text style={styles.noticeAction}>{t("shareLocation", lang)}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          <Section label={t("category", lang)}>
            {CATEGORIES.filter((c) => !present || present.has(c) || filters.category.includes(c)).map((c) => {
              const active = filters.category.includes(c);
              return (
                <Chip
                  key={c}
                  label={optionLabel(c, lang)}
                  active={active}
                  onPress={() =>
                    onChange({
                      ...filters,
                      category: active
                        ? filters.category.filter((x) => x !== c)
                        : [...filters.category, c],
                    })
                  }
                  testID={`filter-category-${c}`}
                />
              );
            })}
          </Section>
        </ScrollView>

        <TouchableOpacity
          onPress={onClose}
          style={styles.cta}
          activeOpacity={0.9}
          testID="filter-show-results-btn"
        >
          <Text style={styles.ctaTxt}>{count === undefined ? t("showResults", lang) : count === 1 ? t("showOne", lang) : t("showCount", lang).replace("{n}", String(count))}</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  return (
    <View style={{ marginBottom: spacing.xxl }}>
      <Text style={styles.sectionLabel}>{label}</Text>
      <View style={styles.chipRow}>{children}</View>
    </View>
  );
}

const makeStyles = (palette: Palette, shadow: ReturnType<typeof shadowFor>, mode: "light" | "dark") =>
  StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(15, 23, 42, 0.45)" },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: palette.surface,
    borderTopLeftRadius: radii.xxl,
    borderTopRightRadius: radii.xxl,
    paddingHorizontal: 22,
    paddingTop: 14,
    paddingBottom: 36,
    maxHeight: "82%",
    ...shadow.card,
  },
  handle: {
    width: 56,
    height: 5,
    borderRadius: 999,
    backgroundColor: palette.border,
    alignSelf: "center",
    marginBottom: 18,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 22,
  },
  closeBtn: { width: 44, height: 44, justifyContent: "center", alignItems: "center" },
  closeTxt: { fontSize: 16, color: palette.textSecondary },
  title: { fontSize: 19, fontWeight: "700", color: palette.textPrimary },
  resetTxt: { color: palette.primary, fontWeight: "600", fontSize: 14 },
  body: { paddingBottom: 24 },
  sectionLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: palette.textPrimary,
    marginBottom: 12,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  notice: {
    marginTop: -spacing.xxl + 12,
    marginBottom: spacing.xxl,
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: palette.surfaceMuted,
    gap: 6,
  },
  noticeTxt: { fontSize: 13, color: palette.textSecondary, lineHeight: 18 },
  noticeAction: { fontSize: 13, fontWeight: "700", color: palette.primary },
  cta: {
    backgroundColor: palette.primary,
    paddingVertical: 16,
    borderRadius: 18,
    alignItems: "center",
    ...shadow.emerald,
  },
  ctaTxt: { color: onAccent(mode), fontSize: 16, fontWeight: "700" },
});
