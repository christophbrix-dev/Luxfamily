import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useBackStep } from "@/src/hooks/useBackStep";
import { takeLink } from "@/src/utils/pendingLink";
import { useApp, type UserProfile } from "@/src/contexts/AppContext";
import {
  BUDGET_OPTIONS,
  CANTON_OPTIONS,
  INTEREST_TAGS,
  ONBOARDING_COPY,
  interestsFor,
  PERSONAS,
  type PersonaId,
} from "@/src/data/onboarding";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { pickLang } from "@/src/i18n/pickLang";
import { t } from "@/src/i18n/strings";
import { ConfirmDialog } from "@/src/components/ConfirmDialog";
import { townIn } from "@/src/data/lbTowns";
import { agesInWords, ageText } from "@/src/i18n/childAge";
import { CHILD_AGES, isSingleAge } from "@/src/utils/homePicks";
import type { Lang } from "@/src/data/places";
import { onAccent, type Palette, shadowFor } from "@/src/theme";

// No greeting of its own, there are two before it, and no question for the colour:
// it is in the profile. Together they were a fifth of the taps.
type Step = "persona" | "ages" | "interests" | "cantons" | "budget" | "done";

/**
 * `?edit=persona`, or any other question by its name, opens it to change answers already given:
 * they are filled in, and no answer is written until "Save" (the colour is not
 * an answer: it changes the app at once, wherever it is picked). It used to clear
 * them on the way in, so looking and turning back cost the reader everything.
 */
export default function OnboardingScreen() {
  const { ready, userProfile } = useApp();
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  // Opened directly, the stored answers arrive a moment later. Started without
  // them, the form would be empty and "Save" would write that.
  if (!ready) return null;
  const from = userProfile.persona && userProfile.persona !== "skipped" ? userProfile : null;
  // Only with answers to change: whoever skipped begins at the first question.
  const start: Step = from && (edit === "cantons" || edit === "interests" || edit === "budget" || (edit === "ages" && from.persona === "family")) ? edit : "persona";
  return <Wizard editing={!!edit} start={start} from={edit ? from : null} />;
}

