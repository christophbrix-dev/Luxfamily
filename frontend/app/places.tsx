// Browse the OpenStreetMap places: playgrounds, parks, pools, museums.
//
// The ingest has held thousands of these since it ran, and nothing displayed
// them. For a family they are arguably more useful than dated events — a
// playground is open every afternoon, a concert happens once.
//
// Thousands of entries are only usable once they can be narrowed down, which is
// why this leans on the position when there is one: the backend filters by
// radius, so the list becomes "what is near me" rather than "everything in the
// country, alphabetically".

import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Chip } from "@/src/components/Chip";
import { LoadFailed } from "@/src/components/LoadFailed";
import { PlaceRow, label } from "@/src/components/PlaceRow";
import { SearchField } from "@/src/components/SearchField";
import { LocationNote } from "@/src/components/LocationNote";
import { kmFromTown } from "@/src/i18n/fromTown";
import { PickCard } from "@/src/components/PickCard";
import { asRow, nearestFirst } from "@/src/data/picks";
import { SAME_PLACE } from "@/src/data/samePlaces";
import { usePickHours } from "@/src/hooks/usePickHours";
import { picksNamed } from "@/src/i18n/picksNamed";
import { todayIso } from "@/src/utils/eventDates";
import { distanceKm } from "@/src/utils/viewport";
import { foldPlaces } from "@/src/utils/placeLists";
import { LB_VILLAGES, townIn } from "@/src/data/lbTowns";
import { townsBehind } from "@/src/data/townNames";
import { useApp } from "@/src/contexts/AppContext";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { homeCantons, homePoints } from "@/src/utils/cantons";
import { useUserLocation } from "@/src/hooks/useUserLocation";
import { t } from "@/src/i18n/strings";
import { type Palette, radii, shadowFor } from "@/src/theme";
import { api, type ApiPlace, type PlacesMeta } from "@/src/utils/api";

/** One page of places. Also the yardstick for "is there more": a short page
 *  means the end, which saves asking for one that comes back empty. */
const PAGE = 60;

