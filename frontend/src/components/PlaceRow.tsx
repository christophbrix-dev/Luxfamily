/** One place from OpenStreetMap. A tap opens it where it stands: hours in full, where it is, and what one can do with it. */
import { Ionicons } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import { Linking, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { PlaceActions } from "@/src/components/PlaceActions";
import { useApp } from "@/src/contexts/AppContext";
import { townIn } from "@/src/data/lbTowns";
import type { Lang } from "@/src/data/places";
import { shutForSeason } from "@/src/data/seasons";
import { PICKS } from "@/src/data/picks";
import { SAME_PLACE } from "@/src/data/samePlaces";
import { useNow } from "@/src/hooks/useNow";
import { usePickHours } from "@/src/hooks/usePickHours";
import { stateInWords } from "@/src/i18n/today";
import { dayState } from "@/src/utils/dayHours";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { shortDay } from "@/src/i18n/dates";
import { colon } from "@/src/i18n/colon";
import { t } from "@/src/i18n/strings";
import { type Palette, radii, shadowFor } from "@/src/theme";
import type { ApiPlace, PlaceLabels, PlacesMeta } from "@/src/utils/api";
import { todayIso } from "@/src/utils/eventDates";
import { openLabel, openState } from "@/src/utils/openingHours";
import { outdoorPoolInWinter } from "@/src/utils/placeLists";
import { openMaps } from "@/src/utils/openMaps";
import { placeTitle, readableHours } from "@/src/utils/placeWords";

/** The taxonomy ships every label; pick the user's, falling back like elsewhere. */
export function label(entry: PlaceLabels, lang: Lang): string {
  if (lang === "lb") return entry.label_lb || entry.label_de;
  if (lang === "de") return entry.label_de;
  if (lang === "fr") return entry.label_fr;
  if (lang === "pt") return entry.label_pt || entry.label_fr;
  return entry.label_en;
}

const GROUP_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  play: "happy-outline",
  nature: "leaf-outline",
  picnic: "restaurant-outline",
  hike: "trail-sign-outline",
  animals: "paw-outline",
  culture: "school-outline",
  sport: "basketball-outline",
};

/** "Closed. Opens again on 16.1.2027", or that nobody has said when. */
function seasonText(id: string, lang: Lang): string {
  const shut = shutForSeason(id, todayIso());
  if (!shut) return "";
  return shut.kind === "ended" ? t(shut.silent ? "seasonUnknown" : "seasonEnded", lang) : `${t("reopens", lang)} ${shortDay(shut.on)}`;
}

