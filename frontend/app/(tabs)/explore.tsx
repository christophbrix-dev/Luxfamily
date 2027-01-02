import { Ionicons } from "@expo/vector-icons";
import { openMaps } from "@/src/utils/openMaps";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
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
import { PlaceHits } from "@/src/components/PlaceHits";
import { SearchField } from "@/src/components/SearchField";
import { useAgainWhenBack } from "@/src/utils/offline";
import { OfflineNote } from "@/src/components/OfflineNote";
import { LoadFailed } from "@/src/components/LoadFailed";
import { LocationNote } from "@/src/components/LocationNote";
import { ageSpan, asPickable, forReader, kidsAges, notWithSmall } from "@/src/utils/homePicks";
import { PICKS } from "@/src/data/picks";
import { ageKnown, asked, found, placeGroupFor, plain, soldOut, suitsAges, withoutSoldOut } from "@/src/utils/eventLists";
import { usePlaceState } from "@/src/hooks/usePlaceState";
import { titleMeans } from "@/src/i18n/glossary";
import { placeTitle } from "@/src/utils/placeWords";
import { useApp } from "@/src/contexts/AppContext";
import { storage } from "@/src/utils/storage";
import { CANTONS, type Canton } from "@/src/data/places";
import { COMMUNE_POINTS } from "@/src/data/communePoints";
import { townIn } from "@/src/data/lbTowns";
import { whereIn } from "@/src/i18n/where";
import { kmFromTown } from "@/src/i18n/fromTown";
import { foldPlaces, shownKm, trailKm } from "@/src/utils/placeLists";
import { communeAsked, isAbroad, otherNames } from "@/src/data/townNames";
import { fromHome, homeCantons, homePoints } from "@/src/utils/cantons";
import {
  EVENT_GROUPS, type EventGroup, PLACE_GROUPS, TRAILS, inGroups, lookOf, lookOfPlace, trailOf,
} from "@/src/data/eventGroups";
import { t } from "@/src/i18n/strings";
import { pickLang } from "@/src/i18n/pickLang";
import { optionLabel } from "@/src/i18n/optionLabels";
import { type Palette, onAccent, radii, shadowFor } from "@/src/theme";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { useNow } from "@/src/hooks/useNow";
import { useUserLocation } from "@/src/hooks/useUserLocation";
import { byWhen, isGone, todayIso } from "@/src/utils/eventDates";
import { api, type ApiEventSummary, type ApiPlace, type PlaceLabels, type PlacesMeta } from "@/src/utils/api";
import { dateWindow } from "@/src/utils/eventQuery";
import { uncertaintyMetres } from "@/src/utils/placePrecision";
import { eventWhen } from "@/src/utils/eventWhen";
import { eventHref } from "@/src/utils/toPlace";
import {
  FOLLOW_FROM_ZOOM, CANTON_ZOOM, TOWN_ZOOM, untouched, distanceKm, followsView, homeZoom, nearLuxembourg, shouldFrame, withinView,
} from "@/src/utils/viewport";

const NO_AGES: string[] = [];

/** The length the tourist office gives for the trail on our own list, where it is one of those. */
const knownKm = (p: ApiPlace) => PICKS.find((one) => one.walk && plain(one.name) === plain(p.name))?.walk?.km;

/** How many rows a list grows by. */
const PAGE = 30;