function Wizard({ editing, start, from }: { editing: boolean; start: Step; from: UserProfile | null }) {
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  const router = useRouter();
  const { lang, setUserProfile, markOnboarded } = useApp();

  const [step, setStep] = useState<Step>(start);
  const [persona, setPersona] = useState<PersonaId | null>(from?.persona ?? null);
  const [childAges, setChildAges] = useState<string[]>(from?.childAgeGroups ?? []);
  const [interests, setInterests] = useState<string[]>(from?.interests ?? []);
  const [preferredCantons, setPreferredCantons] = useState<string[]>(from?.preferredCantons ?? []);
  const [budget, setBudget] = useState<string>(from?.budget || "any");

  const selectedPersona = PERSONAS.find((p) => p.id === persona);

  const stepOrder: Step[] = useMemo(() => {
    if (selectedPersona?.askChildAges) {
      return ["persona", "ages", "cantons", "interests", "budget", "done"];
    }
    return ["persona", "cantons", "interests", "budget", "done"];
  }, [selectedPersona]);

  const currentStepIdx = stepOrder.indexOf(step);

  const goNext = useCallback(() => {
    const next = stepOrder[currentStepIdx + 1];
    if (next) setStep(next);
  }, [stepOrder, currentStepIdx]);

  const release = useRef<() => Promise<void>>(() => Promise.resolve());
  const leave = useCallback(() => {
    void release.current().then(() => {
      if (editing && router.canGoBack()) router.back();
      else router.replace(takeLink() ?? "/");
    });
  }, [editing, router]);

  const goBack = useCallback(() => {
    // Changing an answer began at this question: back from it is back home.
    if (editing && (step === "persona" || step === start)) return leave();
    const prev = stepOrder[currentStepIdx - 1];
    if (prev) setStep(prev);
  }, [stepOrder, currentStepIdx, editing, step, start, leave]);

  // The phone's own back button left the page, and every answer with it. It goes
  // one question back, like the arrow; from the first one it leaves.
  release.current = useBackStep(stepOrder.indexOf(step) > stepOrder.indexOf(start), goBack);

  const persistAndExit = useCallback(
    (profile: UserProfile) => {
      setUserProfile(profile);
      markOnboarded();
      leave();
    },
    [setUserProfile, markOnboarded, leave],
  );

  const finish = useCallback(() => {
    if (!persona) return;
    persistAndExit({
      persona,
      childAgeGroups: selectedPersona?.askChildAges ? childAges : [],
      interests,
      preferredCantons,
      budget,
      completedAt: Date.now(),
    });
  }, [persona, selectedPersona, childAges, interests, preferredCantons, budget, persistAndExit]);

  // An in-app dialog, not Alert.alert and not the browser's confirm(). The
  // first opened nothing on the web (react-native-web ships Alert as an empty
  // function) and the second blocked the page behind a dialog that looks
  // nothing like the app. This sits on the path every new user takes who does
  // not want to answer the questions, so it has to work everywhere.
  const [askingToSkip, setAskingToSkip] = useState(false);

  const skipForReal = useCallback(() => {
    setAskingToSkip(false);
    persistAndExit({
      persona: "skipped",
      childAgeGroups: [],
      interests: [],
      preferredCantons: [],
      budget: "",
      completedAt: null,
    });
  }, [persistAndExit]);

  // Prefill interests when persona changes (nice UX).
  const onPickPersona = useCallback((id: PersonaId) => {
    if (id === persona) return;
    setPersona(id);
    setInterests((now) => interestsFor(id, persona, now));
  }, [persona]);

  /** Bars and vineyards stay on the list, behind what goes with the answer before. */
  const fits = (tag: (typeof INTEREST_TAGS)[number]) => persona === null || tag.personas.includes(persona);

  // Enough to be worth keeping; the later questions may stay as they are.
  const canSave = !!persona && (!selectedPersona?.askChildAges || childAges.length > 0);

  const toggle = (arr: string[], id: string): string[] =>
    arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id];

  // ---------------------------------------------------------------------------
  // Guards
  // ---------------------------------------------------------------------------
  const canProceed = (() => {
    switch (step) {
      case "persona":
        return !!persona;
      case "ages":
        return childAges.length > 0;
      case "interests":
        return interests.length >= 1;
      case "cantons":
        return true;        // multi-select, empty means "all"
      case "budget":
        return !!budget;    // must pick one radio
      case "done":
        return true;
      default:
        return true;
    }
  })();

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      {/* Top bar */}
      <View style={styles.topBar}>
        {step !== "done" && (editing || step !== "persona") ? (
          <TouchableOpacity
            onPress={goBack}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={editing && step === start ? t("cancel", lang) : t("back", lang)}
            testID="onb-back"
          >
            <Ionicons name={editing && step === start ? "close" : "chevron-back"} size={22} color={palette.textPrimary} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 22 }} />
        )}

        {/* Progress dots */}
        {step !== "done" ? (
          <View style={styles.dots}>
            {stepOrder.slice(0, -1).map((s, i) => (
              <View
                key={s}
                style={[
                  styles.dot,
                  i <= currentStepIdx && styles.dotActive,
                ]}
              />
            ))}
          </View>
        ) : (
          <View />
        )}

        {editing ? (
          <View style={{ width: 22 }} />
        ) : step !== "done" ? (
          <TouchableOpacity onPress={() => setAskingToSkip(true)} hitSlop={12} testID="onb-skip">
            <Text style={styles.skipTxt} numberOfLines={2}>{pickLang(ONBOARDING_COPY.skip, lang)}</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 22 }} />
        )}
      </View>

      {/* Content */}
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {step === "persona" && (
          <View>
            <Text style={styles.h1}>{pickLang(ONBOARDING_COPY.personaTitle, lang)}</Text>
            <Text style={styles.subtitle}>{pickLang(ONBOARDING_COPY.personaSub, lang)}</Text>
            <View style={styles.cardsWrap}>
              {PERSONAS.map((p) => {
                const active = persona === p.id;
                return (
                  <Pressable
                    key={p.id}
                    style={[styles.card, active && styles.cardActive]}
                    onPress={() => onPickPersona(p.id)}
                    accessibilityRole="radio"
                    aria-checked={active}
                    testID={`onb-persona-${p.id}`}
                  >
                    <View style={[styles.cardIcon, active && styles.cardIconActive]}>
                      <Ionicons
                        name={p.icon as keyof typeof Ionicons.glyphMap}
                        size={22}
                        color={active ? onAccent(effective) : palette.primaryDark}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>{pickLang(p.labels, lang)}</Text>
                      <Text style={styles.cardDesc}>{pickLang(p.descriptions, lang)}</Text>
                    </View>
                    {active ? (
                      <Ionicons
                        name="checkmark-circle"
                        size={22}
                        color={palette.primary}
                      />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {step === "ages" && (
          <View>
            <Text style={styles.h1}>{pickLang(ONBOARDING_COPY.ageTitle, lang)}</Text>
            <Text style={styles.subtitle}>{pickLang(ONBOARDING_COPY.ageSub, lang)}</Text>
            {childAges.length && !childAges.every(isSingleAge) ? (
              <Text style={styles.subtitle} testID="onb-age-before">{t("ageSoFar", lang).replace("{ages}", agesInWords(childAges, lang))}</Text>
            ) : null}
            <View style={styles.chipsWrap}>
              {CHILD_AGES.map((age) => {
                const active = childAges.includes(age);
                return (
                  <TouchableOpacity
                    key={age}
                    style={[styles.chip, styles.ageChip, active && styles.chipActive]}
                    // The groups of an older answer go with the first child named.
                    onPress={() => setChildAges((prev) => toggle(prev.filter(isSingleAge), age))}
                    accessibilityRole="checkbox"
                    aria-checked={active}
                    testID={`onb-age-${age}`}
                  >
                    <Text style={[styles.chipTxt, active && styles.chipTxtActive]}>{ageText(age)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {/* On a real phone the first father took it for a choice of one. */}
            {childAges.length && childAges.every(isSingleAge) ? (
              <View style={styles.agesChosen} accessibilityLiveRegion="polite" testID="onb-ages-chosen">
                <Text style={styles.agesChosenTxt}>{t("agesChosen", lang).replace("{ages}", agesInWords(childAges, lang))}</Text>
                <Text style={styles.agesMore}>{t("anotherChild", lang)}</Text>
              </View>
            ) : null}
          </View>
        )}

        {step === "interests" && (
          <View>
            <Text style={styles.h1}>{pickLang(ONBOARDING_COPY.interestsTitle, lang)}</Text>
            <Text style={styles.subtitle}>
              {pickLang(ONBOARDING_COPY.interestsSub, lang)}{chosen(interests.length, lang)}
            </Text>
            {editing ? null : <Text style={styles.subtitle}>{t("preChosen", lang)}</Text>}
            <View style={styles.chipsWrap}>
              {[...INTEREST_TAGS].sort((a, b) => Number(!fits(a)) - Number(!fits(b))).map((t) => {
                const active = interests.includes(t.id);
                return (
                  <TouchableOpacity
                    key={t.id}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setInterests((prev) => toggle(prev, t.id))}
                    accessibilityRole="checkbox"
                    aria-checked={active}
                    testID={`onb-int-${t.id}`}
                  >
                    <Ionicons
                      name={t.icon as keyof typeof Ionicons.glyphMap}
                      size={14}
                      color={active ? onAccent(effective) : palette.textSecondary}
                      style={{ marginRight: 6 }}
                    />
                    <Text style={[styles.chipTxt, active && styles.chipTxtActive]}>
                      {pickLang(t.labels, lang)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {step === "cantons" && (
          <View>
            <Text style={styles.h1}>{pickLang(ONBOARDING_COPY.cantonsTitle, lang)}</Text>
            <Text style={styles.subtitle}>
              {pickLang(ONBOARDING_COPY.cantonsSub, lang)}{chosen(preferredCantons.length, lang)}
            </Text>
            <Text style={styles.subtitle} testID="onb-canton-hint">{t("cantonHint", lang)}</Text>
            <View style={styles.chipsWrap}>
              {CANTON_OPTIONS.map((c) => {
                const active = preferredCantons.includes(c.id);
                return (
                  <TouchableOpacity
                    key={c.id}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() =>
                      setPreferredCantons((prev) => toggle(prev, c.id))
                    }
                    accessibilityRole="checkbox"
                    aria-checked={active}
                    testID={`onb-canton-${c.id}`}
                  >
                    <Ionicons
                      name="location-outline"
                      size={14}
                      color={active ? onAccent(effective) : palette.textSecondary}
                      style={{ marginRight: 6 }}
                    />
                    <Text style={[styles.chipTxt, active && styles.chipTxtActive]}>
                      {pickLang(c.labels, lang)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {step === "budget" && (
          <View>
            <Text style={styles.h1}>{pickLang(ONBOARDING_COPY.budgetTitle, lang)}</Text>
            <Text style={styles.subtitle}>{pickLang(ONBOARDING_COPY.budgetSub, lang)}</Text>
            <View style={styles.cardsWrap}>
              {BUDGET_OPTIONS.map((b) => {
                const active = budget === b.id;
                return (
                  <Pressable
                    key={b.id}
                    style={[styles.card, active && styles.cardActive]}
                    onPress={() => setBudget(b.id)}
                    accessibilityRole="radio"
                    aria-checked={active}
                    testID={`onb-budget-${b.id}`}
                  >
                    <View style={[styles.cardIcon, active && styles.cardIconActive]}>
                      <Ionicons
                        name={b.icon as keyof typeof Ionicons.glyphMap}
                        size={20}
                        color={active ? onAccent(effective) : palette.primaryDark}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>{pickLang(b.labels, lang)}</Text>
                    </View>
                    {active ? (
                      <Ionicons name="checkmark-circle" size={22} color={palette.primary} />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {step === "done" && (
          <View style={styles.welcome}>
            <View style={styles.heroIcon}>
              <Ionicons name="sparkles" size={54} color={palette.primaryDark} />
            </View>
            <Text style={styles.h1}>{pickLang(ONBOARDING_COPY.doneTitle, lang)}</Text>
            <Text style={styles.subtitle}>{pickLang(ONBOARDING_COPY.doneSub, lang)}</Text>
            <View style={styles.summary}>
              <SummaryRow
                icon={selectedPersona?.icon ?? "person-outline"}
                label={pickLang(selectedPersona?.labels, lang) ?? ""}
              />
              {selectedPersona?.askChildAges && childAges.length > 0 && (
                <SummaryRow
                  icon="happy-outline"
                  label={agesInWords(childAges, lang)}
                />
              )}
              <SummaryRow
                icon="pricetag-outline"
                label={`${interests.length} ${pickLang(
                    interests.length === 1 ? ONBOARDING_COPY.interestOne : ONBOARDING_COPY.interestMany,
                    lang,
                  )}`}
              />
              {preferredCantons.length > 0 && (
                <SummaryRow
                  icon="location-outline"
                  label={preferredCantons.map((c) => townIn(lang, c)).join(" · ")}
                />
              )}
              {budget && (
                <SummaryRow
                  icon={
                    (BUDGET_OPTIONS.find((b) => b.id === budget)?.icon ??
                      "wallet-outline") as string
                  }
                  label={
                    BUDGET_OPTIONS.find((b) => b.id === budget)?.labels[lang] ?? ""
                  }
                />
              )}
            </View>
          </View>
        )}
      </ScrollView>

      {/* Bottom CTA */}
      <View style={styles.footer}>
        <TouchableOpacity
          disabled={editing ? !canSave : !canProceed}
          onPress={editing || step === "done" ? finish : goNext}
          style={[styles.cta, (editing ? !canSave : !canProceed) && styles.ctaDisabled]}
          accessibilityRole="button"
          testID={editing ? "onb-save" : "onb-cta"}
        >
          <Text style={styles.ctaTxt}>
            {editing ? t("save", lang) : pickLang(step === "done" ? ONBOARDING_COPY.finish : ONBOARDING_COPY.next, lang)}
          </Text>
          {editing ? null : <Ionicons name="arrow-forward" size={18} color="#fff" />}
        </TouchableOpacity>
        {(editing ? !canSave : !canProceed) ? (
          <Text style={styles.why} testID="onb-why">{t(editing && selectedPersona?.askChildAges && childAges.length === 0 && step !== "ages" ? "agesMissing" : step === "interests" ? "pickOneInterest" : step === "ages" ? "pickOneAge" : "pickOneFirst", lang)}</Text>
        ) : null}
        {/* One wrong age was changed through five more questions: the big button led on. */}
        {editing && canProceed && step !== "done" && step !== "budget" ? (
          <TouchableOpacity onPress={goNext} style={styles.onward} accessibilityRole="button" testID="onb-onward">
            <Text style={styles.onwardTxt}>{t("otherQuestions", lang)}</Text>
          </TouchableOpacity>
        ) : null}
        {/* Who they are and where they live is enough to begin; fourteen taps were not. */}
        {!editing && (step === "interests" || step === "budget") && canSave ? (
          <TouchableOpacity onPress={finish} style={styles.onward} accessibilityRole="button" testID="onb-enough">
            <Text style={styles.onwardTxt}>{t("enoughForNow", lang)}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <ConfirmDialog
        open={askingToSkip}
        title={pickLang(ONBOARDING_COPY.skipWarnTitle, lang)}
        message={pickLang(ONBOARDING_COPY.skipWarnBody, lang)}
        confirmLabel={pickLang(ONBOARDING_COPY.skipConfirm, lang)}
        cancelLabel={pickLang(ONBOARDING_COPY.cancel, lang)}
        onConfirm={skipForReal}
        onCancel={() => setAskingToSkip(false)}
      />
    </SafeAreaView>
  );
}

/** " · 3 selected", and nothing while there is nothing to count. */
const chosen = (count: number, lang: Lang): string =>
  (count ? ` ${pickLang(count === 1 ? ONBOARDING_COPY.selectedOne : ONBOARDING_COPY.selected, lang).replace("{n}", String(count))}` : "");

function SummaryRow({ icon, label }: { icon: string; label: string }) {
  const { palette, shadow, effective } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette, shadow, effective), [palette, shadow, effective]);
  return (
    <View style={styles.summaryRow}>
      <View style={styles.summaryIcon}>
        <Ionicons
          name={icon as keyof typeof Ionicons.glyphMap}
          size={16}
          color={palette.primaryDark}
        />
      </View>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

const makeStyles = (palette: Palette, shadow: ReturnType<typeof shadowFor>, mode: "light" | "dark") => StyleSheet.create({
  agesChosen: { marginTop: 18, padding: 14, gap: 4, borderRadius: 16, backgroundColor: palette.primaryLight },
  agesChosenTxt: { fontSize: 17, fontWeight: "800", color: palette.textPrimary },
  agesMore: { fontSize: 15, lineHeight: 21, color: palette.textPrimary },
  ageChip: { minWidth: 52, minHeight: 48, justifyContent: "center" },
  why: { marginTop: 8, textAlign: "center", fontSize: 14, color: palette.textSecondary },
  onward: { minHeight: 44, marginTop: 8, alignItems: "center", justifyContent: "center" },
  onwardTxt: { fontSize: 15, fontWeight: "700", color: palette.primaryDark },
  safe: { flex: 1, backgroundColor: palette.background },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 8,
    minHeight: 44,
  },
  skipTxt: { maxWidth: 110, textAlign: "right", fontSize: 14, fontWeight: "600", color: palette.textSecondary },
  // The bars give way, not the words beside them.
  dots: { flex: 1, flexDirection: "row", justifyContent: "center", gap: 6, paddingHorizontal: 12 },
  dot: {
    flex: 1,
    maxWidth: 24,
    height: 4,
    borderRadius: 2,
    backgroundColor: palette.border,
  },
  dotActive: { backgroundColor: palette.primary },
  content: {
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 24,
  },
  welcome: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 24,
  },
  heroIcon: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: palette.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 24,
  },
  h1: {
    fontSize: 26,
    fontWeight: "800",
    color: palette.textPrimary,
    marginBottom: 8,
    letterSpacing: -0.4,
    textAlign: "left",
  },
  subtitle: {
    fontSize: 15,
    color: palette.textSecondary,
    lineHeight: 22,
    marginBottom: 20,
  },
  cardsWrap: { gap: 10, marginTop: 4 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: palette.surface,
    borderWidth: 1.5,
    borderColor: palette.border,
  },
  cardActive: {
    borderColor: palette.primary,
    backgroundColor: palette.primarySoft,
  },
  cardIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: palette.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  cardIconActive: { backgroundColor: palette.primary },
  cardTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: palette.textPrimary,
    marginBottom: 2,
  },
  cardDesc: {
    fontSize: 12,
    color: palette.textSecondary,
    lineHeight: 16,
  },
  chipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: palette.surface,
    borderWidth: 1.5,
    borderColor: palette.border,
  },
  chipActive: {
    backgroundColor: palette.primary,
    borderColor: palette.primary,
  },
  chipTxt: { fontSize: 13, fontWeight: "600", color: palette.textSecondary },
  chipTxtActive: { color: onAccent(mode) },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 52,
    borderRadius: 14,
    backgroundColor: palette.primary,
  },
  ctaDisabled: { backgroundColor: "#9CA3AF" },
  ctaTxt: { color: onAccent(mode), fontSize: 16, fontWeight: "700" },
  summary: {
    marginTop: 24,
    width: "100%",
    padding: 16,
    backgroundColor: palette.surface,
    borderRadius: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: palette.border,
  },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  summaryIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: palette.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  summaryLabel: {
    fontSize: 14,
    color: palette.textPrimary,
    fontWeight: "600",
    flex: 1,
  },
});
