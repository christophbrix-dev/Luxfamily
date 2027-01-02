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
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Chip } from "@/src/components/Chip";
import { LoadFailed } from "@/src/components/LoadFailed";
import { LocationNote } from "@/src/components/LocationNote";
import { kmFromTown } from "@/src/i18n/fromTown";
import { foldPlaces } from "@/src/utils/placeLists";
import { townIn } from "@/src/data/lbTowns";
import { useApp } from "@/src/contexts/AppContext";
import type { Lang } from "@/src/data/places";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { placeName, readableHours } from "@/src/utils/placeWords";
import { homePoints } from "@/src/utils/cantons";
import { useUserLocation } from "@/src/hooks/useUserLocation";
import { t } from "@/src/i18n/strings";
import { openMaps } from "@/src/utils/openMaps";
import { openLabel, openState } from "@/src/utils/openingHours";
import { type Palette, radii, shadowFor } from "@/src/theme";
import { api, type ApiPlace, type PlaceLabels, type PlacesMeta } from "@/src/utils/api";

/** The taxonomy ships every label; pick the user's, falling back like elsewhere. */
function label(entry: PlaceLabels, lang: Lang): string {
  if (lang === "lb") return entry.label_lb || entry.label_de;
  if (lang === "de") return entry.label_de;
  if (lang === "fr") return entry.label_fr;
  if (lang === "pt") return entry.label_pt || entry.label_fr;
  return entry.label_en;
}

/** One page of places. Also the yardstick for "is there more": a short page
 *  means the end, which saves asking for one that comes back empty. */
const PAGE = 60;

