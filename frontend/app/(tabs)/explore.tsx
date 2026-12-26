import { Ionicons } from "@expo/vector-icons";
import { openMaps } from "@/src/utils/openMaps";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { DEFAULT_FILTERS, FilterSheet, Filters } from "@/src/components/FilterSheet";
import LeafletMap, {
  type LeafletMapHandle,
  type MapPlace,
  type MapView,
  type MapEvent,
} from "@/src/components/LeafletMap";
import { useApp } from "@/src/contexts/AppContext";
import { accentById, placeColourFor } from "@/src/accents";
import { storage } from "@/src/utils/storage";
import { CANTONS, type Canton } from "@/src/data/places";
import { EVENT_GROUPS, type EventGroup, inGroups } from "@/src/data/eventGroups";
import { t } from "@/src/i18n/strings";
import { pickLang } from "@/src/i18n/pickLang";
import { optionLabel } from "@/src/i18n/optionLabels";
import { type Palette, onAccent, radii, shadowFor } from "@/src/theme";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { useUserLocation } from "@/src/hooks/useUserLocation";
import { api, type ApiEventSummary, type ApiPlace, type PlaceLabels, type PlacesMeta } from "@/src/utils/api";
import { ageWindow, dateWindow, radiusWindow } from "@/src/utils/eventQuery";
import { uncertaintyMetres } from "@/src/utils/placePrecision";
import { eventHref } from "@/src/utils/toPlace";
import {
  TOWN_ZOOM, distanceKm, followsView, nearLuxembourg, shouldFrame, withinView,
} from "@/src/utils/viewport";

