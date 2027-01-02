import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppCard } from "@/src/components/AppCard";
import { Chip } from "@/src/components/Chip";
import { OfflineNote } from "@/src/components/OfflineNote";
import { LoadFailed } from "@/src/components/LoadFailed";
import { LocationNote } from "@/src/components/LocationNote";
import { PickTiles } from "@/src/components/PickTiles";
import { WeatherWidget } from "@/src/components/WeatherWidget";
import { useApp } from "@/src/contexts/AppContext";
import { usePlaces } from "@/src/hooks/useLivePlaces";
import { useUserLocation } from "@/src/hooks/useUserLocation";
import { isGone, todayIso, tooLateToday } from "@/src/utils/eventDates";
import { useNow } from "@/src/hooks/useNow";
import { forReader, agesText, HOME_CHIPS, type HomeChip, type KidsAges, homePicks, kidsAges, notRuledOut, openFrom, tooDear } from "@/src/utils/homePicks";
import { agesInWords, asked } from "@/src/i18n/childAge";
import { BUDGET_LIMITS, likes } from "@/src/utils/personalization";
import { cantonAffinity } from "@/src/utils/cantons";
import { soldOut } from "@/src/utils/eventLists";
import { hasOwnPhoto } from "@/src/utils/photo";
import { detailHref } from "@/src/utils/toPlace";
import type { Lang } from "@/src/data/places";
import { PERSONAS } from "@/src/data/onboarding";
import { PICK_SIGNS } from "@/src/data/picks";
import { optionLabel } from "@/src/i18n/optionLabels";
import { pickLang } from "@/src/i18n/pickLang";
import { t } from "@/src/i18n/strings";
import { type Palette, radii, shadowFor } from "@/src/theme";
import { useAppPalette } from "@/src/hooks/useAppPalette";

function greetingKey(): "goodMorning" | "goodAfternoon" | "goodEvening" {
  const h = new Date().getHours();
  if (h < 12) return "goodMorning";
  if (h < 18) return "goodAfternoon";
  return "goodEvening";
}

/** "vu véier", but "vun null" and "vun néng": the n stays before those two. */
function kidsLine(kids: NonNullable<KidsAges>, lang: Lang): string {
  const from = openFrom(kids);
  if (from !== null) return t("forKidsFrom", lang).replace("{age}", String(from));
  const ages = agesText(kids);
  const line = t("forKidsAged", lang).replace("{ages}", ages);
  return lang === "lb" && /^[09]/.test(ages) ? line.replace(" vu ", " vun ") : line;
}

const dated = (p: { startDate?: string; endDate?: string | null; time?: string; category?: readonly string[] }) =>
  ({ start_date: p.startDate ?? "", end_date: p.endDate, time: p.time, category: p.category });