export default function Explore() {
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  const router = useRouter();
  const { lang, userProfile } = useApp();
  // Never prompts on mount — it picks up a permission granted earlier, and the
  // prompt only ever follows the user pressing a radius chip or "near me".
  const { coords, request: requestLocation } = useUserLocation();
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [open, setOpen] = useState(false);
  // "What's on there", from one of our places.
  const { q, at: askedAt } = useLocalSearchParams<{ q?: string; at?: string }>();
  const [query, setQuery] = useState(q ?? "");
  const sentHere = useRef(Boolean(q));
  const [canton, setCanton] = useState<Canton | null>(null);
  const [cantonOpen, setCantonOpen] = useState(false);
  // Which of the six activity groups to show; none chosen means all of them.
  const [groups, setGroups] = useState<string[]>([]);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const chosenGroups = EVENT_GROUPS.filter((g) => groups.includes(g.id));
  const groupLabel = (g: EventGroup) => g.categories.map((c) => optionLabel(c, lang)).join(", ");
  // The position, but only while a radius uses it: the calendar must not be
  // loaded a second time because the reader's town became known.
  const homeCanton = useMemo(() => homePoints(userProfile.preferredCantons)[0], [userProfile.preferredCantons]);
  const homes = useMemo(() => homeCantons(userProfile.preferredCantons), [userProfile.preferredCantons]);
  // Measured here, from the position or from their canton, as on the events tab.
  // Sent to the server it did nothing for whoever had shared no position.
  const radiusKm = Number(/^\d+/.exec(filters.distance)?.[0] ?? 0);
  const canMeasure = coords !== null || homes.length > 0;
  const radiusOn = radiusKm > 0 && canMeasure;
  // A canton, a search or a radius says itself where to look, so the list is
  // not cut down to the map view on top of it.
  const narrowed = canton !== null || query.trim() !== "" || radiusOn;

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

  // Not the ages: they are sieved here, and ticking one must not load it all again.
  const { category, date } = filters;
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoadError(false);
    setLoading(true);
    try {
      const rows = await api.publicEvents({
        category,
        ...dateWindow(date),
      });
      if (seq === loadSeq.current) setEvents(rows);
    } catch {
      if (seq === loadSeq.current) setLoadError(true);
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [category, date]);

  useEffect(() => {
    load();
  }, [load]);
  useAgainWhenBack(() => void load());

  // Everything the server was not asked for: canton, group, search and view.
  // The rest has already been applied to the whole calendar rather than to a
  // page of it — including the date chip, which used to be drawn, counted in
  // the badge, and then never applied to anything at all.
  //
  // One function for the list and for the numbers in both pickers, so a number
  // beside a choice is the number of events that choice leads to.
  // As text, so that ten more minutes without an ending redraw nothing.
  const now = useNow();
  const overIds = (events ?? []).filter((e) => isGone(e, now)).map((e) => e.id).join(" ");
  const over = useMemo(() => new Set(overIds.split(" ")), [overIds]);
  const own = userProfile.persona === "family" ? userProfile.childAgeGroups : NO_AGES;
  const ownChildren = own.length > 0 && own.length === filters.age.length && own.every((age) => filters.age.includes(age));
  const ownAges = useMemo(() => kidsAges(userProfile.persona, userProfile.childAgeGroups), [userProfile.persona, userProfile.childAgeGroups]);
  const select = useCallback((by: { canton: boolean; groups: boolean }): ApiEventSummary[] => {
    return (events ?? []).filter((e) => {
      if (over.has(e.id)) return false;
      if (by.canton && canton && e.canton !== canton) return false;
      if (radiusOn && (coords ? distanceKm(coords, e) : fromHome(e, userProfile.preferredCantons, 0)?.km ?? Infinity) > radiusKm) return false;
      // "My children" is who they are, not only a number: what is made for them.
      if (ownChildren && !forReader(asPickable(e), ownAges)) return false;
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
      if (!ownChildren && filters.age.length && notWithSmall(asPickable(e), Math.max(...filters.age.map((g) => ageSpan(g)[1])))) return false;
      return suitsAges(e, filters.age) && found(e, query,
        // "Theatre & cinema" made every play an answer to "cinema".
        [...e.category.filter((c) => c !== "Theatre" || !/kino|cin[eé]|film/i.test(query)).map((c) => optionLabel(c, lang)), ...asked(otherNames(e.town), query), ...asked(otherNames(e.canton), query), e.village ?? "", townIn("lb", e.village ?? "")]);
    });
  }, [events, narrowed, canton, groups, query, lang, view, filters.age, over, ownChildren, ownAges, radiusOn, radiusKm, coords, userProfile.preferredCantons]);

  const filtered = useMemo(() => {
    const rows = select({ canton: true, groups: true });
    // Those that say who they are for come first; the others may suit as well.
    const today = todayIso(now);
    rows.sort((a, b) => byWhen(a, b, today));
    const known = filters.age.length ? [...rows.filter(ageKnown), ...rows.filter((e) => !ageKnown(e))] : rows;
    // And what is full at the very end.
    return [...known.filter((e) => !soldOut(e.title)), ...known.filter((e) => soldOut(e.title))];
  }, [select, filters.age, now]);
  const [shown, setShown] = useState(PAGE);
  // A new question starts at the top again.
  useEffect(() => setShown(PAGE), [filters, query, canton, groups]);
  // Categories nothing is filed under answer "0" and nothing else. Known from the
  // list as it is without a category.
  const everything = useRef<Set<string> | null>(null);
  if (events && category.length === 0 && date === "Anytime") everything.current = new Set(events.flatMap((e) => e.category));
  const present = everything.current;
  const perCanton = useMemo(() => select({ canton: false, groups: true }), [select]);
  const perGroup = useMemo(() => select({ canton: true, groups: false }), [select]);
  /** Before the events are here a count is unknown, not zero. */
  const count = (rows: ApiEventSummary[]) => (events === null ? "" : rows.length);

  const activeFilterCount =
    (ownChildren ? 1 : filters.age.length) +
    filters.category.length +
    (filters.date !== "Anytime" ? 1 : 0) +
    // Counted only when it is actually in effect. Counting a radius the app
    // cannot apply would put a number on the badge for a filter that narrows
    // nothing — which is precisely what the date chip used to do.
    (radiusOn ? 1 : 0) +
    (canton ? 1 : 0) +
    groups.length;

  // ---------------------------------------------------------------------
  // What the screen is showing: one thing at a time.
  //
  // It used to be four switches, all on. 628 events, 300 places and forty
  // trails lay on top of each other, two of them drawn as the same green
  // bubble, and the list underneath knew only about the events. Now the reader
  // says what they are looking for, and map, list and filters all answer that.
  // ---------------------------------------------------------------------
  type Mode = "events" | "places" | "routes";
  const MODE_KEY = "lux.map.mode";
  const [mode, setMode] = useState<Mode>("events");
  useEffect(() => {
    storage.getItem<string>(MODE_KEY, "").then((saved) => {
      // The trails have no search, and whoever came back to them missed it.
      // Sent here to see what is on: then it is the events.
      if (saved === "places" && !sentHere.current) setMode(saved);
    });
  }, []);
  const chooseMode = useCallback((next: Mode) => {
    setMode(next);
    void storage.setItem(MODE_KEY, next);
  }, []);

  useEffect(() => {
    sentHere.current = Boolean(q);
    if (!q) return;
    // Among the events, and out of whatever was chosen here before.
    setQuery(q);
    setMode("events");
    setFilters(DEFAULT_FILTERS);
    setCanton(null);
    setGroups([]);
  }, [q, askedAt]);

  // Which trails to draw. At least one kind stays on: with both off the map
  // would be empty and nothing on the screen would say why.
  const [trails, setTrails] = useState({ hiking: true, cycling: true });
  const toggleTrail = useCallback((key: "hiking" | "cycling") => {
    setTrails((now) => {
      const next = { ...now, [key]: !now[key] };
      return next.hiking || next.cycling ? next : { hiking: key !== "hiking", cycling: key !== "cycling" };
    });
  }, []);

  /** One kind of place, or null for all of them. */
  const [placeGroup, setPlaceGroup] = useState<string | null>(null);
  const [kindsOpen, setKindsOpen] = useState(false);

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
  /** A filter was just set: its answer is brought into the picture, wherever the map was. */
  const askedAnew = useRef(false);

  useEffect(() => {
    if (!mapReady) return;
    const markers: MapEvent[] = filtered
      .filter((e) => e.lat && e.lng && !(e.lat === 0 && e.lng === 0))
      .map((e) => ({
        id: e.id,
        lat: e.lat,
        lng: e.lng,
        title: pickLang(e.title, lang) ?? e.title.en ?? "",
        town: townIn(lang, e.town),
        canton: townIn(lang, e.canton),
        ...lookOf(e.category, groups),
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
    const fitKey = JSON.stringify([events?.length ?? 0, canton, groups, query, filters, mode]);
    const shouldFit = shouldFrame({
      changed: fitKey !== fitKeyRef.current, narrowed: narrowed || askedAnew.current, centred: homeRef.current !== "no", view: viewRef.current,
    });
    fitKeyRef.current = fitKey;
    // With nothing chosen the answer is the country, not the box around
    // whatever happens to lie furthest out.
    const chosen = narrowed || activeFilterCount > 0;
    mapRef.current?.setEvents(mode === "events" ? markers : [], shouldFit && chosen);
    if (shouldFit && !chosen && mode === "events") mapRef.current?.flyToCountry();
  }, [filtered, mapReady, lang, mode, events, narrowed, canton, groups, query, filters, activeFilterCount]);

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
  const MAX_PLACES = 300;
  const placesSeq = useRef(0);
  /** What the list shows for places and trails; null until there is an answer. */
  const [placeRows, setPlaceRows] = useState<ApiPlace[] | null>(null);
  /** There are more than we asked for, so an empty corner is not empty. */
  const [placesCut, setPlacesCut] = useState(false);
  const [placesError, setPlacesError] = useState(false);

  // The taxonomy's own translations, so a pin says "Spillplaz" rather than the
  // raw OpenStreetMap tag `playground`.
  const [placesMeta, setPlacesMeta] = useState<PlacesMeta | null>(null);
  // Asked again with the next choice if it failed: without it the sheet of
  // kinds is a column of signs with no words beside them.
  const hasMeta = placesMeta !== null;
  useEffect(() => {
    if (!hasMeta) api.placesMeta().then(setPlacesMeta).catch(() => {});
  }, [hasMeta, mode, kindsOpen]);

  const labelOf = useCallback(
    (entry: PlaceLabels | undefined): string => {
      if (!entry) return "";   // no invented label for a tag we do not know
      if (lang === "lb") return entry.label_lb || entry.label_de;
      if (lang === "de") return entry.label_de;
      if (lang === "fr") return entry.label_fr;
      if (lang === "pt") return entry.label_pt || entry.label_fr;
      return entry.label_en;
    },
    [lang],
  );
  const kindLabel = useCallback(
    (kind: string) => labelOf(placesMeta?.categories?.[kind]), [labelOf, placesMeta],
  );
  const nameOf = useCallback(
    (p: ApiPlace) => placeTitle(p, placesMeta?.categories?.[p.kind]?.label_de, kindLabel(p.kind), (name) => townIn(lang, name)),
    [placesMeta, kindLabel, lang],
  );
  // "Wanderen & Weeër" would promise the trails, which have their own view.
  // What is left of that group here is its fitness trails.
  const placeGroupLabel = (id: string) =>
    id === "hike" ? kindLabel("fitness_trail") : labelOf(placesMeta?.groups?.[id]);

  const onViewChanged = useCallback(async (view: MapView) => {
    viewRef.current = view;
    if (!view.framed) askedAnew.current = false;
    setView(view);
    if (homeRef.current !== "no") {
      if (followsView(view)) homeRef.current = "there";
      else if (homeRef.current === "there") homeRef.current = "no";
    }
    const seq = ++placesSeq.current;
    setPlacesError(false);
    if (mode === "events" || view.zoom < PLACES_FROM_ZOOM) {
      mapRef.current?.setPlaces([]);
      setPlaceRows(null);
      return;
    }
    try {
      const rows = await api.osmPlaces({
        near: { lat: view.lat, lng: view.lng },
        // The trails are in the taxonomy's "hike". Asking for it alone keeps
        // them from being crowded out of the answer by the nearest benches.
        // Asked for the fitness trails, for the same reason, by kind.
        group: mode === "routes" ? "hike" : placeGroup === "hike" ? undefined : placeGroup ?? undefined,
        kind: mode === "places" && placeGroup === "hike" ? "fitness_trail" : undefined,
        // Shapes are 70 KB, and only trails have one.
        geometry: mode === "routes",
        // A little wider than the view, so a small drag does not blank the
        // edges before the next request lands.
        radiusKm: Math.min(Math.max(view.radiusKm * 1.3, 2), 100),
        limit: MAX_PLACES,
      });
      // A slow answer for a view or a choice the user has already left must not
      // overwrite the pins for what they are actually looking at.
      if (seq !== placesSeq.current) return;
      const found = rows
        .filter((p: ApiPlace) => {
          const trail = trailOf(p.kind);
          return mode === "routes" ? trail !== null && trails[trail] : trail === null;
        })
        // A route has no coordinate at all; it is drawn from its shape.
        .filter((p: ApiPlace) => (p.lat !== null && p.lng !== null) || p.path_parts?.length);
      // The shortest trail first: the nearest one was always the E3.
      const shown = mode === "routes"
        ? found.map((p) => ({ p, far: shownKm(p.kind, trailKm(p.path_parts), knownKm(p)) ?? Infinity })).sort((a, b) => a.far - b.far).map(({ p }) => p)
        : foldPlaces(found);
      setPlaceRows(shown);
      // Nearest first, so the answer is complete as far out as its last row.
      const reach = rows[rows.length - 1]?.distance_km ?? 0;
      setPlacesCut(rows.length >= MAX_PLACES && reach < view.radiusKm);
      const pins: MapPlace[] = shown.map((p: ApiPlace) => ({
        id: p.id,
        lat: p.lat,
        lng: p.lng,
        name: nameOf(p),
        ...lookOfPlace(p.kind, p.group),
        kindLabel: kindLabel(p.kind),
        btnLabel: t("openInMaps", lang),
        pathParts: p.path_parts,
      }));
      mapRef.current?.setPlaces(pins);
    } catch {
      // Keep whatever is on the map; a failed request is not an empty country.
      if (seq === placesSeq.current) setPlacesError(true);
    }
  }, [lang, kindLabel, nameOf, mode, trails, placeGroup]);

  // Tapping a place opens it where the rest of the app opens places — there is
  // no detail screen for an OSM entry, and inventing one here would promise
  // information we do not hold.
  const onPlaceTap = useCallback((_id: string, lat: number, lng: number) => {
    openMaps(lat, lng);
  }, []);

  // Playgrounds do not stay while the trails are being fetched, neither in the
  // list nor on the map. With the network gone they would stand there under the
  // wrong name. Moving the map is different: there the old pins are still true.
  useEffect(() => {
    setPlaceRows(null);
    mapRef.current?.setPlaces([]);
  }, [mode, placeGroup]);

  // A switch flipped is not a new view, so onViewChanged does not fire by
  // itself. Re-asking with the view we last saw redraws with the new choice.
  useEffect(() => {
    if (viewRef.current) void onViewChanged(viewRef.current);
  }, [onViewChanged]);

  const showCountry = useCallback(() => {
    homeRef.current = "no";
    mapRef.current?.flyToCountry();
  }, []);

  // ---------------------------------------------------------------------
  // The map opens on the reader's own town.
  //
  // Town, not street: most events only know their town, and a street view
  // would open on an empty street. Where the town has nothing on, a little
  // further out; see homeZoom. Without a permission, or far from Luxembourg,
  // the country view stays.
  // ---------------------------------------------------------------------
  const homeEvents = useMemo(
    () => (events ?? []).filter((e) => e.lat && e.lng && inGroups(e.category, groups)),
    [events, groups],
  );
  const guessedHome = useRef<{ lat: number; lng: number; closest: number } | null>(null);
  const goHome = useCallback((here: { lat: number; lng: number }, closest = TOWN_ZOOM) => {
    if (!nearLuxembourg(here)) {
      showCountry();
      return;
    }
    homeRef.current = "going";
    const seen = viewRef.current;
    const reachAtTown = seen ? seen.reachKm * 2 ** (seen.zoom - TOWN_ZOOM) : 4;
    // Places are everywhere, and before the events are here we know nothing.
    const known = mode !== "events" || homeEvents.length > 0;
    guessedHome.current = known ? null : { ...here, closest };
    mapRef.current?.focus(here.lat, here.lng,
      Math.min(closest, mode === "events" && known ? homeZoom(here, homeEvents, reachAtTown) : TOWN_ZOOM));
  }, [showCountry, mode, homeEvents]);
  // A chosen canton is framed by its own markers, above; only one with nothing
  // to draw is flown to by name. Leaving a canton, a search or a radius shows
  // the country again, or the list would stay cut down to wherever it had led.
  const nothingDrawn = mode !== "events" || !filtered.some((e) => e.lat && e.lng);
  const lastCanton = useRef<Canton | null>(null);
  const wasNarrowed = useRef(false);
  const goingHome = useRef(false);
  useEffect(() => {
    if (!mapReady) return;
    if (canton && canton !== lastCanton.current && nothingDrawn) {
      mapRef.current?.flyToCanton(canton);
    }
    // Back to their own corner, not to the whole country: from there "places"
    // was empty, and a tap on "closer" led to Ettelbruck.
    if (wasNarrowed.current && !narrowed && !goingHome.current) {
      if (homeCanton) goHome(homeCanton, CANTON_ZOOM);
      else showCountry();
    }
    lastCanton.current = canton;
    wasNarrowed.current = narrowed;
    goingHome.current = false;
  }, [canton, query, narrowed, mapReady, nothingDrawn, showCountry, homeCanton, goHome]);

  // "Near me" pressed while the calendar was still loading: look again once it
  // is here, or Clervaux would open on "0 results" after all.
  useEffect(() => {
    const here = guessedHome.current;
    if (here && homeEvents.length > 0 && homeRef.current !== "no") goHome(here, here.closest);
  }, [homeEvents, goHome]);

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
  //
  // With events it waits for the first answer of the calendar, because how
  // close to look depends on what is on there.
  const opened = useRef(false);
  // Nobody has moved or zoomed the map since it opened on their canton.
  const cantonShown = useRef<{ lat: number; lng: number } | null>(null);
  const stillAtCanton = useCallback(() => {
    const seen = viewRef.current;
    return cantonShown.current !== null && seen !== null
      && untouched(seen, cantonShown.current);
  }, []);
  const settled = mode !== "events" || events !== null || loadError;
  useEffect(() => {
    if (!mapReady || !coords || !settled || opened.current) return;
    opened.current = true;
    // The position may come a moment after the canton below was shown.
    if (awaitingHome.current || narrowed || (followsView(viewRef.current) && !stillAtCanton())) return;
    goHome(coords);
  }, [mapReady, coords, settled, narrowed, goHome, stillAtCanton]);

  // Without a position, on the canton they said they live in. Two families from
  // Wiltz zoomed into the middle of the country and landed in Helperknapp. Of
  // several it is the first; the map can only be in one place.
  useEffect(() => {
    const shown = cantonShown.current;
    if (!mapReady || !settled || coords || !homeCanton || (shown?.lat === homeCanton.lat && shown.lng === homeCanton.lng)) return;
    const free = !awaitingHome.current && !narrowed && (!followsView(viewRef.current) || stillAtCanton());
    cantonShown.current = homeCanton;
    if (free) goHome(homeCanton, CANTON_ZOOM);
  }, [mapReady, settled, coords, homeCanton, narrowed, goHome, stillAtCanton]);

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

  const openOf = usePlaceState();
  const farFrom = (e: ApiEventSummary): string => {
    const far = e.geocode_precision === "canton" ? null : fromHome(e, userProfile.preferredCantons);
    return far ? kmFromTown(far, lang) : "";
  };

  const farOf = (p: ApiPlace): string => {
    if (mode === "routes") {
      const km = shownKm(p.kind, trailKm(p.path_parts), knownKm(p));
      // Whole kilometres of what is drawn; of the long ones only a part is ours.
      // "≈ 1 km" under a place is how far it is, and under a trail it was how long.
      const long = km === null ? "" : km < 10 ? km.toFixed(1).replace(".", lang === "en" ? "." : ",") : km.toFixed(0);
      return km === null ? "" : t("trailLength", lang).replace("{km}", long);
    }
    if (coords && nearLuxembourg(coords) && p.lat !== null && p.lng !== null) return `${distanceKm(coords, { lat: p.lat, lng: p.lng }).toFixed(1)} km`;
    const far = fromHome(p, userProfile.preferredCantons, 0);
    return far ? kmFromTown(far, lang, "kmFrom", true) : "";
  };

  /** "Wanseler" has nothing on just now: then what is around it. */
  const village = useMemo(() => communeAsked(query, Object.keys(COMMUNE_POINTS)), [query]);
  const around = (next: Mode) => {
    if (!village) return;
    const [lat, lng] = COMMUNE_POINTS[village];
    goingHome.current = true;
    homeRef.current = "going";
    // Out of whatever was chosen: a filter left on would answer "0" once more.
    onFilters(DEFAULT_FILTERS);
    setCanton(null);
    setQuery("");
    setPlaceGroup(null);
    chooseMode(next);
    // As far out as it takes to have something on the map, as around home.
    const seen = viewRef.current;
    const reach = seen ? seen.reachKm * 2 ** (seen.zoom - TOWN_ZOOM) : 4;
    mapRef.current?.focus(lat, lng, next === "events" ? homeZoom({ lat, lng }, events ?? [], reach) : PLACES_FROM_ZOOM);
  };

  /** No event answers "piscine": the pools, and those around home first. */
  const toPlaces = (group: string) => {
    const here = coords && nearLuxembourg(coords) ? coords : homeCanton;
    setPlaceGroup(group);
    setCanton(null);
    setQuery("");
    chooseMode("places");
    if (!here) return;
    // Leaving a search would show the country, too far out to draw a place.
    goingHome.current = true;
    homeRef.current = "going";
    mapRef.current?.focus(here.lat, here.lng, PLACES_FROM_ZOOM);
  };

  const onNearMe = useCallback(async () => {
    awaitingHome.current = true;
    wentTo.current = coords;
    if (coords) leaveFor(coords);
    await requestLocation();
    setAnswers((n) => n + 1);
  }, [coords, leaveFor, requestLocation]);

  const onFilters = useCallback((next: Filters) => {
    setFilters(next);
    const any = next.age.length > 0 || next.category.length > 0 || next.date !== DEFAULT_FILTERS.date || next.distance !== DEFAULT_FILTERS.distance;
    // Back to their own corner when the last one goes, not to the whole country.
    const backHome = () => {
      askedAnew.current = false;
      const here = coords && nearLuxembourg(coords) ? coords : homeCanton;
      if (here) goHome(here, CANTON_ZOOM);
      else showCountry();
    };
    if (!any && next !== DEFAULT_FILTERS) {
      if (!narrowed && homeRef.current === "no") backHome();
      return;
    }
    if (next !== DEFAULT_FILTERS) {
      // "Next weekend, anywhere" answered "0", because the map stood on Wiltz.
      // The whole country answers, until somebody moves the map again.
      askedAnew.current = true;
      homeRef.current = "no";
      setView(null);
      return;
    }
    // The number on the filter button counts these two as well, so resetting
    // there has to clear them.
    setCanton(null);
    setGroups([]);
    if (homeRef.current === "no") backHome();
  }, [showCountry, goHome, homeCanton, coords, narrowed]);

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
  // Two concerts at the Philharmonie share an address and need no excuse; the
  // sheet speaks of an area where all of them are guesses. A single guess among
  // real addresses says so in its own row.
  const isGuess = (e: ApiEventSummary) => uncertaintyMetres(e.geocode_precision) > 0;
  const spotIsArea = (atOneSpot ?? []).every(isGuess);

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
    // told — otherwise its buttons stay emerald on an app the reader has
    // turned blue.
    mapRef.current?.setAccent(palette.primary, palette.primarySoft);
  }, [effective, mapReady, palette.primary, palette.primarySoft]);

  // "767 results" stood there for some seconds while the map was on its way to Wiltz.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), 15_000);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => { if (followsView(view)) setWaited(true); }, [view]);
  /** On the way to their canton: the whole country is no answer yet, neither its number nor its rows. */
  const arriving = Boolean(homeCanton) && !narrowed && activeFilterCount === 0 && !followsView(view) && !waited;
  const scrollRef = useRef<ScrollView | null>(null);
  const tooFar = view !== null && view.zoom < PLACES_FROM_ZOOM;
  // The request reaches a little past the edge of the map; the list does not.
  const cantonsChosen = userProfile.preferredCantons;
  const visiblePlaces = useMemo(() => {
    if (!placeRows || !view) return null;
    const rows = placeRows.filter((p) => p.distance_km === undefined || p.distance_km <= view.radiusKm);
    if (mode === "routes") return rows;
    // By the number that stands beside each: 4,9 then 5,3 then 4,9 was the order
    // from the middle of the map, with the distance from home printed on it.
    const from = (p: ApiPlace) => (p.lat === null || p.lng === null ? Infinity
      : coords && nearLuxembourg(coords) ? distanceKm(coords, { lat: p.lat, lng: p.lng })
      : fromHome(p, cantonsChosen, 0)?.km ?? p.distance_km ?? Infinity);
    return rows.map((p) => ({ p, km: from(p) })).sort((a, b) => a.km - b.km).map(({ p }) => p);
  }, [placeRows, view, mode, coords, cantonsChosen]);

  // With the keyboard open the map filled the screen, and the answer to a search
  // without a result stood below it, out of sight. Then it comes first.
  const nothing = mode === "events" && !loadError && events !== null && filtered.length === 0;
  const emptyAnswer = (
    <View style={styles.empty} testID="explore-empty">
      <Ionicons name="leaf-outline" size={40} color={palette.textMuted} />
      <Text style={styles.emptyTxt}>
        {village && activeFilterCount === 0 ? t("nothingIn", lang).replace("{town}", query.trim())
          : t(activeFilterCount > 0 ? "noMatch" : "noResults", lang)}
      </Text>
      {village ? (
        <>
          <TouchableOpacity onPress={() => around("events")} style={styles.emptyBtn} accessibilityRole="button" testID="explore-around">
            <Text style={styles.emptyBtnTxt}>{t("whatsAround", lang)}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => around("places")} style={styles.emptyBtn} accessibilityRole="button" testID="explore-around-places">
            <Text style={styles.emptyBtnTxt}>{t("placesAround", lang)}</Text>
          </TouchableOpacity>
        </>
      ) : isAbroad(query) ? <Text style={styles.emptyTxt} testID="explore-only-lu">{t("onlyLuxembourg", lang)}</Text> : null}
      {placeGroupFor(query) ? (
        <TouchableOpacity
          onPress={() => toPlaces(placeGroupFor(query) as string)}
          style={styles.emptyBtn}
          accessibilityRole="button"
          testID="explore-to-places"
        >
          <Text style={styles.emptyBtnTxt}>{t("places", lang)}{lang === "fr" ? " : " : ": "}{placeGroupLabel(placeGroupFor(query) as string)}</Text>
        </TouchableOpacity>
      ) : null}
      {activeFilterCount > 0 || narrowed ? (
        <TouchableOpacity onPress={resetAll} style={styles.emptyBtn} testID="explore-reset">
          <Text style={styles.emptyBtnTxt}>{t(activeFilterCount > 0 ? "resetFilters" : "clearSearch", lang)}</Text>
        </TouchableOpacity>
      ) : null}
      {!narrowed && followsView(view) ? (
        <TouchableOpacity onPress={showCountry} style={styles.emptyBtn} testID="explore-whole-country">
          <Text style={styles.emptyBtnTxt}>{t("wholeCountry", lang)}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.headerSticky}>
        <Text style={styles.h1}>{t("explore", lang)}</Text>
        <View style={styles.modeRow} accessibilityRole="radiogroup">
          {([
            ["events", t("events", lang)],
            ["places", t("places", lang)],
            ["routes", t("trails", lang)],
          ] as [Mode, string][]).map(([key, label]) => (
            <TouchableOpacity
              key={key}
              onPress={() => {
                chooseMode(key);
                // Seen from half a step too far away for places: take the half
                // step, rather than asking for it.
                if (key !== "events" && view && !view.framed
                  && view.zoom >= FOLLOW_FROM_ZOOM && view.zoom < PLACES_FROM_ZOOM) {
                  mapRef.current?.focus(view.lat, view.lng, PLACES_FROM_ZOOM);
                }
              }}
              style={[styles.modeBtn, mode === key && styles.modeBtnOn]}
              activeOpacity={0.85}
              accessibilityRole="radio"
              accessibilityState={{ checked: mode === key }}
              testID={`explore-mode-${key}`}
            >
              <Text style={[styles.modeTxt, mode === key && styles.modeTxtOn]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {/* The search reads events, and so does everything in the filter
            sheet. Offered beside places, both would find nothing. */}
        {mode === "events" ? <View style={styles.searchRow}>
          <SearchField value={query} onChange={setQuery} placeholder={t("searchEvents", lang)} testID="explore-search-input" inRow />
          <TouchableOpacity
            onPress={() => setOpen(true)}
            style={styles.filterBtn}
            accessibilityRole="button"
            accessibilityLabel={t("filter", lang)}
            testID="explore-filter-btn"
          >
            <Ionicons name="options-outline" size={20} color={palette.textPrimary} />
            {activeFilterCount > 0 ? (
              <View style={styles.filterBadge}>
                <Text style={styles.filterBadgeTxt}>{activeFilterCount}</Text>
              </View>
            ) : null}
          </TouchableOpacity>
        </View> : null}
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
      >
        {mode === "places" ? (
          <View style={styles.cantonRow}>
            <TouchableOpacity
              onPress={() => setKindsOpen(true)}
              style={[styles.cantonBtn, placeGroup !== null && styles.cantonBtnOn]}
              activeOpacity={0.85}
              accessibilityRole="button"
              testID="explore-kind-btn"
            >
              <Text style={styles.cantonBtnTxt} numberOfLines={1}>
                {placeGroup
                  ? `${PLACE_GROUPS.find((g) => g.id === placeGroup)?.sign ?? ""} ${placeGroupLabel(placeGroup)}`
                  : t("allPlaces", lang)}
              </Text>
              <Ionicons name="chevron-down" size={18} color={palette.textMuted} />
            </TouchableOpacity>
          </View>
        ) : null}

        {mode === "routes" ? (
          <View style={styles.trailHelp}>
            <TouchableOpacity onPress={() => router.push({ pathname: "/picks/[list]", params: { list: "sun" } })} style={styles.emptyBtn} accessibilityRole="link" testID="explore-family-trails">
              <Text style={styles.emptyBtnTxt}>{t("familyTrails", lang)}</Text>
            </TouchableOpacity>
            <Text style={styles.trailNote}>{t("trailsSimplified", lang)}</Text>
          </View>
        ) : null}

        {/* Doubles as the legend: colour and dash are the ones on the map. */}
        {mode === "routes" ? (
          <View style={styles.cantonRow}>
            {([
              ["hiking", t("hikingTrails", lang)],
              ["cycling", t("cycleRoutes", lang)],
            ] as ["hiking" | "cycling", string][]).map(([key, label]) => (
              <TouchableOpacity
                key={key}
                onPress={() => toggleTrail(key)}
                style={[styles.cantonBtn, styles.trailBtn, trails[key] && styles.cantonBtnOn]}
                activeOpacity={0.85}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: trails[key] }}
                testID={`explore-trail-${key}`}
              >
                <View style={[styles.trailLine, {
                  borderColor: TRAILS[key].colour, borderStyle: TRAILS[key].dash ? "dashed" : "solid",
                }]} />
                <Text style={[styles.cantonBtnTxt, styles.trailTxt]} numberOfLines={1}>{label}</Text>
                <Ionicons
                  name={trails[key] ? "checkmark-circle" : "ellipse-outline"}
                  size={20}
                  color={trails[key] ? palette.primary : palette.textMuted}
                />
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

        {/* One button instead of a row of twelve: the row ran off the screen
            with nothing to say so, and a mouse could not drag it. */}
        {mode === "events" ? <View style={styles.cantonRow}>
          <TouchableOpacity
            onPress={() => setCantonOpen(true)}
            style={[styles.cantonBtn, canton !== null && styles.cantonBtnOn]}
            activeOpacity={0.85}
            accessibilityRole="button"
            testID="explore-canton-btn"
          >
            <Text style={styles.cantonBtnTxt} numberOfLines={1}>
              {canton ? townIn(lang, canton) : t("cantonKind", lang)}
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
        </View> : null}

        {mode === "events" ? <OfflineNote /> : null}
        {nothing && narrowed ? emptyAnswer : null}
        {mode === "events" ? <PlaceHits query={query} first={nothing} /> : null}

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
        </View>
        {/* Below the map: on it, it lay over the pins of the north-east. */}
        <View style={styles.nearRow}>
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
        {answers > 0 ? <LocationNote /> : null}
        {answers > 0 && !narrowed && coords && !nearLuxembourg(coords) ? (
          <Text style={styles.mapNote} testID="explore-abroad">{t("abroad", lang)}</Text>
        ) : null}

        {mode !== "events" ? (
          <PlaceResults
            rows={visiblePlaces}
            tooFar={tooFar && !(homeCanton && !waited)}
            failed={placesError}
            onRetry={() => (view ? onViewChanged(view) : undefined)}
            cut={placesCut}
            mode={mode}
            kindLabel={kindLabel}
            nameOf={nameOf}
            farOf={farOf}
            openOf={openOf}
            onPick={(id) => {
              mapRef.current?.showPlace(id);
              scrollRef.current?.scrollTo({ y: 0, animated: true });
            }}
            onCloser={() => {
              if (view) mapRef.current?.focus(view.lat, view.lng, PLACES_FROM_ZOOM);
            }}
          />
        ) : null}

        {/* Result list underneath */}
        {mode === "events" ? <>
        {loadError ? <LoadFailed onRetry={load} /> : <Text style={styles.sectionTitle}>
          {loading || arriving
              ? t("loading", lang)
              : `${filtered.length} ${filtered.length === 1 ? t("result", lang) : t("results", lang)}${
                  // A count that drops from 781 to 40 without a word reads as
                  // a failure. Said out loud, it reads as the map working.
                  canton ? ` · ${townIn(lang, canton)}`
                    : !narrowed && followsView(view) ? ` · ${t("inThisView", lang)}` : ""
                }`}
        </Text>}

        {/* A failed question has no answer; the previous one's rows are not it. */}
        {loadError ? null : events === null || arriving ? (
          <View style={styles.empty} testID="explore-loading">
            <ActivityIndicator color={palette.primary} />
          </View>
        ) : filtered.length === 0 ? (
          nothing && narrowed ? null : emptyAnswer
        ) : (
          filtered.slice(0, shown).map((e) => (
            <TouchableOpacity
              key={e.id}
              onPress={() => router.push(eventHref(e.id))}
              style={styles.resultCard}
              activeOpacity={0.9}
              testID={`explore-result-${e.id}`}
            >
              <View style={[styles.resultIconWrap, { backgroundColor: lookOf(e.category, groups).colour }]}>
                <Text style={styles.groupSign}>{lookOf(e.category, groups).sign}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.resultTitle} numberOfLines={2}>
                  {withoutSoldOut(pickLang(e.title, lang) ?? e.title.en)}
                </Text>
                {titleMeans(pickLang(e.title, lang) ?? "", lang) ? <Text style={styles.resultSub}>{titleMeans(pickLang(e.title, lang) ?? "", lang)}</Text> : null}
                <Text style={styles.resultSub} numberOfLines={2}>
                  {[
                    soldOut(e.title) ? t("soldOut", lang) : null, eventWhen(e, lang), whereIn({ ...e, town: e.town || e.canton }, lang), farFrom(e),
                    filters.age.length && !ageKnown(e) ? t("ageNotStated", lang) : null,
                  ].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={palette.textMuted} />
            </TouchableOpacity>
          ))
        )}
        {!loadError && !arriving && filtered.length > shown ? (
          <TouchableOpacity
            onPress={() => setShown((n) => n + PAGE)}
            style={styles.emptyBtn}
            accessibilityRole="button"
            testID="explore-more"
          >
            <Text style={styles.emptyBtnTxt}>{t("showMore", lang)}</Text>
          </TouchableOpacity>
        ) : null}
        </> : null}
      </ScrollView>

      <FilterSheet
        open={open}
        filters={filters}
        onChange={onFilters}
        onClose={() => setOpen(false)}
        count={loading || events === null ? undefined : filtered.length}
        hasLocation={canMeasure}
        measuredFrom={coords ? null : homes.map((h) => townIn(lang, h.canton)).join(" / ")}
        present={present}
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
                <Text style={[styles.spotRowTitle, { flex: 1 }]}>{c ? townIn(lang, c) : t("allCantons", lang)}</Text>
                <Text style={styles.cantonCount}>{count(c ? perCanton.filter((e) => e.canton === c) : perCanton)}</Text>
                <Ionicons
                  name={canton === c ? "checkmark-circle" : "ellipse-outline"}
                  size={20}
                  color={canton === c ? palette.primary : palette.textMuted}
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
                color={groups.length === 0 ? palette.primary : palette.textMuted}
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
                    color={on ? palette.primary : palette.textMuted}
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

      <Modal
        animationType="slide"
        transparent
        visible={kindsOpen}
        onRequestClose={() => setKindsOpen(false)}
        statusBarTranslucent
      >
        <Pressable style={styles.spotBackdrop} onPress={() => setKindsOpen(false)} />
        <View style={styles.spotSheet} testID="kind-sheet">
          <View style={styles.spotHandle} />
          <Text style={styles.spotTitle}>{t("places", lang)}</Text>
          <ScrollView style={styles.spotList} showsVerticalScrollIndicator={false}>
            {[null, ...PLACE_GROUPS].map((g) => {
              const id = g?.id ?? null;
              return (
                <TouchableOpacity
                  key={id ?? "all"}
                  style={styles.spotRow}
                  onPress={() => {
                    setPlaceGroup(id);
                    setKindsOpen(false);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: placeGroup === id }}
                  testID={`explore-kind-${id ?? "all"}`}
                >
                  {g ? (
                    <View style={[styles.groupDot, styles.square, { borderColor: g.colour }]}>
                      <Text style={styles.groupSign}>{g.sign}</Text>
                    </View>
                  ) : null}
                  <Text style={[styles.spotRowTitle, { flex: 1 }]}>
                    {g ? placeGroupLabel(g.id) : t("allPlaces", lang)}
                  </Text>
                  <Ionicons
                    name={placeGroup === id ? "checkmark-circle" : "ellipse-outline"}
                    size={22}
                    color={placeGroup === id ? palette.primary : palette.textMuted}
                  />
                </TouchableOpacity>
              );
            })}
          </ScrollView>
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
            {t(spotIsArea ? "eventsInThisArea" : "eventsAtThisSpot", lang)}
            {atOneSpot ? ` (${atOneSpot.length})` : ""}
          </Text>
          <Text style={styles.spotNote}>{spotIsArea ? t("areaNote", lang) : ""}</Text>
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
                    {[eventWhen(e, lang), whereIn(e, lang)].filter(Boolean).join(" · ")}
                  </Text>
                  {!spotIsArea && isGuess(e) ? (
                    <Text style={styles.spotRowMeta}>{t("approxLocation", lang)}</Text>
                  ) : null}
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

/**
 * The list under the map for places and trails: what the map shows, nearest to
 * its middle first. A row points at the pin rather than leaving the app — we
 * hold a name and a position, not a page.
 */
function PlaceResults({
  rows, tooFar, failed, onRetry, cut, mode, kindLabel, nameOf, farOf, openOf, onPick, onCloser,
}: {
  /** "Open now, until 20:00", or that it is shut for the winter. */
  openOf: (p: ApiPlace) => string;
  /** What tells this "Spillplaz, Wiltz" from the next: how far, or how long. */
  farOf: (p: ApiPlace) => string;
  rows: ApiPlace[] | null;
  tooFar: boolean;
  failed: boolean;
  onRetry: () => Promise<void> | undefined;
  cut: boolean;
  mode: "places" | "routes";
  kindLabel: (kind: string) => string;
  nameOf: (p: ApiPlace) => string;
  onPick: (id: string) => void;
  onCloser: () => void;
}) {
  const [shown, setShown] = useState(PAGE);
  const { lang } = useApp();
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);

  if (tooFar) {
    return (
      <View style={styles.empty} testID="explore-too-far">
        <TouchableOpacity onPress={onCloser} style={styles.emptyBtn} testID="explore-closer">
          <Text style={styles.emptyBtnTxt}>
            {t(mode === "routes" ? "zoomForTrails" : "zoomForPlaces", lang)}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }
  return (
    <>
      {failed ? <LoadFailed onRetry={onRetry} /> : <Text style={styles.sectionTitle}>
        {rows === null
            ? t("loading", lang)
            : `${rows.length} ${rows.length === 1 ? t("result", lang) : t("results", lang)} · ${t("inThisView", lang)}`}
      </Text>}
      {cut && !failed && rows !== null ? (
        <Text style={styles.cutNote} testID="explore-places-cut">
          {t(mode === "routes" ? "nearestTrails" : "nearestPlaces", lang)}
        </Text>
      ) : null}
      {(rows ?? []).slice(0, shown).map((p) => {
        const look = lookOfPlace(p.kind, p.group);
        const kind = kindLabel(p.kind);
        return (
          <TouchableOpacity
            key={p.id}
            onPress={() => onPick(p.id)}
            style={styles.resultCard}
            activeOpacity={0.9}
            accessibilityRole="button"
            testID={`explore-place-${p.id}`}
          >
            <View style={[styles.resultIconWrap, styles.square, { borderColor: look.colour }]}>
              <Text style={styles.groupSign}>{look.sign}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.resultTitle} numberOfLines={1}>{nameOf(p) || kind || t("places", lang)}</Text>
              {[p.name && kind && !nameOf(p).startsWith(kind) ? kind : "", farOf(p)].some(Boolean) ? (
                <Text style={styles.resultSub} numberOfLines={1}>{[p.name && kind && !nameOf(p).startsWith(kind) ? kind : "", farOf(p)].filter(Boolean).join(" · ")}</Text>
              ) : null}
              {openOf(p) ? <Text style={styles.resultSub}>{openOf(p)}</Text> : null}
            </View>
            <Ionicons name="locate-outline" size={18} color={palette.textMuted} />
          </TouchableOpacity>
        );
      })}
      {(rows ?? []).length > shown ? (
        <TouchableOpacity
          onPress={() => setShown((n) => n + PAGE)}
          style={styles.emptyBtn}
          accessibilityRole="button"
          testID="explore-places-more"
        >
          <Text style={styles.emptyBtnTxt}>{t("showMore", lang)}</Text>
        </TouchableOpacity>
      ) : null}
    </>
  );
}

const makeStyles = (palette: Palette, shadow: ReturnType<typeof shadowFor>, mode: "light" | "dark") => StyleSheet.create({
  // Events, places or trails: one of the three, so it looks like one control.
  modeRow: {
    flexDirection: "row", marginTop: 12, padding: 4, gap: 4,
    borderRadius: 999, backgroundColor: palette.surfaceMuted,
  },
  modeBtn: { flex: 1, minHeight: 40, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  modeBtnOn: { backgroundColor: palette.primary },
  modeTxt: { fontSize: 14, fontWeight: "600", color: palette.textSecondary },
  modeTxtOn: { color: onAccent(mode), fontWeight: "700" },
  trailBtn: { paddingHorizontal: 10 },
  trailTxt: { fontSize: 13 },
  trailLine: { width: 16, height: 0, borderTopWidth: 4 },
  // As on the map: a white tile in a coloured frame.
  square: { borderRadius: 9, borderWidth: 3, backgroundColor: "#FFFFFF" },
  cutNote: { marginHorizontal: 20, marginBottom: 10, fontSize: 13, color: palette.textSecondary },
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
  trailHelp: { paddingHorizontal: 20, paddingBottom: 10, gap: 8, alignItems: "flex-start" },
  trailNote: { fontSize: 13, lineHeight: 18, color: palette.textSecondary },
  nearRow: { flexDirection: "row", paddingHorizontal: 20, paddingTop: 10 },
  nearMe: {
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
    gap: 12,
  },
  emptyTxt: { marginTop: 10, color: palette.textMuted, fontSize: 13 },
});
