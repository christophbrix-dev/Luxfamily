import { Ionicons } from "@expo/vector-icons";
import React, { useMemo } from "react";
import { Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { useApp } from "@/src/contexts/AppContext";
import { pickLang } from "@/src/i18n/pickLang";
import { optionLabel } from "@/src/i18n/optionLabels";
import { priceOnCard } from "@/src/i18n/priceText";
import { cardPrice } from "@/src/utils/eventFacts";
import { soldOut, withoutSoldOut } from "@/src/utils/eventLists";
import { whereIn } from "@/src/i18n/where";
import { titleMeans } from "@/src/i18n/glossary";
import { agesInWords, ageYears } from "@/src/i18n/childAge";
import { ageSpan, notFor, onlyFor } from "@/src/utils/homePicks";
import { duringSchool } from "@/src/utils/schoolDays";
import { writtenFor } from "@/src/utils/textLang";
import { kmFromTown } from "@/src/i18n/fromTown";
import { fromHome } from "@/src/utils/cantons";
import { languageLine } from "@/src/i18n/languageLine";
import { colon } from "@/src/i18n/colon";
import { t } from "@/src/i18n/strings";
import type { Place } from "@/src/data/places";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { type Palette, radii, shadowFor } from "@/src/theme";
import { eventWhen } from "@/src/utils/eventWhen";
import { categoryIcon, hasOwnPhoto } from "@/src/utils/photo";

type Props = {
  item: Place;
  large?: boolean;
  onPress: () => void;
  testID?: string;
};

export function AppCard({ item, large = false, onPress, testID }: Props) {
  const { palette, shadow } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow), [palette, shadow]);
  const { lang, saved, toggleSave, userProfile } = useApp();
  // A point that is only the middle of a canton says nothing about how far.
  const far = item.precision === "canton" ? null : fromHome(item, userProfile.preferredCantons);
  // A live record is addressed by its real id; the demo entries only have
  // their numeric one.
  const savedId = item.sourceId ?? String(item.id);
  const isSaved = saved.includes(savedId);
  const photo = hasOwnPhoto(item.image);
  const short = pickLang(item.short, lang);
  const title = withoutSoldOut(pickLang(item.title, lang) ?? "");
  const means = titleMeans(title, lang);
  // On the card already: whoever reads no German should not have to open it to
  // find out. Where the text does not let us tell, nothing is said.
  const languages = languageLine({ text: writtenFor({ text_lang: item.textLang, field_langs: item.fieldLangs }, lang), texts: item.textLangs, spoken: item.spoken }, lang);
  const price = priceOnCard(cardPrice(item.priceFree, item.priceAdult, item.priceChild, item.priceSource), lang)
    || (item.startDate && !item.priceAdult ? t("priceNotStated", lang) : "");
  // Two children, and it is for one of them: that has to be on the card.
  const family = userProfile.persona === "family" ? userProfile.childAgeGroups : [];
  const one = onlyFor(item, family);
  // Every live card said "Event", which is what all of them are. When it is on
  // is what a parent looks for first.
  const badge = item.startDate
    ? eventWhen({ start_date: item.startDate, end_date: item.endDate, time: item.time, status: item.status }, lang)
    : optionLabel(item.type, lang);

  // The heart lies beside the card and not in it: a screen reader takes what is
  // inside a button as part of it, and the heart could not be reached.
  return (
    <View>
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={onPress}
      style={[styles.card, large ? styles.cardLarge : styles.cardSmall]}
      accessibilityRole="link"
      testID={testID ?? `place-card-${item.id}`}
    >
      <View style={[styles.imageWrap, !photo ? styles.imageNone : large ? styles.imageLarge : styles.imageSmall]}>
        {/* A photo is a claim. Where the record has none of its own — the
            backend fills those with a category-generic stock image, and the
            one for Culture is the Taj Mahal — draw a plain panel instead of
            asserting something untrue about the place. */}
        {photo ? (
          <Image source={{ uri: item.image }} style={styles.image} />
        ) : (
          <View style={[styles.image, styles.noPhoto]}>
            <Ionicons
              name={categoryIcon(item.type) as keyof typeof Ionicons.glyphMap}
              size={30}
              color={palette.primaryDark}
            />
          </View>
        )}
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
        {item.status || soldOut(item.title) ? (
          <View style={styles.statusBadge} testID={`card-status-${item.id}`}>
            <Text style={styles.statusText}>{item.status ? optionLabel(item.status, lang) : t("soldOut", lang)}</Text>
          </View>
        ) : null}
      </View>

      {/* Below the picture, never on it: most pictures here are posters, and a
          title printed over a poster can read neither. */}
      <View style={styles.cardBody}>
        <Text style={[styles.title, large && styles.titleLarge]} numberOfLines={3}>
          {title}
        </Text>
        {means ? <Text style={styles.short}>{means}</Text> : null}
        {short ? <Text style={styles.short} numberOfLines={2}>{short}</Text> : null}
        {languages ? (
          <Text style={[styles.languages, languages.welcome && styles.welcome]} testID={`card-language-${item.id}`}>{languages.line}</Text>
        ) : null}
        {one.length ? <Text style={styles.onlyFor} testID={`card-only-${item.id}`}>{t("fitsOnly", lang).replace("{ages}", agesInWords(one, lang)).replace("{others}", agesInWords(notFor(item, family), lang))}</Text> : null}
        {duringSchool(item, family.map(ageSpan)) ? <Text style={styles.onlyFor} testID={`card-school-${item.id}`}>{t("schoolTime", lang)}</Text> : null}
        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <Ionicons name="location-outline" size={12} color={palette.textSecondary} />
            <Text style={styles.metaText}>
              {item.distanceKm !== undefined
                ? `${item.distanceKm.toFixed(1)} km · ${whereIn(item, lang)}`
                : [whereIn(item, lang), far ? kmFromTown(far, lang) : ""].filter(Boolean).join(" · ")}
            </Text>
          </View>
          {/* Without a word here an ice bath stood under "for children 0-3"
              and looked as if somebody had checked. */}
          {item.ageStated !== false && !item.age ? null : (
            <View style={styles.metaItem}>
              <Ionicons name="people-outline" size={12} color={palette.textSecondary} />
              <Text style={styles.metaText}>{item.ageStated === false ? t("ageNotStated", lang) : ageYears(item.age, lang)}</Text>
            </View>
          )}
          {price ? (
            <View style={styles.metaItem} testID={`card-price-${item.id}`}>
              <Ionicons name="pricetag-outline" size={12} color={palette.textSecondary} />
              <Text style={styles.metaText}>{price}</Text>
            </View>
          ) : null}
          {item.mustSignUp || item.signUpUrl ? (
            <View style={styles.metaItem} testID={`card-signup-${item.id}`}>
              <Ionicons name="create-outline" size={12} color={palette.textSecondary} />
              <Text style={styles.metaText}>{t(item.mustSignUp ? "mustSignUp" : "signUpOnline", lang)}</Text>
            </View>
          ) : null}
          {item.rating != null ? (
            <View style={styles.metaItem}>
              <Ionicons name="star" size={12} color={palette.amber} />
              <Text style={styles.metaText}>{item.rating.toFixed(1)}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </TouchableOpacity>
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`${t(isSaved ? "unsave" : "save", lang)}${colon(lang)}${title}`}
      onPress={() => toggleSave(savedId)}
      style={styles.saveBtn}
      hitSlop={8}
      testID={`save-btn-${item.id}`}
    >
      <Ionicons
        name={isSaved ? "heart" : "heart-outline"}
        size={18}
        color={isSaved ? HEART : ON_WHITE}
      />
    </TouchableOpacity>
    </View>
  );
}