export default function Home() {
  const { palette, shadow } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow), [palette, shadow]);
  const router = useRouter();
  const { lang, user, userProfile } = useApp();
  const [chip, setChip] = useState<HomeChip>("All");
  const { places, loading, error, hasLocation, refresh } = usePlaces();
  const { status: locationStatus, request: requestLocation } = useUserLocation();

  const ages = useMemo(
    () => kidsAges(userProfile.persona, userProfile.childAgeGroups),
    [userProfile.persona, userProfile.childAgeGroups],
  );

  // A small phone showed no event at all before scrolling.
  const { height } = useWindowDimensions();
  const low = height < 700;
  const now = useNow();
  const limit = BUDGET_LIMITS[userProfile.budget] ?? null;
  // Which chip was opened up: the next one starts within the budget again.
  const [dearToo, setDearToo] = useState<HomeChip | null>(null);
  const most = dearToo === chip ? null : limit;
  const suggest = useCallback((upTo: number | null, count: number) =>
    homePicks((places ?? []).filter((p) => !soldOut(p.title)), chip, todayIso(now), hasOwnPhoto, count, ages,
      (canton) => cantonAffinity(canton, userProfile.preferredCantons), (p) => tooLateToday(dated(p), now),
      upTo, (p) => likes(p.category, userProfile.interests)),
    [chip, places, ages, userProfile.preferredCantons, userProfile.interests, now]);
  const featured = useMemo(() => suggest(most, 4), [suggest, most]);
  // What costs more is not shown, and that is said: the best day out of the
  // weekend was missing for five euros, without a word.
  const dearer = useMemo(() => (most === null ? 0 : suggest(null, 50).filter((p) => tooDear(p, most)).length), [suggest, most]);
  // What the suggestions go by, in words: whoever sees it can correct it.
  const audience = !ages ? null
    : ages.length ? (asked(userProfile.childAgeGroups)
      ? t("forKidsYears", lang).replace("{ages}", agesInWords(userProfile.childAgeGroups, lang)) : kidsLine(ages, lang))
    : pickLang(PERSONAS.find((p) => p.id === userProfile.persona)?.labels, lang);

  /**
   * The three closest entries, once we know where the user is.
   *
   * This used to be `places.slice(3, 6)` — entries four to six of the list,
   * under a heading promising proximity. Without a position there is nothing
   * to sort by, so the section is hidden rather than filled with an untruth.
   */
  const nearYou = useMemo(() => {
    if (!hasLocation) return [];
    return (places ?? [])
      .filter((p) => p.distanceKm !== undefined && notRuledOut(p, ages) && !isGone(dated(p), now))
      .sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0))
      .slice(0, 3);
  }, [places, hasLocation, ages, now]);
  /** Nature and workshops without one for children: then the line above must not promise it. */
  const forAll = Boolean(ages?.some(([from]) => from < 15)) && (chip === "Nature" || chip === "Workshops")
    && featured.length > 0 && !featured.some((p) => forReader(p, ages));
  const initial = (user?.name?.[0] ?? "U").toUpperCase();

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <WeatherWidget />
            <Text style={[styles.greeting, low && styles.greetingLow]}>{t(greetingKey(), lang)}</Text>
            {low ? null : <Text style={styles.sub}>{t("ideasForToday", lang)}</Text>}
          </View>
          <View style={styles.headerRight}>
            <TouchableOpacity
              style={styles.avatar}
              onPress={() => router.push("/(tabs)/profile")}
              accessibilityLabel={t("profile", lang)}
              testID="home-profile"
            >
              {user && !user.guest ? <Text style={styles.avatarTxt}>{initial}</Text>
                : <Ionicons name="person-outline" size={18} color={palette.primaryDark} />}
            </TouchableOpacity>
          </View>
        </View>

        <PickTiles />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
          style={styles.chipRowOuter}
        >
          {HOME_CHIPS.map((c) => (
            <Chip
              key={c}
              label={optionLabel(c, lang)}
              active={chip === c}
              onPress={() => setChip(c)}
              testID={`home-chip-${c}`}
            />
          ))}
        </ScrollView>

        {audience ? (
          <TouchableOpacity
            style={styles.audience}
            onPress={() => router.push({ pathname: "/onboarding", params: { edit: ages?.length ? "ages" : "persona" } })}
            accessibilityRole="button"
            testID="home-audience"
          >
            <Text style={styles.audienceTxt}>{audience}</Text>
            <Text style={styles.audienceTxt}>·</Text>
            <Text style={styles.audienceChange}>{t("change", lang)}</Text>
          </TouchableOpacity>
        ) : null}

        {!audience ? (
          <TouchableOpacity style={styles.audience} onPress={() => router.push({ pathname: "/onboarding", params: { edit: "persona" } })} accessibilityRole="button" testID="home-tell-us">
            <Text style={styles.audienceChange}>{t("tellUs", lang)}</Text>
          </TouchableOpacity>
        ) : null}
        {forAll ? <Text style={styles.forAll} testID="home-for-all">{t("nothingForKids", lang)}</Text> : null}
        {loading ? (
          <ActivityIndicator color={palette.primary} style={styles.waiting} />
        ) : error && !places?.length ? (
          <LoadFailed onRetry={refresh} />
        ) : null}

        <OfflineNote />
        <View style={styles.feed}>
          {featured.map((item) => (
            <AppCard
              key={item.id}
              item={item}
              large
              onPress={() => router.push(detailHref(item))}
            />
          ))}
          {places && featured.length === 0 ? (
            <Text style={styles.sub} testID="home-no-picks">{t("noPicks", lang)}</Text>
          ) : null}
          {places && ages?.length && featured.length < 3 ? (
            <TouchableOpacity
              style={styles.moreIdeas}
              onPress={() => router.push({ pathname: "/picks/[list]", params: { list: chip === "Nature" ? "sun" : "rain" } })}
              accessibilityRole="button"
              testID="home-more-ideas"
            >
              <Text style={styles.moreIdeasTxt}>{chip === "Nature" ? `${PICK_SIGNS.sun} ${t("pickSun", lang)}` : `${PICK_SIGNS.rain} ${t("moreIdeas", lang)}`}</Text>
              <Ionicons name="chevron-forward" size={18} color={palette.primaryDark} />
            </TouchableOpacity>
          ) : null}
          {places && limit !== null && dearToo === chip ? (
            <TouchableOpacity style={styles.allEvents} onPress={() => setDearToo(null)} accessibilityRole="button" testID="home-in-budget">
              <Text style={styles.allEventsTxt}>{t("inBudgetOnly", lang)}</Text>
            </TouchableOpacity>
          ) : null}
          {places && dearer > 0 ? (
            <TouchableOpacity style={styles.allEvents} onPress={() => setDearToo(chip)} accessibilityRole="button" testID="home-over-budget">
              <Text style={styles.allEventsTxt}>{dearer === 1 ? t("overBudgetOne", lang) : t("overBudget", lang).replace("{n}", String(dearer))}</Text>
            </TouchableOpacity>
          ) : null}
          {places ? (
            <TouchableOpacity style={styles.allEvents} onPress={() => router.replace("/(tabs)/events")} accessibilityRole="button" testID="home-all-events">
              <Text style={styles.allEventsTxt}>{t("allEvents", lang)}</Text>
              <Ionicons name="chevron-forward" size={18} color={palette.primaryDark} />
            </TouchableOpacity>
          ) : null}
        </View>

        <TouchableOpacity
          style={styles.placesEntry}
          onPress={() => router.push("/places")}
          testID="home-browse-places"
        >
          <Ionicons name="map-outline" size={18} color={palette.primaryDark} />
          <View style={{ flex: 1 }}>
            <Text style={styles.placesEntryTitle}>{t("places", lang)}</Text>
            <Text style={styles.placesEntrySub}>{t("placesSub", lang)}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={palette.textMuted} />
        </TouchableOpacity>

        {!hasLocation && locationStatus !== "denied" ? (
          <TouchableOpacity
            style={styles.locationPrompt}
            onPress={requestLocation}
            testID="home-enable-location"
          >
            <Ionicons name="location-outline" size={16} color={palette.primaryDark} />
            <Text style={styles.locationPromptTxt}>{t("enableLocation", lang)}</Text>
          </TouchableOpacity>
        ) : null}
        <LocationNote />

        {nearYou.length > 0 ? (
          <>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>{t("nearYou", lang)}</Text>
              <TouchableOpacity onPress={() => router.replace("/(tabs)/explore")}>
                <Text style={styles.seeAll}>{t("seeAll", lang)}</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.nearList}>
              {nearYou.map((item) => (
                <AppCard
                  key={item.id}
                  item={item}
                  onPress={() => router.push(detailHref(item))}
                />
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (palette: Palette, shadow: ReturnType<typeof shadowFor>) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.background },
  scroll: { paddingBottom: 32 },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 6,
    gap: 12,
  },
  greeting: {
    marginTop: 14,
    fontSize: 30,
    fontWeight: "800",
    letterSpacing: -0.5,
    color: palette.textPrimary,
  },
  sub: { fontSize: 15, color: palette.textSecondary, marginTop: 4 },
  headerRight: { flexDirection: "row", gap: 8, alignItems: "center" },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: palette.primaryLight,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 3,
    borderColor: palette.surface,
  },
  avatarTxt: { color: palette.primaryDark, fontWeight: "800", fontSize: 16 },
  chipRowOuter: { marginTop: 18, marginBottom: 8, maxHeight: 56 },
  chipRow: { gap: 8, paddingHorizontal: 20, alignItems: "center", height: 56 },
  audience: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, paddingHorizontal: 20, minHeight: 44 },
  audienceTxt: { fontSize: 14, color: palette.textSecondary },
  audienceChange: { fontSize: 14, fontWeight: "700", color: palette.primaryDark },
  // As much room as two cards: what lies below slid up under a thumb and away again.
  waiting: { height: 480 },
  greetingLow: { marginTop: 8, fontSize: 22 },
  forAll: { fontSize: 14, lineHeight: 20, color: palette.textSecondary, paddingHorizontal: 20, paddingBottom: 4 },
  moreIdeas: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 52,
    paddingHorizontal: 16, borderRadius: radii.md, backgroundColor: palette.primaryLight,
  },
  moreIdeasTxt: { flex: 1, fontSize: 15, fontWeight: "700", color: palette.primaryDark },
  allEvents: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  allEventsTxt: { fontSize: 15, fontWeight: "700", color: palette.primaryDark },
  feed: { paddingHorizontal: 20, paddingTop: 8, gap: 16 },
  placesEntry: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: 20,
    marginTop: 20,
    padding: 14,
    borderRadius: radii.md,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.borderSoft,
  },
  placesEntryTitle: { fontSize: 14, fontWeight: "700", color: palette.textPrimary },
  placesEntrySub: { fontSize: 12, color: palette.textSecondary, marginTop: 1 },
  locationPrompt: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginHorizontal: 20,
    marginTop: 20,
    paddingVertical: 12,
    borderRadius: radii.md,
    backgroundColor: palette.primaryLight,
  },
  locationPromptTxt: {
    fontSize: 13,
    fontWeight: "700",
    color: palette.primaryDark,
  },
  sectionHeader: {
    marginTop: 24,
    paddingHorizontal: 20,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 20, fontWeight: "700", color: palette.textPrimary },
  seeAll: { color: palette.primary, fontWeight: "600", fontSize: 13 },
  nearList: { paddingHorizontal: 20, gap: 14 },
});