export default function Explore() {
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  const router = useRouter();
  const { lang, accent } = useApp();
  // Never prompts on mount — it picks up a permission granted earlier, and the
  // prompt only ever follows the user pressing a radius chip or "near me".
  const { coords, status: locationStatus, request: requestLocation } = useUserLocation();
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [canton, setCanton] = useState<Canton | null>(null);
  const [cantonOpen, setCantonOpen] = useState(false);
  // Which of the six activity groups to show; none chosen means all of them.
  const [groups, setGroups] = useState<string[]>([]);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const chosenGroups = EVENT_GROUPS.filter((g) => groups.includes(g.id));
  const groupLabel = (g: EventGroup) => g.categories.map((c) => optionLabel(c, lang)).join(", ");
  // The position, but only while a radius uses it: the calendar must not be
  // loaded a second time because the reader's town became known.
  const radiusFrom = filters.distance !== "Anywhere" ? coords : null;
  // A canton, a search or a radius says itself where to look, so the list is
  // not cut down to the map view on top of it.
  const narrowed = canton !== null || query.trim() !== "" || radiusFrom !== null;

  const [events, setEvents] = useState<ApiEventSummary[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(true);
  // Two filters tapped quickly are two requests, and the first may answer
  // last. Only the newest one may write the list.
  const loadSeq = useRef(0);

  // The filter sheet goes to the server; canton and the search box stay here.
  //
  // Splitting them is deliberate. The canton pills carry a count each, and a
  // count only means something when it is drawn from everything the other
  // filters allow — ask the server for one canton and every pill shows its own
  // selection. The search box would otherwise cost a request per keystroke,
  // and it now searches a complete set rather than a truncated one, so there
  // is nothing left for the server to add.
  // The same view again, as state. The ref is what the places fetch compares
  // against to drop a stale answer; it cannot drive the list, because writing
  // to a ref does not re-render and the list would keep showing the country
  // while the map showed one town.
  const [view, setView] = useState<MapView | null>(null);
  const viewRef = useRef<MapView | null>(null);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoadError(false);
    setLoading(true);
    try {
      const rows = await api.publicEvents({
        category: filters.category,
        type: filters.type,
        wheelchair: filters.wheelchair,
        sensory: filters.sensoryFriendly,
        freeParking: filters.freeParking,
        ...ageWindow(filters.age),
        ...dateWindow(filters.date),
        ...radiusWindow(filters.distance, radiusFrom),
      });
      if (seq === loadSeq.current) setEvents(rows);
    } catch {
      if (seq === loadSeq.current) setLoadError(true);
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [filters, radiusFrom]);

  useEffect(() => {
    load();
  }, [load]);

  // Everything the server was not asked for: canton, group, search and view.
  // The rest has already been applied to the whole calendar rather than to a
  // page of it — including the date chip, which used to be drawn, counted in
  // the badge, and then never applied to anything at all.
  //
  // One function for the list and for the numbers in both pickers, so a number
  // beside a choice is the number of events that choice leads to.
  const select = useCallback((by: { canton: boolean; groups: boolean }): ApiEventSummary[] => {
    const q = query.trim().toLowerCase();
    return (events ?? []).filter((e) => {
      if (by.canton && canton && e.canton !== canton) return false;
      if (by.groups && !inGroups(e.category, groups)) return false;
      // What the map is showing. Zooming to Esch-sur-Alzette used to leave
      // Vianden at the top of the list — sixty kilometres away and nowhere on
      // the screen. Below FOLLOW_FROM_ZOOM nothing is dropped; see viewport.ts
      // for why the country view must not filter.
      //
      // Not with a canton or a search: "Clervaux 16" used to open on "0
      // results", because the map flew to the town and the list then dropped
      // everything in the canton that was not beside it. And not when counting
      // the cantons, because choosing one leaves the view.
      if (by.canton && !narrowed && followsView(view) && !withinView(view, e.lat, e.lng)) return false;
      if (q) {
        const hay = `${pickLang(e.title, lang) ?? ""} ${pickLang(e.short, lang) ?? ""} ${e.town ?? ""} ${e.canton ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [events, narrowed, canton, groups, query, lang, view]);

  const filtered = useMemo(() => select({ canton: true, groups: true }), [select]);
  const perCanton = useMemo(() => select({ canton: false, groups: true }), [select]);
  const perGroup = useMemo(() => select({ canton: true, groups: false }), [select]);
  /** Before the events are here a count is unknown, not zero. */
  const count = (rows: ApiEventSummary[]) => (events === null ? "" : rows.length);

  const activeFilterCount =
    (filters.age !== "All" ? 1 : 0) +
    (filters.type !== "All" ? 1 : 0) +
    filters.category.length +
    (filters.date !== "Anytime" ? 1 : 0) +
    // Counted only when it is actually in effect. Counting a radius the app
    // cannot apply would put a number on the badge for a filter that narrows
    // nothing — which is precisely what the date chip used to do.
    (filters.distance !== "Anywhere" && coords ? 1 : 0) +
    (filters.wheelchair ? 1 : 0) +
    (filters.sensoryFriendly ? 1 : 0) +
    (filters.freeParking ? 1 : 0) +
    (canton ? 1 : 0) +
    groups.length;

  // ---------------------------------------------------------------------
  // What the map is showing.
  //
  // The map carries four different things now — events, places, hiking trails
  // and cycle routes — and 4,772 of the places are nature and picnic spots.
  // Somebody looking for a bike ride does not want the country's every bench
  // drawn over it, and somebody planning a Saturday does not want 375 cycle
  // routes across their events.
  //
  // Switches, not a filter sheet: this is about what is drawn, and the answer
  // belongs one tap away from the drawing.
  // ---------------------------------------------------------------------
  type LayerKey = "events" | "places" | "hiking" | "cycling";
  const ALL_LAYERS: LayerKey[] = ["events", "places", "hiking", "cycling"];
  const LAYERS_KEY = "lux.map.layers";

  const [layers, setLayers] = useState<Record<LayerKey, boolean>>({
    events: true, places: true, hiking: true, cycling: true,
  });

  // Stored as the names that are on, comma separated — the storage helper
  // takes only a string, a number or a boolean, and a list of names survives
  // a layer being added later without turning it off for everyone.
  useEffect(() => {
    storage.getItem(LAYERS_KEY, "").then((saved) => {
      if (!saved) return;
      const on = new Set(String(saved).split(","));
      setLayers((current) => {
        const next = { ...current };
        for (const key of ALL_LAYERS) if (on.has(key) !== next[key]) next[key] = on.has(key);
        return next;
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleLayer = useCallback((key: LayerKey) => {
    setLayers((current) => {
      const next = { ...current, [key]: !current[key] };
      void storage.setItem(
        LAYERS_KEY,
        ALL_LAYERS.filter((k) => next[k]).join(","),
      );
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Routes carry a shape; asking for shapes nobody draws is 70 KB wasted. */
  const wantsRoutes = layers.hiking || layers.cycling;

  // ---------------------------------------------------------------------
  // Map: push filtered events as markers whenever they change.
  // ---------------------------------------------------------------------
  const mapRef = useRef<LeafletMapHandle | null>(null);
  const [mapReady, setMapReady] = useState(false);
  // What the marker set depends on, apart from the map view itself.
  const fitKeyRef = useRef<string>("");
  // Whether the map is on the reader's own town, where nothing else may reframe
  // it. "going" until it has arrived: the views reported on the way there are
  // still country views and do not mean that they zoomed out again.
  const homeRef = useRef<"no" | "going" | "there">("no");

  useEffect(() => {
    if (!mapReady) return;
    const markers: MapEvent[] = filtered
      .filter((e) => e.lat && e.lng && !(e.lat === 0 && e.lng === 0))
      .map((e) => ({
        id: e.id,
        lat: e.lat,
        lng: e.lng,
        title: pickLang(e.title, lang) ?? e.title.en ?? "",
        town: e.town,
        canton: e.canton,
        category: e.category,
        featured: e.featured,
        btnLabel: t("openDetails", lang),
        // 0 for an address or a street, a radius for a town or a commune.
        // Without it the map drew every pin to the metre, including the 604
        // whose coordinate is a town's centroid.
        approxMetres: uncertaintyMetres(e.geocode_precision),
        approxLabel: t("approxLocation", lang),
      }));
    // Reframe the map only when the marker set changed for a reason other
    // than the map having moved.
    //
    // This effect watches `filtered`, and `filtered` has followed the map
    // since October. setEvents reframed unconditionally, so every pan or zoom
    // produced: view changes -> filtered changes -> markers resent -> the map
    // reframes -> the view changes again. Each turn pulled outward; a zoom to
    // Esch unwound itself to the whole country in about four seconds.
    //
    // The key deliberately leaves the view out. When only the view moved it
    // is unchanged, nothing is reframed, and the map stays where the reader
    // put it — which is the whole point of letting the list follow it.
    const fitKey = JSON.stringify([events?.length ?? 0, canton, groups, query, filters, layers.events]);
    const shouldFit = shouldFrame({
      changed: fitKey !== fitKeyRef.current, narrowed, centred: homeRef.current !== "no", view: viewRef.current,
    });
    fitKeyRef.current = fitKey;
    mapRef.current?.setEvents(layers.events ? markers : [], shouldFit);
  }, [filtered, mapReady, lang, layers.events, events, narrowed, canton, groups, query, filters]);

  // ---------------------------------------------------------------------
  // Places on the map.
  //
  // The map carried only events, and events are the half of our data with the
  // worse coordinates — 80.9 % of them know a town and nothing else. Meanwhile
  // 7,856 OpenStreetMap places sat unused, each with a real position: 1,383
  // playgrounds, the picnic spots, the PLOMM Kannermusée. Zooming to a street
  // showed an empty street.
  //
  // They are fetched for whatever the map is looking at, and only once it is
  // close enough to mean something: all 7,856 pins over the whole country
  // would be a green smear, and it would cost a request that answers nothing.
  // ---------------------------------------------------------------------
  const PLACES_FROM_ZOOM = 11;

  // The taxonomy's own translations, so a pin says "Spillplaz" rather than the
  // raw OpenStreetMap tag `playground`.
  const [placesMeta, setPlacesMeta] = useState<PlacesMeta | null>(null);
  useEffect(() => {
    api.placesMeta().then(setPlacesMeta).catch(() => setPlacesMeta(null));
  }, []);

  const kindLabel = useCallback(
    (kind: string): string => {
      const entry: PlaceLabels | undefined = placesMeta?.categories?.[kind];
      if (!entry) return "";   // no invented label for a tag we do not know
      if (lang === "lb") return entry.label_lb || entry.label_de;
      if (lang === "de") return entry.label_de;
      if (lang === "fr") return entry.label_fr;
      return entry.label_en;
    },
    [placesMeta, lang],
  );

  const onViewChanged = useCallback(async (view: MapView) => {
    viewRef.current = view;
    setView(view);
    if (homeRef.current !== "no") {
      if (followsView(view)) homeRef.current = "there";
      else if (homeRef.current === "there") homeRef.current = "no";
    }
    if (view.zoom < PLACES_FROM_ZOOM) {
      mapRef.current?.setPlaces([]);
      return;
    }
    try {
      const rows = await api.osmPlaces({
        near: { lat: view.lat, lng: view.lng },
        // Only when a route layer is on. With both off the shapes are 70 KB
        // nobody draws.
        geometry: wantsRoutes,
        // A little wider than the view, so a small drag does not blank the
        // edges before the next request lands.
        radiusKm: Math.min(Math.max(view.radiusKm * 1.3, 2), 100),
        limit: 300,
      });
      // A slow answer for a view the user has already left must not overwrite
      // the pins for the view they are actually looking at.
      if (viewRef.current !== view) return;
      // Sieved here rather than asked for per layer: one request answers every
      // combination of switches, and flipping one redraws without a round trip.
      const wanted = (p: ApiPlace) => {
        if (p.kind === "hiking_route" || p.kind === "nature_trail") return layers.hiking;
        if (p.kind === "cycle_route") return layers.cycling;
        return layers.places;
      };

      const pins: MapPlace[] = rows
        .filter(wanted)
        // A route has no coordinate at all; it is drawn from its shape.
        .filter((p: ApiPlace) => (p.lat !== null && p.lng !== null) || p.path_parts?.length)
        .map((p: ApiPlace) => ({
          id: p.id,
          lat: (p.lat ?? 0) as number,
          lng: (p.lng ?? 0) as number,
          name: p.name,
          group: p.group,
          kindLabel: kindLabel(p.kind),
          btnLabel: t("openInMaps", lang),
          pathParts: p.path_parts,
        }));
      mapRef.current?.setPlaces(pins);
    } catch {
      // Keep whatever is on the map; a failed request is not an empty country.
    }
  }, [lang, kindLabel, layers, wantsRoutes]);

  // Tapping a place opens it where the rest of the app opens places — there is
  // no detail screen for an OSM entry, and inventing one here would promise
  // information we do not hold.
  const onPlaceTap = useCallback((_id: string, lat: number, lng: number) => {
    openMaps(lat, lng);
  }, []);

  // A switch flipped is not a new view, so onViewChanged does not fire by
  // itself. Re-asking with the view we last saw redraws with the new choice.
  useEffect(() => {
    if (viewRef.current) void onViewChanged(viewRef.current);
  }, [layers, onViewChanged]);

  const showCountry = useCallback(() => {
    homeRef.current = "no";
    mapRef.current?.flyToCountry();
  }, []);

  // A chosen canton is framed by its own markers, above; only one with nothing
  // to draw is flown to by name. Leaving a canton, a search or a radius shows
  // the country again, or the list would stay cut down to wherever it had led.
  const nothingDrawn = !layers.events || !filtered.some((e) => e.lat && e.lng);
  const lastCanton = useRef<Canton | null>(null);
  const wasNarrowed = useRef(false);
  const goingHome = useRef(false);
  useEffect(() => {
    if (!mapReady) return;
    if (canton && canton !== lastCanton.current && nothingDrawn) {
      mapRef.current?.flyToCanton(canton);
    }
    if (wasNarrowed.current && !narrowed && !goingHome.current) showCountry();
    lastCanton.current = canton;
    wasNarrowed.current = narrowed;
    goingHome.current = false;
  }, [canton, query, narrowed, mapReady, nothingDrawn, showCountry]);

  // ---------------------------------------------------------------------
  // The map opens on the reader's own town.
  //
  // Town, not street: most events only know their town, and a street view
  // would open on an empty street. Without a permission, or far from
  // Luxembourg, the country view stays.
  // ---------------------------------------------------------------------
  const goHome = useCallback((here: { lat: number; lng: number }) => {
    if (!nearLuxembourg(here)) {
      showCountry();
      return;
    }
    homeRef.current = "going";
    mapRef.current?.focus(here.lat, here.lng, TOWN_ZOOM);
  }, [showCountry]);

  // Home, and out of whatever was chosen before.
  const leaveFor = useCallback((here: { lat: number; lng: number }) => {
    goingHome.current = canton !== null || query !== "";
    setCanton(null);
    setQuery("");
    goHome(here);
  }, [canton, query, goHome]);

  // "Near me" was pressed and the device has not answered yet.
  const awaitingHome = useRef(false);
  const [answers, setAnswers] = useState(0);
  const lastAnswer = useRef(0);
  const wentTo = useRef<{ lat: number; lng: number } | null>(null);

  // By itself, once, with a permission given earlier. The position can take a
  // moment: somebody who has searched or zoomed in the meantime is looking at
  // something, and is not pulled away from it.
  const opened = useRef(false);
  useEffect(() => {
    if (!mapReady || !coords || opened.current) return;
    opened.current = true;
    if (awaitingHome.current || narrowed || followsView(viewRef.current)) return;
    goHome(coords);
  }, [mapReady, coords, narrowed, goHome]);

  // Choosing a canton or typing takes the request back.
  useEffect(() => {
    if (canton || query) awaitingHome.current = false;
  }, [canton, query]);

  useEffect(() => {
    // Once per answer. This also runs when a canton is cleared, and the answer
    // to a second press must not be spent on that.
    if (answers === lastAnswer.current) return;
    lastAnswer.current = answers;
    if (!awaitingHome.current) return;
    awaitingHome.current = false;
    // Refused: nothing is taken away, the chosen canton stays.
    if (!coords) return;
    // Already sent there from the last known position, unless they have moved.
    if (!(wentTo.current && distanceKm(wentTo.current, coords) < 2)) leaveFor(coords);
  }, [answers, coords, leaveFor]);

  const onNearMe = useCallback(async () => {
    awaitingHome.current = true;
    wentTo.current = coords;
    if (coords) leaveFor(coords);
    await requestLocation();
    setAnswers((n) => n + 1);
  }, [coords, leaveFor, requestLocation]);

  const onFilters = useCallback((next: Filters) => {
    setFilters(next);
    if (next !== DEFAULT_FILTERS) return;
    // The number on the filter button counts these two as well, so resetting
    // there has to clear them.
    setCanton(null);
    setGroups([]);
    if (homeRef.current === "no") showCountry();
  }, [showCountry]);

  const resetAll = useCallback(() => {
    onFilters(DEFAULT_FILTERS);
    setQuery("");
  }, [onFilters]);

  const onMarkerTap = useCallback(
    (id: string) => {
      router.push(eventHref(id));
    },
    [router],
  );

  // Several events sharing one coordinate. The map used to fan these into a
  // ring at maximum zoom, which drew distinct places where there is one — most
  // of our events carry only a town name. Now the map says how many it holds
  // and the list says which, without inventing positions for any of them.
  const [atOneSpot, setAtOneSpot] = useState<ApiEventSummary[] | null>(null);

  const onClusterTap = useCallback(
    (ids: string[]) => {
      const wanted = new Set(ids);
      // Order as the list below has them, not as the map happened to hand them
      // over: that order is MarkerCluster's internal one and means nothing.
      const rows = filtered.filter((e) => wanted.has(e.id));
      if (rows.length > 0) setAtOneSpot(rows);
    },
    [filtered],
  );

  // Push the current effective theme down to Leaflet whenever it changes.
  useEffect(() => {
    if (!mapReady) return;
    mapRef.current?.setTheme(effective);
    // The map has its own stylesheet and cannot read the palette, so it is
    // told — otherwise the event pins stay emerald on an app the reader has
    // turned blue.
    // Places get a colour half a turn from the accent, so the two are as far
    // apart as hues can be whatever the reader chose. Blue used to be fixed
    // here, which made events and places identical for anyone choosing blue.
    const [place, placeDark] = placeColourFor(accentById(accent).hue, effective);
    mapRef.current?.setAccent(
      palette.primary, palette.primaryDark, palette.primarySoft, place, placeDark,
    );
  }, [effective, mapReady, accent, palette.primary, palette.primaryDark, palette.primarySoft]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.headerSticky}>
        <Text style={styles.h1}>{t("explore", lang)}</Text>
        <View style={styles.searchRow}>
          <View style={styles.searchField}>
            <Ionicons name="search-outline" size={18} color={palette.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t("search", lang)}
              placeholderTextColor={palette.textMuted}
              style={styles.searchInput}
              testID="explore-search-input"
            />
          </View>
          <TouchableOpacity
            onPress={() => setOpen(true)}
            style={styles.filterBtn}
            testID="explore-filter-btn"
          >
            <Ionicons name="options-outline" size={20} color={palette.textPrimary} />
            {activeFilterCount > 0 ? (
              <View style={styles.filterBadge}>
                <Text style={styles.filterBadgeTxt}>{activeFilterCount}</Text>
              </View>
            ) : null}
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
      >
        {/* One button instead of a row of twelve: the row ran off the screen
            with nothing to say so, and a mouse could not drag it. */}
        <View style={styles.cantonRow}>
          <TouchableOpacity
            onPress={() => setCantonOpen(true)}
            style={[styles.cantonBtn, canton !== null && styles.cantonBtnOn]}
            activeOpacity={0.85}
            accessibilityRole="button"
            testID="explore-canton-btn"
          >
            <Text style={styles.cantonBtnTxt} numberOfLines={1}>
              {canton ?? t("allCantons", lang)}
            </Text>
            <Ionicons name="chevron-down" size={18} color={palette.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setGroupsOpen(true)}
            style={[styles.cantonBtn, groups.length > 0 && styles.cantonBtnOn]}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={[t("activityKind", lang), ...chosenGroups.map(groupLabel)].join(", ")}
            testID="explore-group-btn"
          >
            <Text style={styles.cantonBtnTxt} numberOfLines={1}>
              {chosenGroups.length === 0
                ? t("activityKind", lang)
                : chosenGroups.length === 1
                  ? `${chosenGroups[0].sign} ${groupLabel(chosenGroups[0])}`
                  : chosenGroups.map((g) => g.sign).join(" ")}
            </Text>
            <Ionicons name="chevron-down" size={18} color={palette.textMuted} />
          </TouchableOpacity>
        </View>

        {/* What the map draws. Above it, because it is about the drawing. */}
        <View style={styles.layerRow}>
          <Text style={styles.layerLabel}>{t("onTheMap", lang)}</Text>
          <View style={styles.layerChips}>
            {([
              ["events", t("events", lang)],
              ["places", t("places", lang)],
              ["hiking", t("hikingTrails", lang)],
              ["cycling", t("cycleRoutes", lang)],
            ] as [LayerKey, string][]).map(([key, label]) => (
              <TouchableOpacity
                key={key}
                onPress={() => toggleLayer(key)}
                activeOpacity={0.8}
                accessibilityRole="switch"
                accessibilityState={{ checked: layers[key] }}
                accessibilityLabel={label}
                style={[styles.layerChip, layers[key] && styles.layerChipOn]}
                testID={`map-layer-${key}`}
              >
                <View style={[styles.layerDot, layers[key] && styles.layerDotOn]} />
                <Text style={[styles.layerChipTxt, layers[key] && styles.layerChipTxtOn]}>
                  {label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* ------------------------------------------------------------ */}
        {/* Real interactive map — pinch/scroll to street-level zoom.    */}
        {/* ------------------------------------------------------------ */}
        <View style={styles.mapCard} testID="explore-map-card">
          <LeafletMap
            ref={mapRef}
            style={styles.mapInner}
            onReady={() => setMapReady(true)}
            onMarkerTap={onMarkerTap}
            onClusterTap={onClusterTap}
            onPlaceTap={onPlaceTap}
            onViewChanged={onViewChanged}
          />
          <TouchableOpacity
            onPress={() => void onNearMe()}
            style={styles.nearMe}
            activeOpacity={0.85}
            accessibilityRole="button"
            testID="explore-near-me"
          >
            <Ionicons name="locate" size={18} color={palette.primaryDark} />
            <Text style={styles.nearMeTxt}>{t("nearMe", lang)}</Text>
          </TouchableOpacity>
        </View>
        {answers > 0 && locationStatus === "denied" ? (
          <Text style={styles.mapNote} testID="explore-no-position">{t("noPosition", lang)}</Text>
        ) : null}
        {answers > 0 && !narrowed && coords && !nearLuxembourg(coords) ? (
          <Text style={styles.mapNote} testID="explore-abroad">{t("abroad", lang)}</Text>
        ) : null}

        {/* Result list underneath */}
        <Text style={styles.sectionTitle}>
          {loadError
            ? t("failedToLoad", lang)
            : loading
              ? t("loading", lang)
              : `${filtered.length} ${filtered.length === 1 ? t("result", lang) : t("results", lang)}${
                  // A count that drops from 781 to 40 without a word reads as
                  // a failure. Said out loud, it reads as the map working.
                  canton ? ` · ${canton}`
                    : !narrowed && followsView(view) ? ` · ${t("inThisView", lang)}` : ""
                }`}
        </Text>

        {events === null && !loadError ? (
          <View style={styles.empty} testID="explore-loading">
            <ActivityIndicator color={palette.primary} />
          </View>
        ) : events === null ? null : filtered.length === 0 ? (
          <View style={styles.empty} testID="explore-empty">
            <Ionicons name="leaf-outline" size={40} color={palette.textMuted} />
            <Text style={styles.emptyTxt}>
              {t(activeFilterCount > 0 || narrowed ? "noMatch" : "noResults", lang)}
            </Text>
            {activeFilterCount > 0 || narrowed ? (
              <TouchableOpacity onPress={resetAll} style={styles.emptyBtn} testID="explore-reset">
                <Text style={styles.emptyBtnTxt}>{t("resetFilters", lang)}</Text>
              </TouchableOpacity>
            ) : null}
            {!narrowed && followsView(view) ? (
              <TouchableOpacity onPress={showCountry} style={styles.emptyBtn} testID="explore-whole-country">
                <Text style={styles.emptyBtnTxt}>{t("wholeCountry", lang)}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : (
          filtered.slice(0, 30).map((e) => (
            <TouchableOpacity
              key={e.id}
              onPress={() => router.push(eventHref(e.id))}
              style={styles.resultCard}
              activeOpacity={0.9}
              testID={`explore-result-${e.id}`}
            >
              <View style={styles.resultIconWrap}>
                <Ionicons
                  name="location"
                  size={18}
                  color={palette.primaryDark}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.resultTitle} numberOfLines={1}>
                  {pickLang(e.title, lang) ?? e.title.en}
                </Text>
                <Text style={styles.resultSub} numberOfLines={1}>
                  {[e.town, e.canton].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={palette.textMuted} />
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      <FilterSheet
        open={open}
        filters={filters}
        onChange={onFilters}
        onClose={() => setOpen(false)}
        hasLocation={coords !== null}
        onRequestLocation={requestLocation}
      />

      <Modal
        animationType="slide"
        transparent
        visible={cantonOpen}
        onRequestClose={() => setCantonOpen(false)}
        statusBarTranslucent
      >
        <Pressable style={styles.spotBackdrop} onPress={() => setCantonOpen(false)} />
        <View style={styles.spotSheet} testID="canton-sheet">
          <View style={styles.spotHandle} />
          <Text style={styles.spotTitle}>{t("browseByCanton", lang)}</Text>
          <ScrollView style={styles.spotList} showsVerticalScrollIndicator={false}>
            {[null, ...CANTONS].map((c) => (
              <TouchableOpacity
                key={c ?? "all"}
                style={styles.spotRow}
                onPress={() => {
                  setCanton(c);
                  // Also when none was set: "all" next to a list of one town
                  // would be the old contradiction again.
                  if (c === null) showCountry();
                  setCantonOpen(false);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: canton === c }}
                testID={`explore-canton-${c ?? "all"}`}
              >
                <Text style={[styles.spotRowTitle, { flex: 1 }]}>{c ?? t("allCantons", lang)}</Text>
                <Text style={styles.cantonCount}>{count(c ? perCanton.filter((e) => e.canton === c) : perCanton)}</Text>
                <Ionicons
                  name={canton === c ? "checkmark-circle" : "ellipse-outline"}
                  size={20}
                  color={canton === c ? palette.primary : palette.border}
                />
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      </Modal>

      <Modal
        animationType="slide"
        transparent
        visible={groupsOpen}
        onRequestClose={() => setGroupsOpen(false)}
        statusBarTranslucent
      >
        <Pressable style={styles.spotBackdrop} onPress={() => setGroupsOpen(false)} />
        <View style={styles.spotSheet} testID="group-sheet">
          <View style={styles.spotHandle} />
          <Text style={styles.spotTitle}>{t("activityKind", lang)}</Text>
          <ScrollView style={styles.spotList} showsVerticalScrollIndicator={false}>
            <TouchableOpacity
              style={styles.spotRow}
              onPress={() => setGroups([])}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: groups.length === 0 }}
              testID="explore-group-all"
            >
              <Text style={[styles.spotRowTitle, { flex: 1 }]}>{t("allActivities", lang)}</Text>
              <Text style={styles.cantonCount}>{count(perGroup)}</Text>
              <Ionicons
                name={groups.length === 0 ? "checkmark-circle" : "ellipse-outline"}
                size={22}
                color={groups.length === 0 ? palette.primary : palette.border}
              />
            </TouchableOpacity>
            {EVENT_GROUPS.map((g) => {
              const on = groups.includes(g.id);
              return (
                <TouchableOpacity
                  key={g.id}
                  style={styles.spotRow}
                  onPress={() =>
                    setGroups((now) => (on ? now.filter((id) => id !== g.id) : [...now, g.id]))
                  }
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  testID={`explore-group-${g.id}`}
                >
                  <View style={[styles.groupDot, { backgroundColor: g.colour }]}>
                    <Text style={styles.groupSign}>{g.sign}</Text>
                  </View>
                  <Text style={[styles.spotRowTitle, { flex: 1 }]}>{groupLabel(g)}</Text>
                  <Text style={styles.cantonCount}>
                    {count(perGroup.filter((e) => inGroups(e.category, [g.id])))}
                  </Text>
                  <Ionicons
                    name={on ? "checkmark-circle" : "ellipse-outline"}
                    size={22}
                    color={on ? palette.primary : palette.border}
                  />
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <TouchableOpacity
            onPress={() => setGroupsOpen(false)}
            style={styles.sheetDone}
            activeOpacity={0.85}
            testID="explore-group-done"
          >
            <Text style={styles.sheetDoneTxt}>{t("showResults", lang)}</Text>
          </TouchableOpacity>
        </View>
      </Modal>

      {/* What used to be a ring of pins around a village. */}
      <Modal
        animationType="slide"
        transparent
        visible={atOneSpot !== null}
        onRequestClose={() => setAtOneSpot(null)}
        statusBarTranslucent
      >
        <Pressable style={styles.spotBackdrop} onPress={() => setAtOneSpot(null)} />
        <View style={styles.spotSheet} testID="same-spot-sheet">
          <View style={styles.spotHandle} />
          <Text style={styles.spotTitle}>
            {t("eventsAtThisSpot", lang)}
            {atOneSpot ? ` (${atOneSpot.length})` : ""}
          </Text>
          <Text style={styles.spotNote}>{t("sameSpotNote", lang)}</Text>
          <ScrollView style={styles.spotList} showsVerticalScrollIndicator={false}>
            {(atOneSpot ?? []).map((e) => (
              <TouchableOpacity
                key={e.id}
                style={styles.spotRow}
                onPress={() => {
                  setAtOneSpot(null);
                  router.push(eventHref(e.id));
                }}
                testID={`same-spot-${e.id}`}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.spotRowTitle} numberOfLines={2}>
                    {pickLang(e.title, lang) ?? e.title.en}
                  </Text>
                  <Text style={styles.spotRowMeta}>
                    {e.start_date}
                    {e.town ? ` · ${e.town}` : ""}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={palette.textMuted} />
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const makeStyles = (palette: Palette, shadow: ReturnType<typeof shadowFor>, mode: "light" | "dark") => StyleSheet.create({
  // The map's layer switches. A dot rather than a tick: it is the colour the
  // layer draws with, so the row doubles as the map's legend.
  layerRow: { paddingHorizontal: 20, paddingBottom: 10, gap: 8 },
  layerLabel: {
    fontSize: 12, fontWeight: "700", letterSpacing: 0.6,
    textTransform: "uppercase", color: palette.textMuted,
  },
  layerChips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  layerChip: {
    flexDirection: "row", alignItems: "center", gap: 7,
    paddingVertical: 7, paddingHorizontal: 12,
    borderRadius: 999, borderWidth: 1,
    borderColor: palette.border, backgroundColor: palette.surface,
  },
  layerChipOn: { borderColor: palette.primary, backgroundColor: palette.primaryLight },
  layerDot: {
    width: 9, height: 9, borderRadius: 999,
    backgroundColor: palette.border,
  },
  layerDotOn: { backgroundColor: palette.primary },
  layerChipTxt: { fontSize: 13, color: palette.textSecondary },
  layerChipTxtOn: { color: palette.primaryDark, fontWeight: "700" },
  // The sheet that replaced the ring of pins.
  spotBackdrop: { flex: 1, backgroundColor: "rgba(15, 23, 42, 0.45)" },
  spotSheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: "70%",
    backgroundColor: palette.surface,
    borderTopLeftRadius: radii.xxl,
    borderTopRightRadius: radii.xxl,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 28,
    ...shadow.card,
  },
  spotHandle: {
    width: 56,
    height: 5,
    borderRadius: 999,
    backgroundColor: palette.border,
    alignSelf: "center",
    marginBottom: 14,
  },
  spotTitle: { fontSize: 18, fontWeight: "700", color: palette.textPrimary },
  spotNote: {
    fontSize: 12,
    color: palette.textSecondary,
    lineHeight: 17,
    marginTop: 4,
    marginBottom: 12,
  },
  spotList: { flexGrow: 0 },
  spotRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: palette.border,
  },
  spotRowTitle: { fontSize: 15, fontWeight: "600", color: palette.textPrimary },
  spotRowMeta: { fontSize: 12, color: palette.textSecondary, marginTop: 2 },
  safe: { flex: 1, backgroundColor: palette.background },
  headerSticky: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 4,
    backgroundColor: palette.background,
    borderBottomWidth: 1,
    borderBottomColor: palette.borderSoft,
  },
  h1: {
    fontSize: 30,
    fontWeight: "800",
    color: palette.textPrimary,
    letterSpacing: -0.5,
  },
  searchRow: { marginTop: 14, flexDirection: "row", gap: 10 },
  searchField: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: palette.surface,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: palette.border,
    height: 44,
  },
  searchInput: { flex: 1, fontSize: 14, color: palette.textPrimary },
  filterBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    justifyContent: "center",
    alignItems: "center",
  },
  filterBadge: {
    position: "absolute",
    top: -4,
    right: -4,
    backgroundColor: palette.primary,
    borderRadius: 999,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    justifyContent: "center",
    alignItems: "center",
  },
  filterBadgeTxt: { color: onAccent(mode), fontSize: 11, fontWeight: "700" },
  list: { paddingBottom: 32 },

  cantonRow: { flexDirection: "row", gap: 10, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 12 },
  cantonBtn: {
    flex: 1, flexDirection: "row", alignItems: "center", gap: 6,
    minHeight: 48, paddingHorizontal: 14,
    borderRadius: radii.md, borderWidth: 1,
    borderColor: palette.border, backgroundColor: palette.surface,
  },
  cantonBtnOn: { borderColor: palette.primary, backgroundColor: palette.primaryLight },
  cantonBtnTxt: { flex: 1, fontSize: 15, fontWeight: "700", color: palette.textPrimary },
  cantonCount: { fontSize: 14, fontWeight: "700", color: palette.primaryDark },
  groupDot: { width: 34, height: 34, borderRadius: 999, alignItems: "center", justifyContent: "center",
    // Four of the six are too dark to stand out from a dark sheet by themselves.
    borderWidth: mode === "dark" ? 1.5 : 0, borderColor: palette.textSecondary },
  groupSign: { fontSize: 17 },
  sheetDone: {
    minHeight: 48, marginTop: 14, borderRadius: 999,
    alignItems: "center", justifyContent: "center", backgroundColor: palette.primary,
  },
  sheetDoneTxt: { fontSize: 15, fontWeight: "700", color: onAccent(mode) },
  nearMe: {
    position: "absolute", top: 10, right: 10,
    flexDirection: "row", alignItems: "center", gap: 6,
    minHeight: 44, paddingHorizontal: 14,
    borderRadius: 999, borderWidth: 1,
    borderColor: palette.border, backgroundColor: palette.surface,
  },
  nearMeTxt: { fontSize: 14, fontWeight: "700", color: palette.textPrimary },
  mapNote: { paddingHorizontal: 20, paddingTop: 8, fontSize: 13, color: palette.textSecondary },
  emptyBtn: {
    minHeight: 44, paddingHorizontal: 18, justifyContent: "center",
    borderRadius: 999, borderWidth: 1, borderColor: palette.primary,
  },
  emptyBtnTxt: { fontSize: 14, fontWeight: "700", color: palette.primaryDark },

  mapCard: {
    marginHorizontal: 20,
    marginTop: 4,
    marginBottom: 20,
    borderRadius: radii.lg,
    overflow: "hidden",
    backgroundColor: palette.surface,
    height: 380,
    ...shadow.card,
  },
  mapInner: { flex: 1 },

  sectionTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: palette.textMuted,
    letterSpacing: 1.2,
    marginHorizontal: 20,
    marginTop: 4,
    marginBottom: 12,
    textTransform: "uppercase",
  },

  resultCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: palette.surface,
    marginHorizontal: 20,
    marginBottom: 8,
    padding: 12,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: palette.borderSoft,
  },
  resultIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 999,
    backgroundColor: palette.primaryLight,
    justifyContent: "center",
    alignItems: "center",
  },
  resultTitle: { fontSize: 14, fontWeight: "700", color: palette.textPrimary },
  resultSub: { fontSize: 12, color: palette.textMuted, marginTop: 2 },

  empty: {
    alignItems: "center",
    padding: 32,
    marginHorizontal: 20,
    backgroundColor: palette.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: palette.borderSoft,
  },
  emptyTxt: { marginTop: 10, color: palette.textMuted, fontSize: 13 },
});