export function PlaceRow({ place: p, meta, far }: { place: ApiPlace; meta: PlacesMeta | null; far?: string | null }) {
  const { palette, shadow } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow), [palette, shadow]);
  const { lang } = useApp();
  const [open, setOpen] = useState(false);

  const kind = meta?.categories[p.kind];
  const name = placeTitle(p, kind?.label_de, kind && label(kind, lang), (town) => townIn(lang, town));
  /** Not twice: "Spillplaz, Winseler" says what it is. */
  const own = kind ? label(kind, lang) : "";
  // The same house on our own lists: what is said there counts here as well.
  const pick = PICKS.find((one) => one.id === SAME_PLACE[p.id]);
  const byDay = usePickHours();
  const now = useNow();
  const day = pick ? dayState(byDay?.[pick.id]?.days, todayIso(now), now) : null;
  const season = seasonText(p.id, lang) || (!p.opening_hours && outdoorPoolInWinter(p, todayIso()) ? t("outdoorWinter", lang) : "");
  const state = season || day ? null : openLabel(p.kind, p.opening_hours, lang);
  const commune = p.commune ? townIn(lang, p.commune) : "";
  const village = p.village && p.village !== p.commune ? `${townIn(lang, p.village)}${commune ? ` (${commune})` : ""}` : commune;
  const address = [p.near_street, village].filter(Boolean).join(", ");
  const website = /^https?:\/\//.test(p.website_url) ? p.website_url : "";
  const phone = p.phone.replace(/[^\d+]/g, "");

  return (
    <View style={styles.card} testID={`place-${p.id}`}>
      <TouchableOpacity
        style={styles.row}
        onPress={() => setOpen((on) => !on)}
        activeOpacity={0.85}
        accessibilityRole="button"
        aria-expanded={open}
        testID={`place-open-${p.id}`}
      >
        <View style={[styles.iconWrap, { backgroundColor: meta?.groups[p.group]?.color ?? palette.primaryLight }]}>
          <Ionicons name={(p.kind === "swimming" ? "water-outline" : GROUP_ICONS[p.group]) ?? "location-outline"} size={18} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={open ? undefined : 2}>{name}</Text>
          <Text style={styles.meta}>{[name.startsWith(own) ? null : own, far, p.named === false || (village && far?.endsWith(village)) ? null : village].filter(Boolean).join(" · ")}</Text>
          <View style={styles.badges}>
            {/* Only when we are sure. Where hours are stored but do not settle it — a
                season, a holiday, "by appointment" — the row says to check. */}
            {season ? <Text style={styles.season} testID={`place-season-${p.id}`}>{season}</Text>
              : day ? <Text style={[styles.openState, day.kind === "open" && !day.soon ? styles.openNow : styles.closedNow]}>{stateInWords(day, lang)}</Text>
              : pick?.bookAhead ? <Text style={styles.season}>{t("bookAhead", lang)}</Text>
              : state ? <Text style={[styles.openState, openState(p.kind, p.opening_hours) === "open" ? styles.openNow : styles.closedNow]}>{state}</Text>
              : p.opening_hours ? <Text style={styles.check}>{t("checkOpen", lang)}</Text> : null}
            {p.wheelchair ? <Ionicons name="accessibility-outline" size={14} color={palette.textSecondary} accessibilityLabel={t("wheelchair", lang)} /> : null}
          </View>
        </View>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={palette.textSecondary} />
      </TouchableOpacity>

      {open ? (
        <View style={styles.more} testID={`place-more-${p.id}`}>
          {address ? <Text style={styles.line}>📍 {address}</Text> : null}
          {season ? null : (
            <Text style={styles.line}>🕒 {p.opening_hours ? `${readableHours(p.opening_hours, lang)}\n${t("hoursFromOsm", lang)}` : t("noHoursHere", lang)}</Text>
          )}
          <View style={styles.actions}>
            {p.lat && p.lng ? (
              <TouchableOpacity
                onPress={() => openMaps(p.lat as number, p.lng as number, name)}
                style={styles.btn}
                accessibilityRole="link"
                accessibilityLabel={`${t("openInMaps", lang)}${colon(lang)}${name}`}
                testID={`place-map-${p.id}`}
              >
                <Ionicons name="map-outline" size={18} color={palette.primaryDark} />
                <Text style={styles.btnTxt}>{t("openInMaps", lang)}</Text>
              </TouchableOpacity>
            ) : p.source_ref ? (
              // A trail has no point to send a maps app to, but a page that draws it.
              <TouchableOpacity
                onPress={() => void Linking.openURL(p.source_ref).catch(() => {})}
                style={styles.btn}
                accessibilityRole="link"
                accessibilityLabel={`${t("onOsm", lang)}${colon(lang)}${name}`}
                testID={`place-osm-${p.id}`}
              >
                <Ionicons name="open-outline" size={18} color={palette.primaryDark} />
                <Text style={styles.btnTxt}>{t("onOsm", lang)}</Text>
              </TouchableOpacity>
            ) : null}
            {website ? (
              <TouchableOpacity onPress={() => void Linking.openURL(website).catch(() => {})} style={styles.btn} accessibilityRole="link" testID={`place-web-${p.id}`}>
                <Ionicons name="globe-outline" size={18} color={palette.primaryDark} />
                <Text style={styles.btnTxt}>{t("website", lang)}</Text>
              </TouchableOpacity>
            ) : null}
            {phone.length >= 6 ? (
              <TouchableOpacity onPress={() => void Linking.openURL(`tel:${phone}`).catch(() => {})} style={styles.btn} accessibilityRole="link" accessibilityLabel={`${t("phoneNumber", lang)}${colon(lang)}${p.phone}`} testID={`place-tel-${p.id}`}>
                <Ionicons name="call-outline" size={18} color={palette.primaryDark} />
                <Text style={styles.btnTxt}>{p.phone}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          <PlaceActions id={p.id} name={name} where={address} url={website || undefined} />
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (palette: Palette, shadow: ReturnType<typeof shadowFor>) => StyleSheet.create({
  card: { borderRadius: radii.md, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.borderSoft, ...shadow.soft },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, minHeight: 60 },
  iconWrap: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 15, fontWeight: "700", color: palette.textPrimary },
  meta: { fontSize: 13, color: palette.textSecondary, marginTop: 2 },
  badges: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 3 },
  season: { flexShrink: 1, fontSize: 13, lineHeight: 18, fontWeight: "700", color: palette.textPrimary },
  check: { fontSize: 13, color: palette.textSecondary },
  openState: { fontSize: 13, fontWeight: "700" },
  openNow: { color: palette.primaryDark },
  closedNow: { color: palette.textSecondary },
  more: { paddingHorizontal: 12, paddingBottom: 12, gap: 10 },
  line: { fontSize: 14, lineHeight: 20, color: palette.textPrimary },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  btn: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 14, borderRadius: 999, backgroundColor: palette.primaryLight },
  btnTxt: { fontSize: 14, fontWeight: "700", color: palette.primaryDark },
});