export default function Places() {
  const { palette, shadow } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow), [palette, shadow]);
  const router = useRouter();
  const { lang, userProfile } = useApp();
  const { coords, status: locationStatus, request: requestLocation } = useUserLocation();

  const cantons = userProfile.preferredCantons;
  // Without a position: around one of the cantons the reader chose, rather than
  // the best-known places of the whole country. No distances then, see homePoints.
  const [around, setAround] = useState(0);
  const centre = useMemo(
    () => coords ?? homePoints(cantons)[around] ?? null, [coords, cantons, around]);

  const [meta, setMeta] = useState<PlacesMeta | null>(null);
  const [group, setGroup] = useState<string | null>("play");
  const [places, setPlaces] = useState<ApiPlace[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // There are over 8,000 places. One screenful used to be all anyone could
  // reach: the endpoint had no skip, so "load more" was not possible and the
  // first page read as though it were everything.
  const [more, setMore] = useState(false);
  const [exhausted, setExhausted] = useState(false);

  useEffect(() => {
    api.placesMeta().then(setMeta).catch(() => setMeta(null));
  }, []);

  // By name, street or village, over the whole country and nearest first.
  const [query, setQuery] = useState("");
  const [asking, setAsking] = useState("");
  // The first hits stood above the edge for whoever had scrolled before.
  const listRef = useRef<ScrollView>(null);
  useEffect(() => listRef.current?.scrollTo({ y: 0, animated: false }), [asking, group]);
  useEffect(() => {
    const timer = setTimeout(() => setAsking(query.trim().length >= 2 ? query.trim() : ""), 350);
    return () => clearTimeout(timer);
  }, [query]);
  const question = useMemo(() => ({
    q: asking || undefined, towns: asking ? townsBehind(asking, LB_VILLAGES) : undefined, group: asking ? undefined : group ?? undefined, near: centre ?? undefined, radiusKm: asking ? 100 : 15, limit: PAGE,
  }), [asking, group, centre]);

  // Only the latest question may answer. An older one arriving late would show
  // kilometres from the canton as if they were kilometres from the phone.
  const asked = useRef(0);

  const load = useCallback(async () => {
    const mine = ++asked.current;
    setError(null);
    setPlaces(null);
    setMore(false);
    try {
      const rows = await api.osmPlaces(question);
      if (mine !== asked.current) return;
      setPlaces(rows);
      setExhausted(rows.length < PAGE);
    } catch (e: unknown) {
      if (mine !== asked.current) return;
      setError(e instanceof Error ? e.message : "Failed to load");
      setPlaces(null);
    }
  }, [question]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Append the next page. A short page means we have reached the end. */
  const loadMore = useCallback(async () => {
    if (more || exhausted || !places) return;
    const mine = asked.current;
    setMore(true);
    try {
      const rows = await api.osmPlaces({ ...question, skip: places.length });
      if (mine !== asked.current) return;
      setPlaces([...places, ...rows]);
      setExhausted(rows.length < PAGE);
    } catch {
      // Keep what is on screen; the button stays and can be pressed again.
    } finally {
      if (mine === asked.current) setMore(false);
    }
  }, [more, exhausted, places, question]);

  /** The backend's order, which is closest-first once it has a position.
   *
   * This used to re-sort each loaded page by distance in the app, and that hid
   * the real problem rather than solving it: the server ranked by family_score,
   * so the nearest playground could be on the fifth page and sorting the first
   * one only reordered the wrong sixty. The ranking now happens where the whole
   * collection is, so re-sorting here would at best agree and at worst disagree.
   */
  const byDay = usePickHours();
  // Ours say more about the same house, so they stand for it.
  const named = useMemo(() => (asking
    ? nearestFirst(picksNamed(asking, lang).map((p) => asRow(p, todayIso(), coords, distanceKm, homeCantons(cantons)))).slice(0, 5) : []),
  [asking, lang, coords, cantons]);
  const ours = useMemo(() => new Set(named.map((p) => p.id)), [named]);
  const sorted = useMemo(() => foldPlaces(places ?? []).filter((p) => !ours.has(SAME_PLACE[p.id] ?? "")), [places, ours]);
  const far = (p: ApiPlace) => {
    // From the canton the list is sorted by, with the server's own number.
    const canton = cantons[around];
    if (canton && centre && p.distance_km !== undefined) return kmFromTown({ km: p.distance_km, canton }, lang, "kmFrom", true);
    return null;
  };
  const groups = meta ? Object.entries(meta.groups) : [];

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/home"))} style={styles.backBtn} accessibilityRole="button" accessibilityLabel={t("back", lang)} testID="places-back">
          <Ionicons name="chevron-back" size={22} color={palette.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.h1}>{t("places", lang)}</Text>
      </View>

      <SearchField value={query} onChange={setQuery} placeholder={t("searchPlaces", lang)} testID="places-search" />

      {asking ? null : <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
        style={styles.chipRowOuter}
      >
        {groups.map(([key, g]) => (
          <Chip
            key={key}
            label={label(g, lang)}
            active={group === key}
            onPress={() => setGroup(key)}
            testID={`places-group-${key}`}
          />
        ))}
        {/* Last: what lies nearest of everything is benches and the E3 to Portugal. */}
        <Chip label={t("all", lang)} active={group === null} onPress={() => setGroup(null)} testID="places-group-all" />
      </ScrollView>}

      {!coords && locationStatus !== "denied" ? (
        <TouchableOpacity style={styles.prompt} onPress={requestLocation} testID="places-enable-location">
          <Ionicons name="location-outline" size={16} color={palette.primaryDark} />
          <Text style={styles.promptTxt}>{t("enableLocation", lang)}</Text>
        </TouchableOpacity>
      ) : null}
      <LocationNote from={cantons[around]} />

      <ScrollView ref={listRef} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {!coords && centre ? (
          <View style={styles.aroundRow} testID="places-around">
            {cantons.map((canton, index) => (
              <Chip
                key={canton}
                label={t("aroundCantons", lang).replace("{cantons}", townIn(lang, canton))}
                active={index === around}
                onPress={() => setAround(index)}
                testID={`places-around-${canton}`}
              />
            ))}
          </View>
        ) : null}
        {centre && sorted.length > 0 ? <Text style={styles.note}>{t("asCrowFlies", lang)}</Text> : null}
        {named.map((p) => <PickCard key={p.id} pick={p} days={byDay?.[p.id]} loading={byDay === null} />)}
        {places === null && !error ? (
          <ActivityIndicator color={palette.primary} style={{ marginTop: 40 }} />
        ) : error ? (
          <LoadFailed onRetry={load} />
        ) : sorted.length === 0 ? named.length ? null : (
          <Text style={styles.empty}>{t("noPlacesHere", lang)}</Text>
        ) : (
          sorted.map((p) => (
            <PlaceRow key={p.id} place={p} meta={meta} far={coords && p.distance_km !== undefined ? `${p.distance_km.toFixed(1)} km` : far(p)} />
          ))
        )}

        {sorted.length > 0 && !exhausted ? (
          <TouchableOpacity
            onPress={loadMore}
            disabled={more}
            style={styles.moreBtn}
            testID="places-load-more"
          >
            {more ? (
              <ActivityIndicator color={palette.primaryDark} />
            ) : (
              <Text style={styles.moreTxt}>{t("showMore", lang)}</Text>
            )}
          </TouchableOpacity>
        ) : null}

        {/* ODbL requires attribution wherever the data is shown, not only on the map tiles. */}
        {sorted.length > 0 ? (
          <Text style={styles.attribution}>© {t("osmPeople", lang)} (ODbL)</Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (palette: Palette, shadow: ReturnType<typeof shadowFor>) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.background },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingTop: 8 },
  backBtn: { padding: 6 },
  h1: { fontSize: 22, fontWeight: "800", color: palette.textPrimary, letterSpacing: -0.5 },
// flexShrink: 0 because maxHeight does not stop a flex child from being
  // squeezed — it only caps how tall it may grow. React Native Web gives
  // every view flexShrink: 1, so this row collapsed to 10px and the filter
  // chips were simply not on screen.
  chipRowOuter: { maxHeight: 56, flexShrink: 0 },
  chipRow: { paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  prompt: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
    marginHorizontal: 16, marginBottom: 8, paddingVertical: 12,
    borderRadius: radii.md, backgroundColor: palette.primaryLight,
  },
  promptTxt: { fontSize: 13, fontWeight: "700", color: palette.primaryDark },
  scroll: { paddingHorizontal: 16, paddingBottom: 32, gap: 10 },
  aroundRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  empty: { textAlign: "center", color: palette.textSecondary, marginTop: 40 },
  moreBtn: {
    alignItems: "center", justifyContent: "center", paddingVertical: 14,
    marginTop: 4, borderRadius: radii.md, backgroundColor: palette.primaryLight,
  },
  moreTxt: { fontSize: 13, fontWeight: "700", color: palette.primaryDark },
  note: { fontSize: 12, color: palette.textSecondary },
  attribution: { textAlign: "center", fontSize: 11, color: palette.textMuted, marginTop: 16 },
});
