import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState, useMemo, useRef } from "react";
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MapPreview } from "@/src/components/MapPreview";
import { EssentialsCard } from "@/src/components/EssentialsCard";
import { ReportCard } from "@/src/components/ReportCard";
import { townIn } from "@/src/data/lbTowns";
import { whereIn } from "@/src/i18n/where";
import { announcedByLine, kmFromTown } from "@/src/i18n/fromTown";
import { fromHome } from "@/src/utils/cantons";
import { writtenFor } from "@/src/utils/textLang";
import { eventWhen, timeText } from "@/src/utils/eventWhen";
import { capital } from "@/src/i18n/languageLine";
import { languageName } from "@/src/i18n/languageNames";
import { soldOut, withoutSoldOut } from "@/src/utils/eventLists";
import { paragraphs } from "@/src/utils/paragraphs";
import { shareText } from "@/src/utils/shareEvent";
import { LoadFailed } from "@/src/components/LoadFailed";
import { useApp } from "@/src/contexts/AppContext";
import { optionLabel } from "@/src/i18n/optionLabels";
import { euro } from "@/src/i18n/priceText";
import { t } from "@/src/i18n/strings";
import { pickLang } from "@/src/i18n/pickLang";
import { addressForMaps, announcedBy, dateRange, originalPage, priceNote } from "@/src/utils/eventFacts";
import { agesInWords, ageYears } from "@/src/i18n/childAge";
import { notFor, onlyFor } from "@/src/utils/homePicks";
import { begunAt, isOver, todayIso } from "@/src/utils/eventDates";
import { titleMeans } from "@/src/i18n/glossary";
import { daysInWords } from "@/src/i18n/dates";
import { ageLabel } from "@/src/utils/toPlace";
import { openMaps } from "@/src/utils/openMaps";
import { isPrecise } from "@/src/utils/placePrecision";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { onAccent, type Palette, radii, shadowFor } from "@/src/theme";
import { api, ApiError, type ApiEvent } from "@/src/utils/api";

// Off until Stripe is set up. Every family saw a "Sponsor" button on every
// event, and tapping through to pay ended in an error.
const SPONSORING_OPEN: boolean = false;

// The round buttons are white in both modes; they lie on a photograph.
const ON_WHITE = "#111827";
const HEART = "#DC2626";

