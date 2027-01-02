import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import type { Lang } from "@/src/data/places";
import { townIn } from "@/src/data/lbTowns";
import { whereIn } from "@/src/i18n/where";
import { writtenFor } from "@/src/utils/textLang";
import { languageLine } from "@/src/i18n/languageLine";
import { priceOnCard } from "@/src/i18n/priceText";
import { cardPrice } from "@/src/utils/eventFacts";
import { titleMeans } from "@/src/i18n/glossary";
import { ageLabel } from "@/src/utils/toPlace";
import { asked, foldSeries, found, soldOut, withoutSoldOut } from "@/src/utils/eventLists";
import { timeText } from "@/src/utils/eventWhen";
import { useAgainWhenBack } from "@/src/utils/offline";
import { OfflineNote } from "@/src/components/OfflineNote";
import { SearchField } from "@/src/components/SearchField";
import { isAbroad, otherNames } from "@/src/data/townNames";
import { kmFromTown } from "@/src/i18n/fromTown";
import { LoadFailed } from "@/src/components/LoadFailed";
import { useApp } from "@/src/contexts/AppContext";
import { agesInWords, ageYears } from "@/src/i18n/childAge";
import { monthAbbr, MONTHS } from "@/src/i18n/dates";
import { t } from "@/src/i18n/strings";
import { DISTANCE_OPTIONS } from "@/src/data/places";
import { nextWeekendSpan, tomorrowSpan, weekendSpan } from "@/src/utils/agenda";
import { fromHome, homeCantons } from "@/src/utils/cantons";
import { asPickable, forReader, isForKids, kidsAges, notFor, onlyFor } from "@/src/utils/homePicks";
import { distanceKm } from "@/src/utils/viewport";
import { boxDate, byWhen, dateNote, isGone, isWithin, relevantFrom, todayIso } from "@/src/utils/eventDates";
import { optionLabel, WEEKDAYS } from "@/src/i18n/optionLabels";
import { pickLang } from "@/src/i18n/pickLang";
import { activeFill, radii, type Palette, shadowFor } from "@/src/theme";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { useNow } from "@/src/hooks/useNow";
import { useUserLocation } from "@/src/hooks/useUserLocation";
import { api, ApiEventSummary } from "@/src/utils/api";
import { rankForProfile } from "@/src/utils/personalization";

type EventGroup = { label: string; items: ApiEventSummary[]; kind?: "venue" | "dated" };

/**
 * True when this DB record is a curated always-open venue rather than a
 * time-bound event. Venues are seeded with `source_name = "Curated — …"`.
 * They should not be sorted chronologically — instead we put them in their
 * own "Always open" group.
 */
const WHENS = ["Anytime", "Today", "Tomorrow", "This weekend", "Next weekend"] as const;
type When = (typeof WHENS)[number];

/** The days a chip stands for; null is any time. */
function spanOf(when: When, today: string): { from: string; to: string } | null {
  return when === "Today" ? { from: today, to: today } : when === "Tomorrow" ? tomorrowSpan(today)
      : when === "This weekend" ? weekendSpan(today) : when === "Next weekend" ? nextWeekendSpan(today) : null;
}

function isVenue(event: ApiEventSummary): boolean {
  return (event.source_name ?? "").startsWith("Curated");
}


