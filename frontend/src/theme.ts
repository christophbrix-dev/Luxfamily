// Single source of truth for design tokens (colour, spacing, type scale).
// Mirrors /app/design_guidelines.json.
//
// There is no static `palette` export any more, and that is the point.
//
// It used to exist as an alias for LIGHT_PALETTE, so that screens not yet
// migrated to `useAppPalette()` kept working. Eight of them never migrated,
// and the cost only became visible once the app had a dark mode and a chosen
// accent: those eight were frozen in light-mode meadow green. The bottom tab
// bar — the one element on all six tabs — stayed white across every dark
// screen, and the active filter chip stayed a green nobody had chosen.
//
// A compatibility shim that silently gives the wrong answer is worse than a
// compile error, so it is gone. Colour comes from `useAppPalette()`.

import { accentById, DEFAULT_ACCENT, shadesFor } from "@/src/accents";

export type Palette = {
  background: string;
  backgroundAlt: string;
  surface: string;
  surfaceMuted: string;
  primary: string;
  primaryDark: string;
  primaryLight: string;
  primarySoft: string;
  primaryBorder: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderSoft: string;
  amber: string;
  amberSoft: string;
  red: string;
  shadow: string;
  shadowStrong: string;
};

/**
 * A palette with the accent still to be filled in.
 *
 * Everything that is not the accent — grounds, text, borders, the semantic
 * red and amber — is fixed. Only `primary`, `primaryDark` and `primaryLight`
 * follow the reader's choice, because those are the three the accent owns.
 * Letting a choice move `red` would take "something went wrong" with it.
 */
type Neutrals = Omit<Palette,
  "primary" | "primaryDark" | "primaryLight" | "primarySoft" | "primaryBorder">;

const LIGHT_NEUTRALS: Neutrals = {
  background:    "#F7F8FA",
  backgroundAlt: "#EEF2F7",
  surface:       "#FFFFFF",
  surfaceMuted:  "#F1F5F9",
  textPrimary:   "#0F172A",
  // Both carry words, on white and on the grey ground: 4.5 : 1 is the least.
  // textMuted was #94A3B8, 2.6 : 1, and held dates, towns and the tab bar.
  textSecondary: "#55637A",
  textMuted:     "#5F6D84",
  border:        "#E5E7EB",
  borderSoft:    "#F1F5F9",
  amber:         "#F59E0B",
  amberSoft:     "#FEF3C7",
  red:           "#EF4444",
  shadow:        "rgba(15, 23, 42, 0.08)",
  shadowStrong:  "rgba(15, 23, 42, 0.16)",
};

// Dark palette tuned for a family app — high contrast on charcoal, keeps
// the emerald brand hue but drops saturation on surfaces to reduce glare.
const DARK_NEUTRALS: Neutrals = {
  background:    "#0B1120",   // near-black navy
  backgroundAlt: "#111827",
  surface:       "#1F2937",   // slate-800
  surfaceMuted:  "#111827",   // slate-900
  textPrimary:   "#F1F5F9",   // slate-100
  textSecondary: "#CBD5E1",   // slate-300
  textMuted:     "#94A3B8",   // slate-400
  border:        "#334155",   // slate-700
  borderSoft:    "#1E293B",   // slate-800
  amber:         "#FBBF24",
  amberSoft:     "#78350F",
  red:           "#F87171",
  shadow:        "rgba(0, 0, 0, 0.55)",
  shadowStrong:  "rgba(0, 0, 0, 0.75)",
};

/** The palette for one accent in one mode. */
export function paletteFor(accentId: string, mode: "light" | "dark"): Palette {
  const { hue } = accentById(accentId);
  const neutrals = mode === "dark" ? DARK_NEUTRALS : LIGHT_NEUTRALS;
  return { ...neutrals, ...shadesFor(hue, mode) };
}

// The two that most of the app asks for. Built from the default accent, so a
// screen that has not been told about the reader's choice still gets a palette
// that passes the contrast test rather than the old #10B981.
export const LIGHT_PALETTE: Palette = paletteFor(DEFAULT_ACCENT, "light");
export const DARK_PALETTE: Palette = paletteFor(DEFAULT_ACCENT, "dark");