export default function EventDetail() {
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { lang, saved, toggleSave, userProfile } = useApp();
  const [ev, setEv] = useState<ApiEvent | null>(null);
  // "gone" is an answer; "offline" is none, and can be asked again.
  const [err, setErr] = useState<"gone" | "offline" | null>(null);
  const [poster, setPoster] = useState(false);
  const pageRef = useRef<ScrollView>(null);
  const [attempt, setAttempt] = useState(0);
  const [shared, setShared] = useState<"shared" | "copied" | "failed" | null>(null);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    // api.event and api.pingView already existed; this screen had written out
    // both by hand, including its own reading of an error body.
    api.event(id)
      .then((data) => { if (alive) setEv(data); })
      .catch((e) => alive && setErr(e instanceof ApiError && e.status === 404 ? "gone" : "offline"));
    // Fire-and-forget view ping; backend rate-limits per IP per minute.
    api.pingView(id).catch(() => {});
    return () => {
      alive = false;
    };
  }, [id, attempt]);

  // Opened from a link there is nothing to go back to.
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)/events"));

  if (err) {
    return (
      <View style={styles.center}>
        {err === "gone" ? <Text style={styles.errTxt}>{t("eventNotFound", lang)}</Text>
          : <LoadFailed onRetry={() => { setErr(null); setAttempt((n) => n + 1); }} />}
        <TouchableOpacity onPress={goBack} style={styles.backBtnSimple}>
          <Text style={styles.backBtnSimpleTxt}>{t("back", lang)}</Text>
        </TouchableOpacity>
      </View>
    );
  }
  if (!ev) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={palette.primary} />
      </View>
    );
  }

  // The event's own id. This used to squeeze the uuid into a number via
  // parseInt(id.slice(0, 8), 16) % 1000, which collides constantly: 279 events
  // across 1000 buckets produces around 39 colliding pairs, so saving one event
  // marked others as saved too.
  const isSaved = saved.includes(ev.id);
  const exact = isPrecise(ev.geocode_precision);
  const openMapsHere = () =>
    openMaps(ev.lat, ev.lng, pickLang(ev.title, lang) ?? ev.title.en, addressForMaps(ev, exact));

  const weather = pickLang(ev.weather_fit, lang);
  // "Great for today" is about today, not about a concert in March.
  const now = new Date();
  const today = todayIso(now);
  const over = isOver(ev, now);
  const onToday = !over && ev.start_date <= today && (ev.end_date || ev.start_date) >= today;
  const begun = begunAt(ev, now);
  const family = userProfile.persona === "family" ? userProfile.childAgeGroups : [];
  const said = { ageStated: ev.age_source === "event", ageMin: ev.age_min, ageMax: ev.age_max };
  const one = onlyFor(said, family);
  const age = ageLabel(ev.age_min, ev.age_max, ev.age_source === "event");
  const access = pickLang(ev.accessibility, lang);
  const tips = pickLang(ev.preparation_tips, lang);
  const page = originalPage(ev);

  const text = pickLang(ev.description, lang) ?? "";
  // Families who came from elsewhere asked themselves whether they were meant.
  const written = writtenFor(ev, lang);
  const foreign = written && written !== lang ? written : null;
  const title = withoutSoldOut(pickLang(ev.title, lang) || ev.title.en);
  const share = async () => {
    const lines = [
      [ev.status ? `${optionLabel(ev.status, lang)}: ` : soldOut(ev.title) ? `${t("soldOut", lang)}: ` : "",
        pickLang(ev.title, lang) || ev.title.en].join(""),
      [dateRange(ev.start_date, ev.end_date), ev.time].filter(Boolean).join(" · "),
      [ev.venue, whereIn(ev, lang)].filter(Boolean).join(", "), price.kind === "unknown" ? "" : priceText ?? "", page, `— ${t("appTitle", lang)}`,
    ];
    setShared(await shareText(lines.filter(Boolean).join("\n")));
  };

  const far = ev.geocode_precision === "canton" ? null : fromHome(ev, userProfile.preferredCantons);
  const price = priceNote(ev);
  const priceText =
    price.kind === "free" ? t("freeEntry", lang)
    : price.kind === "amount" ? euro(price.amount, lang)
    : price.kind === "course" ? `${euro(price.amount, lang)} ${t("coursePrice", lang)}`
    : price.kind === "label" ? pickLang(price.label, lang)
    : t("priceNotStated", lang);

  // A row without a value is dropped. null means nobody said, which is not the
  // same as "no" — only a stated false may print "not allowed".
  const stated = (value: boolean | null, yes: string, no: string) =>
    typeof value === "boolean" ? t(value ? yes : no, lang) : null;
  const facts = [
    { icon: "accessibility-outline", label: t("wheelchair", lang), val: ev.accessibility_wheelchair ? t("accessible", lang) : null },
    { icon: "happy-outline", label: t("sensoryFriendly", lang), val: ev.sensory_friendly ? (pickLang(ev.sensory_notes, lang) || t("yes", lang)) : null },
    { icon: "car-outline", label: t("parkingLabel", lang), val: pickLang(ev.parking, lang) },
    { icon: "restaurant-outline", label: t("foodOnsite", lang), val: pickLang(ev.food_onsite, lang) },
    { icon: "fast-food-outline", label: t("ownFood", lang), val: stated(ev.food_allowed, "allowed", "notAllowed") },
    { icon: "card-outline", label: t("paymentLabel", lang), val: ev.payment_methods?.length ? ev.payment_methods.join(" · ") : null },
    { icon: "time-outline", label: t("hoursLabel", lang), val: pickLang(ev.opening_hours, lang) },
    { icon: "people-outline", label: t("peakHours", lang), val: pickLang(ev.peak_hours, lang) },
    { icon: "water-outline", label: t("changingFacilities", lang), val: ev.changing_facilities ? t("available", lang) : null },
    { icon: "body-outline", label: t("restrooms", lang), val: stated(ev.restrooms, "available", "notAvailable") },
  ].filter((r) => r.val);

  return (
    <View style={styles.wrap}>
      <ScrollView ref={pageRef} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}>
        <View style={[styles.hero, ev.image ? null : { height: insets.top + 74 }]}>
          {ev.image ? (
            // A poster is cut off here; a tap shows all of it.
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setPoster(true)} accessibilityRole="imagebutton" accessibilityLabel={t("wholePicture", lang)} testID="event-poster">
              <Image source={{ uri: ev.image }} style={StyleSheet.absoluteFillObject} />
            </Pressable>
          ) : (
            <View style={[StyleSheet.absoluteFillObject, { backgroundColor: palette.primaryLight }]} />
          )}
          <View style={[styles.heroTop, { paddingTop: insets.top + 8 }]}>
            <TouchableOpacity
              onPress={goBack}
              style={styles.roundBtn}
              accessibilityRole="button"
              accessibilityLabel={t("back", lang)}
              testID="event-back"
            >
              <Ionicons name="chevron-back" size={20} color={ON_WHITE} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => toggleSave(ev.id)}
              style={styles.roundBtn}
              accessibilityRole="button"
              accessibilityLabel={t(isSaved ? "unsave" : "save", lang)}
              testID="event-save"
            >
              <Ionicons
                name={isSaved ? "heart" : "heart-outline"}
                size={20}
                color={isSaved ? HEART : ON_WHITE}
              />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.body}>
          {/* Below the picture, as on the cards: most pictures are posters, and
              a title printed over a poster can read neither. */}
          <Text style={styles.title} accessibilityRole="header">{title}</Text>
          {titleMeans(title, lang) ? <Text style={styles.means} testID="event-means">{titleMeans(title, lang)}</Text> : null}
          {/* When and where first. It came after the sharing and the essentials. */}
          <Text style={styles.whenWhere} testID="event-when">{[eventWhen(ev, lang), whereIn(ev, lang)].filter(Boolean).join(" · ")}</Text>
          {ev.status ? (
            <View style={styles.calledOff} testID="event-status">
              <Ionicons name="alert-circle" size={20} color="#fff" />
              <Text style={styles.calledOffTxt}>{optionLabel(ev.status, lang)}</Text>
            </View>
          ) : null}
          {over ? (
            <View style={styles.calledOff} testID="event-over">
              <Ionicons name="time-outline" size={20} color="#fff" />
              <Text style={styles.calledOffTxt}>{t("eventOver", lang)}</Text>
            </View>
          ) : null}
          {begun ? (
            <Text style={styles.begun} testID="event-begun">{t("startedAt", lang).replace("{time}", begun)}</Text>
          ) : null}
          {one.length ? (
            <Text style={styles.begun} testID="event-only">{t("fitsOnly", lang).replace("{ages}", agesInWords(one, lang)).replace("{others}", agesInWords(notFor(said, family), lang))}</Text>
          ) : null}
          {weather && onToday ? (
            <View style={styles.weatherPill}>
              <Ionicons name="partly-sunny-outline" size={14} color={effective === "dark" ? "#FDE68A" : "#92400E"} />
              <Text style={styles.weatherTxt}>
                {t("greatForToday", lang)}: {weather}
              </Text>
            </View>
          ) : null}

          {soldOut(ev.title) ? (
            <View style={styles.calledOff} testID="event-soldout">
              <Ionicons name="alert-circle" size={20} color="#fff" />
              <Text style={styles.calledOffTxt}>{t("soldOut", lang)}</Text>
            </View>
          ) : null}
          <View style={styles.actions}>
            <TouchableOpacity onPress={() => void share()} style={styles.action} accessibilityRole="button" testID="event-share">
              <Ionicons name="share-outline" size={18} color={palette.primaryDark} />
              <Text style={styles.actionTxt}>{t("share", lang)}</Text>
            </TouchableOpacity>
            {/* Nothing to put in a calendar when it is called off, or the day is no longer right. */}
            {ev.status ? null : (
            <TouchableOpacity
              onPress={() => void Linking.openURL(api.calendarUrl(ev.id, lang))}
              style={styles.action}
              accessibilityRole="button"
              testID="event-calendar"
            >
              <Ionicons name="calendar-outline" size={18} color={palette.primaryDark} />
              <Text style={styles.actionTxt}>{t("toCalendar", lang)}</Text>
            </TouchableOpacity>
            )}
          </View>
          {shared === "copied" || shared === "failed" ? (
            <Text style={styles.locTxt} testID="event-shared">{t(shared === "copied" ? "copied" : "shareFailed", lang)}</Text>
          ) : null}

          {over ? null : <EssentialsCard title={ev.title.de || ev.title.en} text={text} lang={lang} signUpUrl={ev.sign_up_url} />}

          <View style={styles.statsGrid}>
            <Stat
              icon="calendar-outline"
              label={t("date", lang)}
              value={daysInWords(ev.start_date, ev.end_date, lang)}
            />
            <Stat
              icon="time-outline"
              label={t("timeOfDay", lang)}
              value={timeText(ev, lang)}
            />
            <Stat icon="pricetag-outline" label={t("price", lang)} value={priceText} />
            <Stat icon="people-outline" label={t("age", lang)} value={ageYears(age, lang) || t("ageNotStated", lang)} />
            {access ? (
              <Stat icon="accessibility-outline" label={t("accessibilityLabel", lang)} value={access} />
            ) : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t("location", lang)}</Text>
            {ev.venue ? <Text style={styles.venueTxt} testID="event-venue">{ev.venue}</Text> : null}
            {announcedBy(ev) ? (
              <Text style={styles.addressTxt} testID="event-source">{announcedByLine(announcedBy(ev) ?? "", lang)}</Text>
            ) : null}
            {ev.venue_address ? (
              <Text style={styles.addressTxt} testID="event-address">{ev.venue_address}</Text>
            ) : null}
            <Text style={styles.locTxt}>
              {[...new Set([whereIn(ev, lang), townIn(lang, ev.canton), t("countryName", lang)])].join(", ")}
            </Text>
            {far ? <Text style={styles.locTxt} testID="event-far">{kmFromTown(far, lang, "fromCanton")}</Text> : null}
            <View style={{ marginTop: 14, borderRadius: 18, overflow: "hidden" }}>
              <MapPreview lat={ev.lat} lng={ev.lng} height={170} approximate={!exact} />
            </View>
            {exact ? null : (
              <Text style={styles.locTxt} testID="event-map-approx">{t("approxLocation", lang)}</Text>
            )}
          </View>

          {page || facts.length > 0 || tips ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t("goodToKnow", lang)}</Text>
            {page ? (
              <TouchableOpacity
                onPress={() => Linking.openURL(page)}
                style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 }}
                testID="event-website"
              >
                <Ionicons name="globe-outline" size={16} color={palette.primary} />
                <Text style={{ color: palette.primary, fontWeight: "700", fontSize: 13, flex: 1 }} numberOfLines={1}>
                  {t("originalPage", lang)} · {page.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]}
                </Text>
                <Ionicons name="open-outline" size={14} color={palette.textMuted} />
              </TouchableOpacity>
            ) : null}
            {facts.map((r) => (
                <View key={r.label} style={{ flexDirection: "row", gap: 10, marginTop: 10, alignItems: "flex-start" }}>
                  <Ionicons name={r.icon as never} size={16} color={palette.primary} style={{ marginTop: 2 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 11, color: palette.textMuted, fontWeight: "700", letterSpacing: 0.3 }}>
                      {r.label.toUpperCase()}
                    </Text>
                    <Text style={{ fontSize: 13, color: palette.textPrimary, marginTop: 1 }}>{r.val}</Text>
                  </View>
                </View>
              ))}
            {tips ? (
              <View style={{ marginTop: 14, padding: 12, backgroundColor: "#FEF3C7", borderRadius: 12, flexDirection: "row", gap: 8 }}>
                <Ionicons name="bulb-outline" size={16} color="#92400E" style={{ marginTop: 2 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 11, fontWeight: "800", color: "#92400E", letterSpacing: 0.3 }}>{t("howToPrepare", lang).toUpperCase()}</Text>
                  <Text style={{ fontSize: 13, color: "#78350F", marginTop: 4, lineHeight: 19 }}>{tips}</Text>
                </View>
              </View>
            ) : null}
          </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t(text ? "about" : "category", lang)}</Text>
            {!foreign && lang !== "pt" && ev.text_langs?.includes(lang) && ev.text_langs[0] !== lang ? (
              <Text style={styles.locTxt} testID="event-also-in">{capital(t("textAlsoIn", lang))}</Text>
            ) : null}
            {foreign ? (
              <Text style={styles.locTxt} testID="event-language">
                {[t("textIn", lang).replace("{language}", languageName(foreign, lang)), ev.spoken?.length ? "" : t("spokenUnknown", lang)].filter(Boolean).join(" · ")}
              </Text>
            ) : null}
            {paragraphs(text).map((part, index) => <Text key={index} style={styles.about}>{part}</Text>)}
            <View style={styles.tagRow}>
              {ev.category.map((tag) => (
                <View key={tag} style={styles.tag}>
                  <Text style={styles.tagTxt}>{optionLabel(tag, lang)}</Text>
                </View>
              ))}
            </View>
          </View>
          <ReportCard key={ev.id} eventId={ev.id} lang={lang} onOpen={() => setTimeout(() => pageRef.current?.scrollToEnd({ animated: true }), 80)} />
        </View>
      </ScrollView>

      <Modal visible={poster} transparent animationType="fade" onRequestClose={() => setPoster(false)}>
        <Pressable style={styles.posterBack} onPress={() => setPoster(false)} accessibilityRole="button" accessibilityLabel={t("back", lang)} testID="event-poster-close">
          <Image source={{ uri: ev.image }} style={styles.poster} contentFit="contain" />
          <View style={[styles.posterX, { top: insets.top + 12 }]}><Ionicons name="close" size={24} color={ON_WHITE} /></View>
        </Pressable>
      </Modal>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <TouchableOpacity onPress={openMapsHere} style={styles.footerSecondary} accessibilityRole="link">
          <Text style={styles.footerSecondaryTxt}>{t("openInMaps", lang)}</Text>
        </TouchableOpacity>
        {SPONSORING_OPEN ? (
          <TouchableOpacity
            onPress={() => router.push(`/sponsor/${ev.id}`)}
            style={[styles.footerPrimary, { backgroundColor: "#F59E0B" }]}
            testID="event-sponsor-btn"
          >
            <Ionicons name="star" size={14} color="#fff" />
            <Text style={styles.footerPrimaryTxt}>{t("sponsorShort", lang)}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity onPress={() => toggleSave(ev.id)} style={styles.footerPrimary} accessibilityRole="button" aria-pressed={isSaved}>
          <Text style={styles.footerPrimaryTxt}>{isSaved ? t("unsave", lang) : t("save", lang)}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function Stat({
  icon,
  label,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}) {
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  return (
    <View style={styles.statCard}>
      <Ionicons name={icon} size={16} color={palette.primary} />
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

const makeStyles = (palette: Palette, shadow: ReturnType<typeof shadowFor>, mode: "light" | "dark") =>
  StyleSheet.create({
  wrap: { flex: 1, backgroundColor: palette.background },
  center: { flex: 1, backgroundColor: palette.background, justifyContent: "center", alignItems: "center", padding: 24 },
  begun: { marginTop: 8, fontSize: 15, fontWeight: "700", color: palette.textPrimary },
  posterX: { position: "absolute", right: 16, width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" },
  posterBack: { flex: 1, backgroundColor: "rgba(0,0,0,0.92)", padding: 12 },
  poster: { flex: 1, width: "100%" },
  errTxt: { color: palette.textSecondary, marginBottom: 12 },
  backBtnSimple: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: palette.primary,
  },
  backBtnSimpleTxt: { color: onAccent(mode), fontWeight: "700" },
  hero: { height: 300, overflow: "hidden", borderBottomLeftRadius: 32, borderBottomRightRadius: 32 },
  whenWhere: { marginTop: 6, fontSize: 16, fontWeight: "700", color: palette.primaryDark },
  heroTop: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 18 },
  roundBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(255,255,255,0.94)",
    justifyContent: "center",
    alignItems: "center",
  },
  means: { marginTop: -10, fontSize: 15, color: palette.textSecondary },
  title: { color: palette.textPrimary, fontSize: 24, fontWeight: "800", letterSpacing: -0.5, lineHeight: 30 },
  body: { padding: 20, gap: 16 },
  calledOff: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    backgroundColor: "#B91C1C",
    padding: 14,
    borderRadius: radii.md,
  },
  calledOffTxt: { flex: 1, color: "#fff", fontSize: 16, fontWeight: "800" },
  weatherPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    backgroundColor: palette.amberSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  weatherTxt: { color: mode === "dark" ? "#FDE68A" : "#92400E", fontSize: 12, fontWeight: "600" },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  statCard: {
    width: "47.5%",
    backgroundColor: palette.surface,
    borderRadius: radii.lg,
    padding: 14,
    gap: 6,
    ...shadow.soft,
  },
  statLabel: { fontSize: 12, color: palette.textSecondary, fontWeight: "600" },
  statValue: { fontSize: 13, fontWeight: "700", color: palette.textPrimary, lineHeight: 18 },
  card: { backgroundColor: palette.surface, borderRadius: radii.xl, padding: 18, ...shadow.soft },
  cardTitle: { fontSize: 14, fontWeight: "700", color: palette.textPrimary },
  venueTxt: { marginTop: 10, fontSize: 15, fontWeight: "600", color: palette.textPrimary },
  addressTxt: { marginTop: 4, fontSize: 14, color: palette.textPrimary },
  locTxt: { marginTop: 10, fontSize: 14, color: palette.textSecondary },
  about: { color: palette.textSecondary, marginTop: 10, fontSize: 14, lineHeight: 22 },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  tag: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: palette.surfaceMuted },
  tagTxt: { fontSize: 11, fontWeight: "600", color: palette.textSecondary },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 14 },
  action: {
    flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 16,
    borderRadius: 999, backgroundColor: palette.primaryLight,
  },
  actionTxt: { fontSize: 14, fontWeight: "700", color: palette.primaryDark },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 14,
    backgroundColor: palette.surface,
    borderTopWidth: 1,
    borderTopColor: palette.borderSoft,
  },
  footerSecondary: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: palette.border,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.surface,
  },
  footerSecondaryTxt: { fontWeight: "700", color: palette.textPrimary, fontSize: 14, textAlign: "center" },
  footerPrimary: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 16,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    gap: 4,
    backgroundColor: palette.primary,
    ...shadow.emerald,
  },
  footerPrimaryTxt: { color: onAccent(mode), fontWeight: "700", fontSize: 14 },
});