function monthLabel(d: Date, lang: Lang): string {
  const names = MONTHS[lang];
  return `${names[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * Groups dated events by month (chronologically) and puts always-open
 * curated venues into a single "Always open" bucket at the end.
 */
/** "30. Okt" — the month names the app already carries, shortened. */
function shortDate(iso: string, lang: Lang): string {
  const d = new Date(iso);
  const month = MONTHS[lang][d.getMonth()];
  return lang === "fr" ? `${d.getDate()} ${month.toLowerCase()}` : lang === "en" || lang === "pt" ? `${d.getDate()} ${month}` : `${d.getDate()}. ${month}`;
}

function groupEvents(
  events: ApiEventSummary[],
  lang: Lang,
  alwaysOpenLabel: string,
): EventGroup[] {
  const venues: ApiEventSummary[] = [];
  const dated: ApiEventSummary[]  = [];
  for (const e of events) (isVenue(e) ? venues : dated).push(e);

  // Ordered and grouped by when an entry is relevant, not by when it began.
  //
  // Sorting on start_date was right while the list held only future events.
  // Once running ones were let in, "Rollblitzverleih" — on since 31 August —
  // led the list and opened an "August" heading inside a list of what is still
  // to come. relevantFrom collapses that to today; see src/utils/eventDates.ts.
  //
  // Inside a day it goes by the clock, and what has been running for weeks
  // comes after what begins that day; see byWhen.
  const today = todayIso();
  dated.sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    // What is full comes after what can still be booked, on the same day.
    const day = (e: ApiEventSummary) => relevantFrom(e.start_date, today);
    if (day(a) === day(b) && soldOut(a.title) !== soldOut(b.title)) return soldOut(a.title) ? 1 : -1;
    return byWhen(a, b, today);
  });

  // Group dated events by month, preserving insertion order (already sorted).
  const monthMap = new Map<string, ApiEventSummary[]>();
  for (const e of dated) {
    const d   = new Date(relevantFrom(e.start_date, today));
    const key = monthLabel(d, lang);
    const arr = monthMap.get(key) ?? [];
    arr.push(e);
    monthMap.set(key, arr);
  }

  const groups: EventGroup[] = Array.from(monthMap.entries()).map(
    ([label, items]) => ({ label, items, kind: "dated" as const }),
  );

  // Sort venues alphabetically for stable UX (title matters more than date
  // since they're all always-open).
  venues.sort((a, b) => {
    const ta = (pickLang(a.title, lang) ?? a.title.en ?? "").toLowerCase();
    const tb = (pickLang(b.title, lang) ?? b.title.en ?? "").toLowerCase();
    return ta.localeCompare(tb);
  });

  if (venues.length > 0) {
    groups.push({ label: alwaysOpenLabel, items: venues, kind: "venue" });
  }
  return groups;
}

export default function EventsTab() {
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  const router = useRouter();
  const { lang, userProfile } = useApp();
  const [events, setEvents] = useState<ApiEventSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // How far the list may reach. "Anywhere" by default: an agenda that silently
  // hides everything outside a radius nobody chose is worse than a long one.
  const [distance, setDistance] = useState<string>("Anywhere");
  // When, for whom, for how much. The list was 768 rows with a radius and nothing else.
  const [when, setWhen] = useState<When>("Anytime");
  const [kids, setKids] = useState(false);
  const [free, setFree] = useState(false);
  const [query, setQuery] = useState("");
  // Never prompts on mount; the prompt only follows a press on a radius chip, and
  // only where no canton is known to measure from.
  const { coords, request: requestLocation } = useUserLocation();
  const cantons = userProfile.preferredCantons;
  const homes = useMemo(() => homeCantons(cantons), [cantons]);

  // Personalization on/off — starts ON if the user has a profile, but the
  // user can flip it off with the "Show all" toggle at the top.
  const [personalizationOn, setPersonalizationOn] = useState(true);

  // No wheelchair, sensory or parking switch: not one event carries that
  // information, so each of them emptied the list. Worse, they were switched
  // on by what a reader had said during onboarding — a family that ticked
  // "wheelchair" there opened this tab on nothing, without touching a filter.
  const load = useCallback(async () => {
    try {
      setEvents(await api.publicEvents({}));
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load events");
      // What was loaded stays; without a connection it is still the best there is.
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useAgainWhenBack(() => void load());

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  // Wrapped, because `events ?? []` is a new array on every render while
  // events is null, and the useMemo below lists it as a dependency — so the
  // ranking ran again on every render of a screen that had nothing to rank.
  const now = useNow();
  const km = Number(/^\d+/.exec(distance)?.[0] ?? 0);
  // A radius is counted only when it is actually in effect: without a place to
  // measure from it narrows nothing, and a badge would be claiming otherwise.
  const radiusApplies = km > 0 && (coords !== null || homes.length > 0);
  const filtered = useMemo(() => {
    const today = todayIso(now);
    const span = spanOf(when, today);
    const ages = kidsAges(userProfile.persona, userProfile.childAgeGroups);
    return (events ?? []).filter((e) => !isGone(e, now)
      && found(e, query, [e.village ?? "", townIn("lb", e.village ?? ""), ...asked(otherNames(e.town), query)])
      && (!span || isWithin(e, span.from, span.to))
      && (!free || e.price_free)
      && (!kids || (ages?.length ? forReader(asPickable(e), ages) : isForKids(asPickable(e))))
      && (!radiusApplies || (coords ? distanceKm(coords, e) : fromHome(e, cantons, 0)?.km ?? Infinity) <= km));
  }, [events, now, when, kids, free, query, userProfile.persona, userProfile.childAgeGroups, radiusApplies, coords, cantons, km]);

  const { forYou, others, isPersonalized } = useMemo(() => {
    if (!personalizationOn) {
      return { forYou: [], others: filtered, isPersonalized: false };
    }
    return rankForProfile(filtered, userProfile, todayIso(now));
  }, [filtered, userProfile, personalizationOn, now]);

  const series = useMemo(() => foldSeries(others), [others]);
  const laterOf = useMemo(() => new Map(series.map((s) => [s.event.id, s.later])), [series]);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const groups = useMemo(
    () => groupEvents(series.map((s) => s.event), lang, t("alwaysOpen", lang)),
    [series, lang],
  );
  const radiusIdle = km > 0 && !radiusApplies;
  const activeFilterCount = [radiusApplies, when !== "Anytime", kids, free, query.trim()].filter(Boolean).length;
  const onlySearch = Boolean(query.trim()) && activeFilterCount === 1;
  const clear = () => { setDistance("Anywhere"); setWhen("Anytime"); setKids(false); setFree(false); setQuery(""); };
  const hasProfile = !!userProfile.persona && userProfile.persona !== "skipped";

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.h1}>{t("events", lang)}</Text>
          <Text style={styles.sub}>
            {error ? (events ? t("loadFailed", lang) : "") : events
              ? activeFilterCount > 0
                ? `${filtered.length} (${t("filtered", lang)})`
                : `${filtered.length} ${filtered.length === 1 ? t("activity", lang) : t("activities", lang)}`
              : t("loading", lang)}
          </Text>
        </View>
      </View>

      {/* Shown whenever the list has loaded, not only when it has rows. A
          radius can empty the list, and hiding the chips at that moment would
          leave no way to widen it again. */}
      <OfflineNote />
      {events !== null && !error ? (
        <View>
        <View style={styles.searchRow}><SearchField value={query} onChange={setQuery} placeholder={t("searchEvents", lang)} testID="events-search" inRow /></View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow} style={styles.chipsOuter}>
          {WHENS.map((w) => (
            <FilterChip key={w} label={w === "Anytime" ? t("all", lang) : optionLabel(w, lang)} icon="calendar-outline" active={when === w} onPress={() => setWhen(w)} testID={`events-when-${w}`} />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow} style={styles.chipsOuter}>
          <FilterChip label={optionLabel("Kids", lang)} icon="happy-outline" active={kids} onPress={() => setKids((on) => !on)} testID="events-kids" />
          <FilterChip label={t("freeOnly", lang)} icon="pricetag-outline" active={free} onPress={() => setFree((on) => !on)} testID="events-free" />
          {DISTANCE_OPTIONS.map((d) => (
            <FilterChip
              key={d}
              label={d === "Anywhere" ? t("anywhere", lang) : d}
              icon={d === "Anywhere" ? "globe-outline" : "navigate-outline"}
              active={distance === d}
              onPress={() => {
                setDistance(d);
                // The one moment where a location prompt is plainly the
                // user's own doing.
                if (d !== "Anywhere" && !coords && !homes.length) void requestLocation();
              }}
            />
          ))}
          {activeFilterCount > 0 && (
            <TouchableOpacity
              style={styles.clearChip}
              onPress={clear}
              testID="events-clear-filters"
            >
              <Ionicons name="close-circle" size={14} color={palette.textSecondary} />
              <Text style={styles.clearChipTxt}>{t("clear", lang)}</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
        {radiusApplies ? (
          <Text style={styles.radiusNote} testID="events-radius-from">
            {coords ? t("asCrowFlies", lang) : t("withinOf", lang).replace("{town}", homes.map((h) => townIn(lang, h.canton)).join(" / "))}
          </Text>
        ) : null}
        </View>
      ) : null}

      {/* A radius that is lit but cannot be applied says so. The date chip
          spent months drawn, counted and connected to nothing; a distance chip
          without a position is the same bug wearing a different label. */}
      {radiusIdle ? (
        <TouchableOpacity
          style={styles.locationNotice}
          onPress={() => void requestLocation()}
          testID="events-distance-notice"
        >
          <Ionicons name="location-outline" size={14} color={palette.textSecondary} />
          <Text style={styles.locationNoticeTxt}>
            {t("distanceNoLocation", lang)}{" "}
            <Text style={styles.locationNoticeAction}>{t("shareLocation", lang)}</Text>
          </Text>
        </TouchableOpacity>
      ) : null}

      {events === null && !error ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={palette.primary} />
        </View>
      ) : events === null ? (
        <LoadFailed onRetry={load} />
      ) : !events || events.length === 0 ? (
        <ScrollView
          contentContainerStyle={styles.emptyWrap}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          <Ionicons name="leaf-outline" size={44} color={palette.textMuted} />
          <Text style={styles.emptyTitle}>{t("noEventsYet", lang)}</Text>
          <Text style={styles.emptyTxt}>
            {t("noEventsYetSub", lang)}
          </Text>
        </ScrollView>
      ) : filtered.length === 0 ? (
        <View style={styles.emptyWrap}>
          <Ionicons name={onlySearch ? "search-outline" : "filter-outline"} size={40} color={palette.textMuted} />
          <Text style={styles.emptyTitle}>{t("noMatches", lang)}</Text>
          <Text style={styles.emptyTxt}>{t(onlySearch ? isAbroad(query) ? "onlyLuxembourg" : "tryOtherWord" : "tryRemovingFilter", lang)}</Text>
          <TouchableOpacity onPress={clear} style={styles.clearChip} accessibilityRole="button" testID="events-empty-clear">
            <Text style={styles.forYouLink}>{t("showEverything", lang)}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          {isPersonalized && forYou.length > 0 ? (
            <View style={styles.forYouWrap}>
              <View style={styles.forYouHeader}>
                <View style={styles.forYouBadge}>
                  <Ionicons name="sparkles" size={12} color={palette.primaryDark} />
                  <Text style={styles.forYouBadgeTxt}>{t("forYou", lang)}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => setPersonalizationOn(false)}
                  hitSlop={8}
                  testID="events-show-all"
                >
                  <Text style={styles.forYouLink}>{t("hideSuggestions", lang)}</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.forYouSub}>
                {t("matchedToInterests", lang)}
              </Text>
              <View style={styles.groupItems}>
                {forYou.map((ev) => (
                  <EventRow
                    key={`fy-${ev.id}`}
                    event={ev}
                    lang={lang}
                    from={spanOf(when, todayIso(now))?.from}
                    onPress={() => router.push(`/event/${ev.id}`)}
                  />
                ))}
              </View>
            </View>
          ) : hasProfile && !personalizationOn ? (
            <TouchableOpacity
              style={styles.enableBanner}
              onPress={() => setPersonalizationOn(true)}
              testID="events-enable-personalization"
            >
              <Ionicons name="sparkles-outline" size={14} color={palette.primaryDark} />
              <Text style={styles.enableBannerTxt}>{t("turnPersonalizationBackOn", lang)}</Text>
            </TouchableOpacity>
          ) : null}
          {groups.map((g) => (
            <View key={g.label} style={styles.group}>
              <Text style={styles.groupLabel}>{g.label.toUpperCase()}</Text>
              <View style={styles.groupItems}>
                {g.items.flatMap((ev) => [ev, ...(opened.has(ev.id) ? laterOf.get(ev.id) ?? [] : [])]).map((ev) => (
                  <EventRow
                    key={ev.id}
                    later={opened.has(ev.id) ? 0 : laterOf.get(ev.id)?.length ?? 0}
                    onLater={() => setOpened((now) => new Set(now).add(ev.id))}
                    event={ev}
                    lang={lang}
                    from={spanOf(when, todayIso(now))?.from}
                    onPress={() => router.push(`/event/${ev.id}`)}
                  />
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function EventRow({
  event,
  lang,
  onPress,
  later = 0,
  from,
  onLater,
}: {
  event: ApiEventSummary;
  lang: Lang;
  onPress: () => void;
  /** How many more days the same thing is on. */
  later?: number;
  /** The first day of the chosen time: an exhibition seen "tomorrow" is not on today. */
  from?: string;
  onLater?: () => void;
}) {
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  const venue = isVenue(event);
  const price = priceOnCard(cardPrice(event.price_free, event.price_adult, event.price_child, event.price_source), lang);
  const languages = languageLine({ text: writtenFor(event, lang), texts: event.text_langs, spoken: event.spoken }, lang);
  const { width } = useWindowDimensions();
  const { userProfile } = useApp();
  const children = userProfile.persona === "family" ? userProfile.childAgeGroups : [];
  const said = { ageStated: event.age_source === "event", ageMin: event.age_min, ageMax: event.age_max };
  const one = onlyFor(said, children);
  const far = event.geocode_precision === "canton" ? null : fromHome(event, userProfile.preferredCantons);
  const ageStated = ageYears(ageLabel(event.age_min, event.age_max, event.age_source === "event"), lang);
  const title = withoutSoldOut(pickLang(event.title, lang) ?? event.title.en);
  const means = titleMeans(title, lang);
  const today = todayIso();
  // The box answers "when can I go", so a running event shows today rather
  // than the day it began — "31 AUG" on something open this afternoon reads
  // as a bug. The note under the title carries the real span.
  const date = new Date(boxDate(event, from && from > today ? from : today));
  const note = dateNote(event, today);
  const day = date.getDate();
  const monthShort = monthAbbr(date.getMonth(), lang);

  // The button beside the row, not in it: a screen reader takes a row as one thing.
  return (
    <View>
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={onPress}
        style={styles.row}
        testID={`event-row-${event.id}`}
      >
        {venue ? (
          <View style={[styles.dateBox, styles.venueBox]}>
            <Ionicons name="location" size={22} color={palette.primaryDark} />
          </View>
        ) : (
          <View style={styles.dateBox}>
            <Text style={styles.dateWeekday}>{WEEKDAYS[lang][date.getDay()]}</Text>
            <Text style={styles.dateDay}>{day}</Text>
            <Text style={styles.dateMonth}>{monthShort}</Text>
          </View>
        )}
        {event.image && width >= 360 ? (
          <Image source={{ uri: event.image }} style={styles.thumb} contentFit="cover" />
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={3}>
            {title}
          </Text>
          {means ? <Text style={styles.metaTxt}>{means}</Text> : null}
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
            {soldOut(event.title) ? (
              <View style={[featuredStyles.badge, featuredStyles.calledOff]} testID={`event-soldout-${event.id}`}>
                <Text style={[featuredStyles.txt, { color: "#fff" }]}>{t("soldOut", lang)}</Text>
              </View>
            ) : null}
            {event.status ? (
              <View style={[featuredStyles.badge, featuredStyles.calledOff]} testID={`event-status-${event.id}`}>
                <Text style={[featuredStyles.txt, { color: "#fff" }]}>{optionLabel(event.status, lang)}</Text>
              </View>
            ) : null}
            {event.featured ? (
              <View style={featuredStyles.badge}>
                <Ionicons name="star" size={9} color="#92400E" />
                <Text style={featuredStyles.txt}>{t("sponsored", lang)}</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.metaRow}>
            <Ionicons name="location-outline" size={11} color={palette.textSecondary} />
            <Text style={styles.metaTxt} numberOfLines={2}>
              {[whereIn(event, lang), far ? kmFromTown(far, lang) : ""].filter(Boolean).join(" · ")}
            </Text>
          </View>
          <View style={styles.metaRow}>
            <Ionicons name="time-outline" size={11} color={palette.textSecondary} />
            <Text style={styles.metaTxt} numberOfLines={1}>
              {venue ? t("alwaysOpen", lang) : timeText(event, lang)}
            </Text>
          </View>
          {languages ? (
            <View style={styles.metaRow} testID={`event-language-${event.id}`}>
              <Ionicons name="chatbubble-outline" size={11} color={languages.welcome ? palette.primaryDark : palette.textSecondary} />
              <Text style={[styles.metaTxt, languages.welcome && { color: palette.primaryDark, fontWeight: "700" }]}>{languages.line}</Text>
            </View>
          ) : null}
          {!venue ? (
            <View style={styles.metaRow} testID={`event-facts-${event.id}`}>
              <Ionicons name="people-outline" size={11} color={palette.textSecondary} />
              <Text style={styles.metaTxt} numberOfLines={2}>{[ageStated || t("ageNotStated", lang), price || t("priceNotStated", lang)].join(" · ")}</Text>
            </View>
          ) : null}
          {one.length ? <Text style={[styles.metaTxt, { fontWeight: "700", color: palette.textPrimary, marginTop: 2 }]}>{t("fitsOnly", lang).replace("{ages}", agesInWords(one, lang)).replace("{others}", agesInWords(notFor(said, children), lang))}</Text> : null}
          {event.must_sign_up || event.sign_up_url ? (
            <View style={styles.metaRow}>
              <Ionicons name="create-outline" size={11} color={palette.textSecondary} />
              <Text style={styles.metaTxt}>{t(event.must_sign_up ? "mustSignUp" : "signUpOnline", lang)}</Text>
            </View>
          ) : null}
          {/* Only for an entry that began before today — see dateNote.
              "Runs until" is in the accent because it is good news and we know
              it: the entry states an end and it has not passed. "Started" stays
              muted, because all we know is when it began. */}
          {note.kind !== "none" ? (
            <View style={styles.metaRow}>
              <Ionicons
                name={note.kind === "runsUntil" ? "hourglass-outline" : "play-outline"}
                size={11}
                color={note.kind === "runsUntil" ? palette.primaryDark : palette.textSecondary}
              />
              <Text
                style={[
                  styles.metaTxt,
                  note.kind === "runsUntil" && { color: palette.primaryDark, fontWeight: "700" },
                ]}
                numberOfLines={1}
              >
                {t(note.kind === "runsUntil" ? "runsUntil" : "startedOn", lang)}{" "}
                {shortDate(note.date, lang)}
              </Text>
            </View>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={18} color={palette.textMuted} />
      </TouchableOpacity>
      {later > 0 ? (
        <TouchableOpacity
          onPress={onLater}
          hitSlop={8}
          style={styles.laterBtn}
          accessibilityRole="button"
          testID={`event-later-${event.id}`}
        >
          <Text style={styles.laterTxt}>{t(later === 1 ? "oneMoreDate" : "moreDates", lang).replace("{n}", String(later))}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const featuredStyles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: "#FEF3C7",
  },
  calledOff: { backgroundColor: "#B91C1C" },
  txt: { fontSize: 11, fontWeight: "800", color: "#92400E", letterSpacing: 0.4 },
});

function FilterChip({
  label,
  icon,
  active,
  onPress,
  testID,
}: {
  testID?: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  active: boolean;
  onPress: () => void;
}) {
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={[styles.chip, active && styles.chipActive]}
      accessibilityRole="button"
      aria-pressed={active}
      testID={testID ?? `events-filter-${label.toLowerCase().replace(/\s+/g, "-")}`}
    >
      <Ionicons
        name={icon}
        size={14}
        color={active ? activeFill(palette, effective).color : palette.textSecondary}
      />
      <Text style={[styles.chipTxt, active && styles.chipTxtActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

const makeStyles = (palette: Palette, shadow: ReturnType<typeof shadowFor>, mode: "light" | "dark") => StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.background },
  header: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  h1: { fontSize: 30, fontWeight: "800", color: palette.textPrimary, letterSpacing: -0.5 },
  sub: { color: palette.textSecondary, marginTop: 2, fontSize: 13 },
  loadingWrap: { flex: 1, justifyContent: "center", alignItems: "center" },
  emptyWrap: { padding: 40, alignItems: "center", gap: 10, flexGrow: 1, justifyContent: "center" },
  emptyTitle: { fontSize: 16, fontWeight: "700", color: palette.textPrimary, marginTop: 6 },
  emptyTxt: { color: palette.textSecondary, textAlign: "center", maxWidth: 280, lineHeight: 20 },
  scroll: { padding: 20, paddingBottom: 32 },
  group: { marginBottom: 26 },
  groupLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.5,
    color: palette.textMuted,
    marginBottom: 10,
  },
  groupItems: { gap: 10 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: palette.surface,
    borderRadius: radii.lg,
    padding: 12,
    ...shadow.soft,
  },
  dateBox: {
    width: 50,
    height: 56,
    borderRadius: 12,
    backgroundColor: palette.primaryLight,
    justifyContent: "center",
    alignItems: "center",
  },
  venueBox: {
    backgroundColor: palette.primarySoft,
  },
  dateDay: { fontSize: 18, fontWeight: "800", color: palette.primaryDark },
  dateMonth: {
    fontSize: 10,
    fontWeight: "700",
    color: palette.primaryDark,
    textTransform: "uppercase",
  },
  thumb: { width: 56, height: 56, borderRadius: 12 },
  title: { fontSize: 14, fontWeight: "700", color: palette.textPrimary },
  laterBtn: { alignSelf: "flex-start", minHeight: 40, justifyContent: "center", paddingHorizontal: 16 },
  laterTxt: { fontSize: 13, fontWeight: "700", color: palette.primaryDark },
  metaRow: { flexDirection: "row", gap: 4, alignItems: "center", marginTop: 2 },
  metaTxt: { fontSize: 12, color: palette.textSecondary },
  searchRow: { flexDirection: "row", paddingHorizontal: 20, paddingBottom: 10 },
  // flexShrink: 0 because a flex child may be squeezed below its height on the web.
  chipsOuter: { flexGrow: 0, flexShrink: 0 },
  radiusNote: { paddingHorizontal: 20, paddingBottom: 10, fontSize: 12, color: palette.textSecondary },
  dateWeekday: { fontSize: 11, fontWeight: "600", color: palette.primaryDark },
  chipsRow: {
    paddingHorizontal: 20,
    paddingBottom: 10,
    gap: 8,
    flexDirection: "row",
    alignItems: "center",
  },
  locationNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginHorizontal: 20,
    marginBottom: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radii.md,
    backgroundColor: palette.surfaceMuted,
  },
  locationNoticeTxt: { flex: 1, fontSize: 12, color: palette.textSecondary, lineHeight: 17 },
  locationNoticeAction: { fontWeight: "700", color: palette.primary },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    minHeight: 44,
    borderRadius: 999,
    backgroundColor: palette.surfaceMuted,
    borderWidth: 1,
    borderColor: palette.border,
  },
  // See activeFill in theme.ts. Filled with the bright dark-mode accent this
  // was a glowing pill on a quiet screen, and its label was white at 1.9 : 1.
  chipActive: {
    backgroundColor: activeFill(palette, mode).backgroundColor,
    borderColor: activeFill(palette, mode).borderColor,
  },
  chipTxt: {
    fontSize: 12,
    fontWeight: "600",
    color: palette.textSecondary,
  },
  chipTxtActive: { color: activeFill(palette, mode).color },
  clearChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginLeft: 4,
  },
  clearChipTxt: {
    fontSize: 12,
    fontWeight: "600",
    color: palette.textSecondary,
  },
  forYouWrap: {
    // The list around it has its margin already.
    marginHorizontal: 0,
    marginTop: 4,
    marginBottom: 12,
    padding: 10,
    borderRadius: 20,
    backgroundColor: palette.primarySoft,
    borderWidth: 1,
    borderColor: palette.primaryBorder,
  },
  forYouHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  forYouBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: palette.primaryLight,
  },
  forYouBadgeTxt: {
    fontSize: 10,
    fontWeight: "800",
    color: palette.primaryDark,
    letterSpacing: 0.5,
  },
  forYouLink: {
    fontSize: 12,
    fontWeight: "600",
    color: palette.primaryDark,
  },
  forYouSub: {
    fontSize: 12,
    color: palette.textSecondary,
    marginBottom: 10,
  },
  enableBanner: {
    marginHorizontal: 20,
    marginTop: 4,
    marginBottom: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: palette.primarySoft,
    borderWidth: 1,
    borderColor: palette.primaryBorder,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  enableBannerTxt: {
    fontSize: 12,
    fontWeight: "600",
    color: palette.primaryDark,
  },
});