const GROUP_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  play: "happy-outline",
  nature: "leaf-outline",
  picnic: "restaurant-outline",
  hike: "trail-sign-outline",
  animals: "paw-outline",
  culture: "school-outline",
  sport: "water-outline",
};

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
  const [group, setGroup] = useState<string | null>(null);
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

  // Only the latest question may answer. An older one arriving late would show
  // kilometres from the canton as if they were kilometres from the phone.
  const asked = useRef(0);

  const load = useCallback(async () => {
    const mine = ++asked.current;
    setError(null);
    setPlaces(null);
    setMore(false);
    try {
      const rows = await api.osmPlaces({
        group: group ?? undefined,
        near: centre ?? undefined,
        radiusKm: 15,
        limit: PAGE,
      });
      if (mine !== asked.current) return;
      setPlaces(rows);
      setExhausted(rows.length < PAGE);
    } catch (e: unknown) {
      if (mine !== asked.current) return;
      setError(e instanceof Error ? e.message : "Failed to load");
      setPlaces(null);
    }
  }, [group, centre]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Append the next page. A short page means we have reached the end. */
  const loadMore = useCallback(async () => {
    if (more || exhausted || !places) return;
    const mine = asked.current;
    setMore(true);
    try {
      const rows = await api.osmPlaces({
        group: group ?? undefined,
        near: centre ?? undefined,
        radiusKm: 15,
        limit: PAGE,
        skip: places.length,
      });
      if (mine !== asked.current) return;
      setPlaces([...places, ...rows]);
      setExhausted(rows.length < PAGE);
    } catch {
      // Keep what is on screen; the button stays and can be pressed again.
    } finally {
      if (mine === asked.current) setMore(false);
    }
  }, [more, exhausted, places, group, centre]);

  /** The backend's order, which is closest-first once it has a position.
   *
   * This used to re-sort each loaded page by distance in the app, and that hid
   * the real problem rather than solving it: the server ranked by family_score,
   * so the nearest playground could be on the fifth page and sorting the first
   * one only reordered the wrong sixty. The ranking now happens where the whole
   * collection is, so re-sorting here would at best agree and at worst disagree.
   */
  const sorted = useMemo(() => foldPlaces(places ?? []), [places]);
  const far = (p: ApiPlace) => {
    // From the canton the list is sorted by, with the server's own number.
    const canton = cantons[around];
    if (canton && centre && p.distance_km !== undefined) return kmFromTown({ km: p.distance_km, canton }, lang, "kmFrom", true);
    return null;
  };
  /** Not twice: "Spillplaz, Winseler" says what it is. */
  const kindOf = (p: ApiPlace) => {
    const kind = meta?.categories[p.kind];
    const own = kind ? label(kind, lang) : p.kind;
    return nameOf(p).startsWith(own) ? null : own;
  };
  const nameOf = (p: ApiPlace) => {
    const kind = meta?.categories[p.kind];
    return placeName(p.name, kind?.label_de, kind && label(kind, lang));
  };

  const groups = meta ? Object.entries(meta.groups) : [];

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/home"))} style={styles.backBtn} testID="places-back">
          <Ionicons name="chevron-back" size={22} color={palette.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.h1}>{t("places", lang)}</Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
        style={styles.chipRowOuter}
      >
        <Chip label={t("all", lang)} active={group === null} onPress={() => setGroup(null)} />
        {groups.map(([key, g]) => (
          <Chip
            key={key}
            label={label(g, lang)}
            active={group === key}
            onPress={() => setGroup(key)}
            testID={`places-group-${key}`}
          />
        ))}
      </ScrollView>

      {!coords && locationStatus !== "denied" ? (
        <TouchableOpacity style={styles.prompt} onPress={requestLocation} testID="places-enable-location">
          <Ionicons name="location-outline" size={16} color={palette.primaryDark} />
          <Text style={styles.promptTxt}>{t("enableLocation", lang)}</Text>
        </TouchableOpacity>
      ) : null}
      <LocationNote />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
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
        {places === null && !error ? (
          <ActivityIndicator color={palette.primary} style={{ marginTop: 40 }} />
        ) : error ? (
          <LoadFailed onRetry={load} />
        ) : sorted.length === 0 ? (
          <Text style={styles.empty}>{t("noPlacesHere", lang)}</Text>
        ) : (
          sorted.map((p) => (
            <View key={p.id} style={styles.card} testID={`place-${p.id}`}>
              <View style={[styles.iconWrap, { backgroundColor: meta?.groups[p.group]?.color ?? palette.primaryLight }]}>
                <Ionicons name={GROUP_ICONS[p.group] ?? "location-outline"} size={18} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle} numberOfLines={1}>{nameOf(p)}</Text>
                <Text style={styles.cardMeta} numberOfLines={1}>
                  {[
                    kindOf(p),
                    coords && p.distance_km !== undefined ? `${p.distance_km.toFixed(1)} km` : far(p),
                    p.opening_hours ? readableHours(p.opening_hours, lang) : null,
                  ].filter(Boolean).join(" · ")}
                </Text>
                <View style={styles.badgeRow}>
                  {/* Only when we are sure. Where hours are stored but do not
                      settle it — a season, a holiday, "by appointment" — the
                      row says to check instead of guessing. */}
                  {openLabel(p.kind, p.opening_hours, lang) ? (
                    <Text
                      style={[
                        styles.openState,
                        openState(p.kind, p.opening_hours) === "open" ? styles.openNow : styles.closedNow,
                      ]}
                    >
                      {openLabel(p.kind, p.opening_hours, lang)}
                    </Text>
                  ) : p.opening_hours ? (
                    <Text style={styles.checkOpen}>{t("checkOpen", lang)}</Text>
                  ) : null}
                  {p.wheelchair ? <Ionicons name="accessibility-outline" size={13} color={palette.textMuted} /> : null}
                  {p.toilets ? <Ionicons name="water-outline" size={13} color={palette.textMuted} /> : null}
                </View>
              </View>
              {p.lat && p.lng ? (
                <TouchableOpacity
                  onPress={() => openMaps(p.lat as number, p.lng as number, nameOf(p))}
                  style={styles.mapBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`${t("openInMaps", lang)}: ${nameOf(p)}`}
                  testID={`place-map-${p.id}`}
                >
                  <Ionicons name="map-outline" size={18} color={palette.primaryDark} />
                </TouchableOpacity>
              ) : p.source_ref ? (
                // A trail has no point to send a maps app to, but a page that draws it.
                <TouchableOpacity
                  onPress={() => void Linking.openURL(p.source_ref).catch(() => {})}
                  style={styles.mapBtn}
                  accessibilityRole="link"
                  accessibilityLabel={`${t("onOsm", lang)}: ${nameOf(p)}`}
                  testID={`place-osm-${p.id}`}
                >
                  <Ionicons name="open-outline" size={18} color={palette.primaryDark} />
                </TouchableOpacity>
              ) : null}
            </View>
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
          <Text style={styles.attribution}>© OpenStreetMap contributors (ODbL)</Text>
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
  card: {
    flexDirection: "row", alignItems: "center", gap: 12, padding: 12,
    borderRadius: radii.md, backgroundColor: palette.surface,
    borderWidth: 1, borderColor: palette.borderSoft, ...shadow,
  },
  iconWrap: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontSize: 14, fontWeight: "700", color: palette.textPrimary },
  cardMeta: { fontSize: 12, color: palette.textSecondary, marginTop: 2 },
  badgeRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  checkOpen: { fontSize: 12, color: palette.textSecondary },
  openState: { fontSize: 11, fontWeight: "700" },
  openNow: { color: palette.primaryDark },
  closedNow: { color: palette.textMuted },
  mapBtn: { padding: 8 },
  aroundRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  empty: { textAlign: "center", color: palette.textSecondary, marginTop: 40 },
  moreBtn: {
    alignItems: "center", justifyContent: "center", paddingVertical: 14,
    marginTop: 4, borderRadius: radii.md, backgroundColor: palette.primaryLight,
  },
  moreTxt: { fontSize: 13, fontWeight: "700", color: palette.primaryDark },
  attribution: { textAlign: "center", fontSize: 11, color: palette.textMuted, marginTop: 16 },
});
