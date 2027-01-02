/** Sign up? Whom to call? What do the children pay? In the reader's language. */
import { Ionicons } from "@expo/vector-icons";
import React, { useMemo } from "react";
import { Linking, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import type { Lang } from "@/src/data/places";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { languageName } from "@/src/i18n/languageNames";
import { euro } from "@/src/i18n/priceText";
import { colon } from "@/src/i18n/colon";
import { t } from "@/src/i18n/strings";
import { type Palette, radii } from "@/src/theme";
import { type Essentials, essentials, type YoungPrice } from "@/src/utils/essentials";

const SIGN_UP = { required: "signUpRequired", offered: "signUpOffered", none: "signUpNone" } as const;

function youngLine(p: YoungPrice, lang: Lang): string {
  const price = p.price ? euro(p.price, lang) : t("freeOfCharge", lang);
  const line = p.who === "under" ? t("youngUnder", lang).replace("{age}", String(p.age))
    : p.who === "upTo" ? t("youngUpTo", lang).replace("{age}", String(p.age))
    : p.who === "range" ? t("youngRange", lang).replace("{from}", String(p.from)).replace("{to}", String(p.to))
    : t("youngChildren", lang);
  return line.replace("{price}", price);
}

const says = (e: Essentials) => Boolean(e.registration || e.phone || e.young.length || e.spoken.length);

export function EssentialsCard({ title, text, lang, signUpUrl = "" }: { title: string; text: string; lang: Lang; /** The button on their own page. */ signUpUrl?: string }) {
  const { palette } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette), [palette]);
  const facts = useMemo(() => {
    const read = essentials(title, text);
    // A button to sign up is a stronger word than a text that says nothing.
    if (!signUpUrl || read.registration === "none") return read;
    return { ...read, registration: read.registration ?? "offered", link: read.link ?? signUpUrl };
  }, [title, text, signUpUrl]);
  if (!says(facts)) return null;
  const { registration, link, phone, young, spoken } = facts;
  const open = (url: string) => void Linking.openURL(url).catch(() => {});
  return (
    <View style={styles.card} testID="event-essentials">
      <Text style={styles.title} accessibilityRole="header">{t(registration || young.length || spoken.length ? "essentials" : "phoneNumber", lang)}</Text>
      {registration ? (
        <Row icon="create-outline" label={t("signUp", lang)} value={t(SIGN_UP[registration], lang)} styles={styles} palette={palette} />
      ) : null}
      {young.length ? (
        <Row icon="pricetag-outline" label={t("youngPrice", lang)} value={young.map((p) => youngLine(p, lang)).join("\n")} styles={styles} palette={palette} />
      ) : null}
      {spoken.length ? (
        <Row icon="chatbubble-outline" label={t("spokenThere", lang)} value={spoken.map((s) => languageName(s, lang)).join(", ")} styles={styles} palette={palette} />
      ) : null}
      {link || phone ? (
        <View style={styles.actions}>
          {link ? (
            <TouchableOpacity style={styles.btn} onPress={() => open(link)} accessibilityRole="link" testID="essentials-link">
              <Ionicons name="open-outline" size={18} color={palette.primaryDark} />
              <Text style={styles.btnTxt}>{t("signUpHere", lang)} · {link.split("/")[2]}</Text>
            </TouchableOpacity>
          ) : null}
          {phone ? (
            <TouchableOpacity
              style={styles.btn}
              onPress={() => open(`${phone.sms ? "sms" : "tel"}:${phone.dial}`)}
              accessibilityRole="link"
              accessibilityLabel={`${t(phone.sms ? "byMessage" : "phoneNumber", lang)}${colon(lang)}${phone.shown}`}
              testID="essentials-phone"
            >
              <Ionicons name={phone.sms ? "chatbox-outline" : "call-outline"} size={18} color={palette.primaryDark} />
              <Text style={styles.btnTxt}>{phone.sms ? `${t("byMessage", lang)}: ` : ""}{phone.shown}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
      <Text style={styles.note}>{t("readFromText", lang)}</Text>
    </View>
  );
}

function Row({ icon, label, value, styles, palette }: {
  icon: keyof typeof Ionicons.glyphMap; label: string; value: string; styles: ReturnType<typeof makeStyles>; palette: Palette;
}) {
  return (
    <View style={styles.row}>
      <Ionicons name={icon} size={18} color={palette.primaryDark} style={styles.icon} />
      <View style={{ flex: 1 }}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value}>{value}</Text>
      </View>
    </View>
  );
}

const makeStyles = (palette: Palette) => StyleSheet.create({
  card: { marginTop: 16, padding: 16, gap: 12, borderRadius: radii.lg, backgroundColor: palette.primarySoft, borderWidth: 1, borderColor: palette.primaryBorder },
  title: { fontSize: 17, fontWeight: "800", color: palette.textPrimary },
  row: { flexDirection: "row", gap: 10 },
  icon: { marginTop: 2 },
  label: { fontSize: 13, color: palette.textSecondary },
  value: { fontSize: 16, lineHeight: 22, fontWeight: "700", color: palette.textPrimary },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  btn: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 16, borderRadius: 999, backgroundColor: palette.primaryLight },
  btnTxt: { flexShrink: 1, fontSize: 15, fontWeight: "700", color: palette.primaryDark },
  note: { fontSize: 12, lineHeight: 17, color: palette.textSecondary },
});