export const radii = {
  sm: 12,
  md: 18,
  lg: 24,
  xl: 28,
  xxl: 32,
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
};

export const shadow = {
  card: {
    boxShadow: "0px 12px 24px rgba(15, 23, 42, 0.08)",
    elevation: 4,
  },
  soft: {
    boxShadow: "0px 4px 12px rgba(15, 23, 42, 0.05)",
    elevation: 2,
  },
  emerald: {
    boxShadow: "0px 10px 20px rgba(16, 185, 129, 0.35)",
    elevation: 6,
  },
};

// Shadow-set adapted for dark surfaces — the light-mode boxShadow disappears
// against a dark background, so migrated screens can pull `shadowFor(effective)`
// to get a palette-appropriate pair.
export function shadowFor(mode: "light" | "dark") {
  if (mode === "dark") {
    return {
      card: {
        boxShadow: "0px 12px 24px rgba(0, 0, 0, 0.55)",
        elevation: 4,
      },
      soft: {
        boxShadow: "0px 4px 12px rgba(0, 0, 0, 0.35)",
        elevation: 2,
      },
      emerald: {
        boxShadow: "0px 10px 20px rgba(16, 185, 129, 0.55)",
        elevation: 6,
      },
    };
  }
  return shadow;
}

/**
 * How a selected chip or pill is painted — one decision, several call sites.
 *
 * In light mode the accent is a dark green and a filled pill with white text
 * is exactly right: 4.5 : 1, and the selection reads at a glance.
 *
 * In dark mode the same recipe goes wrong twice. The accent there is
 * deliberately *bright*, because it has to carry text and lines against a dark
 * ground — so filling a pill with it produces a glowing sweet in the middle of
 * a quiet screen, and writing white on it gives about 1.9 : 1, a label nobody
 * can read. The map's own layer chips had already found the right answer and
 * were the one row on that screen nobody complained about: a deep tint for the
 * ground, the bright shade for the text.
 *
 * Measured across all eight accents, the dark pairing is 6.32 : 1 at its worst
 * (orange) — scripts/test-contrast.mjs keeps it that way.
 */
export function activeFill(palette: Palette, mode: "light" | "dark") {
  return mode === "dark"
    ? {
        backgroundColor: palette.primaryLight,
        // The bright accent as a thin outline around the deep tint — the same
        // shape as the map's layer chips. primaryBorder was the first choice
        // and it measured 1.25 : 1 against the tint for violet: an edge you
        // cannot see is not an edge.
        borderColor: palette.primary,
        color: palette.primaryDark,
      }
    : {
        backgroundColor: palette.primary,
        borderColor: palette.primary,
        color: "#FFFFFF",
      };
}

/**
 * The text colour for a label sitting on a filled accent surface.
 *
 * A button is not a chip. activeFill() turns a selected pill into an outline
 * in dark mode, because a pill marks a state and should recede; a button asks
 * to be pressed and has to keep its fill. What flips is only the writing on it.
 *
 * It was "#fff" in 22 places. On the light-mode accent that is 4.5 : 1 and
 * correct. On the dark-mode accent — deliberately bright, so it can carry text
 * against a dark ground — it is about 1.9 : 1: "Resultater weisen", "Mat
 * E-Mail weider", every confirm button in the admin screens, all of them a
 * label you have to guess at. Nobody noticed because a wrong colour compiles,
 * and because the person who picked white was looking at light mode.
 *
 * Near-black rather than pure black: #0B1120 is the dark palette's own
 * background, so a pressed button reads as a hole punched in the accent rather
 * than as ink from somewhere else.
 */
export function onAccent(mode: "light" | "dark"): string {
  return mode === "dark" ? "#0B1120" : "#FFFFFF";
}

/**
 * A quieter label on the same filled accent surface — a caption beside a
 * figure, the month above a day.
 *
 * These were written as rgba(255,255,255,0.85): white, faded. Faded white on
 * the bright dark-mode accent is worse than the full white it softens, so the
 * fade has to flip with the ink rather than stay behind.
 */
export function onAccentMuted(mode: "light" | "dark"): string {
  return mode === "dark" ? "rgba(11,17,32,0.75)" : "rgba(255,255,255,0.85)";
}
