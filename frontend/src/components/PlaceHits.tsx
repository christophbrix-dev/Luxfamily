/** "MIGO" is no event, and the search said "no results" while it stood in two lists. */
import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { PickCard } from "@/src/components/PickCard";
import { PlaceRow } from "@/src/components/PlaceRow";
import { useApp } from "@/src/contexts/AppContext";
import { asRow } from "@/src/data/picks";
import { picksNamed } from "@/src/i18n/picksNamed";
import { distanceKm } from "@/src/utils/viewport";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { usePickHours } from "@/src/hooks/usePickHours";
import { t } from "@/src/i18n/strings";
import type { Palette } from "@/src/theme";
import { api, type ApiPlace, type PlacesMeta } from "@/src/utils/api";
import { homeCantons, homePoints } from "@/src/utils/cantons";
import { todayIso } from "@/src/utils/eventDates";
import { plain } from "@/src/utils/eventLists";

const FEW = 3;

/** `first`: no event was found, so these are the answer and open at once. */
export function PlaceHits({ query, first }: { query: string; first: boolean }) {
  const { palette } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette), [palette]);
  const { lang, userProfile } = useApp();
  const byDay = usePickHours();
  const [rows, setRows] = useState<ApiPlace[]>([]);
  const [meta, setMeta] = useState<PlacesMeta | null>(null);
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const homes = useMemo(() => homeCantons(userProfile.preferredCantons), [userProfile.preferredCantons]);
  const wanted = query.trim();
  const near = useMemo(() => homePoints(userProfile.preferredCantons)[0], [userProfile.preferredCantons]);

  useEffect(() => {
    setRows([]);
    setOpen(false);
    setAll(false);
    if (wanted.length < 3) return;
    let here = true;
    // Not with every letter: this one goes to the server.
    const timer = setTimeout(() => {
      api.osmPlaces({ q: wanted, near, radiusKm: near ? 100 : undefined, limit: 20 }).then((found) => here && setRows(found)).catch(() => {});
      api.placesMeta().then((m) => here && setMeta(m)).catch(() => {});
    }, 400);
    return () => { here = false; clearTimeout(timer); };
  }, [wanted, near]);

  const picks = picksNamed(wanted, lang);
  // MIGO is on both lists, and ours says more.
  const others = rows.filter((row) => !picks.some((p) => plain(p.name) === plain(row.name)));
  const count = picks.length + others.length;
  if (!count) return null;
  const shown = first || open;
  return (
    <View style={styles.wrap} testID="explore-place-hits">
      <TouchableOpacity onPress={() => setOpen((on) => !on)} disabled={first} style={styles.head} accessibilityRole="button" aria-expanded={shown} testID="explore-place-hits-open">
        <Text style={styles.title}>{t("placesFound", lang).replace("{query}", wanted)} ({rows.length >= 20 ? `${count}+` : count}){first ? "" : shown ? " ▴" : " ▾"}</Text>
      </TouchableOpacity>
      {shown ? (
        <>
          {picks.slice(0, all ? undefined : FEW).map((p) => <PickCard key={p.id} pick={asRow(p, todayIso(), null, distanceKm, homes)} days={byDay?.[p.id]} loading={byDay === null} />)}
          {others.slice(0, all ? undefined : Math.max(FEW, FEW * 2 - picks.length)).map((p) => <PlaceRow key={p.id} place={p} meta={meta} />)}
          {!all && count > Math.min(picks.length, FEW) + Math.min(others.length, Math.max(FEW, FEW * 2 - picks.length)) ? (
            <TouchableOpacity onPress={() => setAll(true)} style={styles.head} accessibilityRole="button" testID="explore-place-hits-all">
              <Text style={styles.more}>{t("showMore", lang)}</Text>
            </TouchableOpacity>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const makeStyles = (palette: Palette) => StyleSheet.create({
  wrap: { paddingHorizontal: 20, paddingTop: 12, gap: 10 },
  head: { minHeight: 44, justifyContent: "center" },
  more: { fontSize: 14, fontWeight: "700", color: palette.primaryDark },
  title: { fontSize: 15, fontWeight: "700", color: palette.textPrimary },
});