// The badge and the heart sit on white in both modes, because what lies under
// them is a photograph. The palette's text colour is nearly white in dark mode.
const ON_WHITE = "#111827";
const HEART = "#DC2626";

const makeStyles = (palette: Palette, shadow: ReturnType<typeof shadowFor>) =>
  StyleSheet.create({
  card: {
    backgroundColor: palette.surface,
    borderRadius: radii.xl,
    overflow: "hidden",
    ...shadow.card,
  },
  cardLarge: {},
  cardSmall: { borderWidth: 1, borderColor: palette.borderSoft },
  imageWrap: { position: "relative" },
  imageLarge: { height: 190 },
  // Without a picture there is nothing to give the room to.
  imageNone: { height: 60 },
  imageSmall: { height: 140 },
  image: { width: "100%", height: "100%" },
  noPhoto: {
    backgroundColor: palette.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: 14,
    left: 14,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.92)",
  },
  badgeText: { fontSize: 12, fontWeight: "700", color: ON_WHITE },
  // White on this red is 6.5 : 1. The theme's red is for icons and is too light.
  statusBadge: {
    position: "absolute",
    bottom: 12,
    left: 14,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "#B91C1C",
  },
  statusText: { fontSize: 12, fontWeight: "800", color: "#fff" },
  saveBtn: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.92)",
    justifyContent: "center",
    alignItems: "center",
  },
  cardBody: { padding: 16 },
  title: { fontSize: 16, fontWeight: "700", color: palette.textPrimary },
  titleLarge: { fontSize: 19, letterSpacing: -0.2 },
  short: { marginTop: 4, fontSize: 13, color: palette.textSecondary },
  languages: { marginTop: 4, fontSize: 12, color: palette.textSecondary },
  welcome: { color: palette.primaryDark, fontWeight: "700" },
  onlyFor: { fontSize: 13, fontWeight: "700", color: palette.textPrimary, marginTop: 4 },
  metaRow: {
    marginTop: 12,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: 14,
    rowGap: 4,
  },
  metaItem: { flexDirection: "row", gap: 4, alignItems: "center", flexShrink: 1 },
  metaText: { flexShrink: 1, fontSize: 13, color: palette.textSecondary, fontWeight: "500" },
});
