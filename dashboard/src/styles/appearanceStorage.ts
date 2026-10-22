import {
  DEFAULT_CUSTOM_COLOR,
  DEFAULT_PALETTE,
  LEGACY_PALETTE_STORAGE_KEY,
  THEME_STORAGE_KEY,
  VALID_PALETTES,
  normalizeHexColor,
  type ThemePalette,
} from "./themePalettes";

export type ThemePreference = "system" | "light" | "dark";

export type StoredAppearance = {
  preference: ThemePreference;
  palette: ThemePalette;
  /** Brand hex for the "custom" palette; ignored for curated palettes. */
  customColor?: string;
  /** UI zoom step index (0..4) — see FONT_SCALE_STEPS. */
  fontScale?: number;
};

/**
 * Text scale ladder: small → default → … → large.
 *
 * Text-only scaling (see plan/v0.1b/003 §12). Index 1 is the default; the
 * top step stays at 1.22 until fixed-height containers are verified at larger
 * values.
 */
export const FONT_SCALE_STEPS = [0.9, 1, 1.08, 1.15, 1.22] as const;
/** Default sits on the second step, matching the settings slider layout. */
export const DEFAULT_FONT_SCALE_INDEX = 1;

/** Clamp anything stored into a valid step index. */
export function normalizeFontScale(raw: unknown): number {
  const value = typeof raw === "number" ? Math.round(raw) : NaN;
  if (!Number.isFinite(value)) return DEFAULT_FONT_SCALE_INDEX;
  return Math.min(FONT_SCALE_STEPS.length - 1, Math.max(0, value));
}

const VALID_PREFERENCES: ThemePreference[] = ["system", "light", "dark"];

function isPreference(value: unknown): value is ThemePreference {
  return (
    typeof value === "string" && (VALID_PREFERENCES as string[]).includes(value)
  );
}

function isPalette(value: unknown): value is ThemePalette {
  return (
    typeof value === "string" &&
    ([...VALID_PALETTES, "custom"] as string[]).includes(value)
  );
}

function readLegacyPalette(): ThemePalette {
  const stored = localStorage.getItem(LEGACY_PALETTE_STORAGE_KEY);
  if (isPalette(stored)) return stored;
  return DEFAULT_PALETTE;
}

/**
 * Read light/dark preference + brand palette from the shared `theme` key.
 * Migrates legacy plain-string `theme` and `octop:ui-palette` values.
 */
export function readStoredAppearance(): StoredAppearance {
  const raw = localStorage.getItem(THEME_STORAGE_KEY);
  if (!raw) {
    return {
      preference: "system",
      palette: readLegacyPalette(),
      customColor: DEFAULT_CUSTOM_COLOR,
      fontScale: DEFAULT_FONT_SCALE_INDEX,
    };
  }

  // Legacy: plain preference string
  if (isPreference(raw)) {
    return {
      preference: raw,
      palette: readLegacyPalette(),
      customColor: DEFAULT_CUSTOM_COLOR,
      fontScale: DEFAULT_FONT_SCALE_INDEX,
    };
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      const preference = isPreference(obj.preference)
        ? obj.preference
        : "system";
      const palette = isPalette(obj.palette)
        ? obj.palette
        : readLegacyPalette();
      const customColor =
        normalizeHexColor(obj.customColor as string) ?? DEFAULT_CUSTOM_COLOR;
      return {
        preference,
        palette,
        customColor,
        fontScale: normalizeFontScale(obj.fontScale),
      };
    }
  } catch {
    // fall through
  }

  return {
    preference: "system",
    palette: readLegacyPalette(),
    customColor: DEFAULT_CUSTOM_COLOR,
    fontScale: DEFAULT_FONT_SCALE_INDEX,
  };
}

/** Persist both fields under the same `theme` key; drop legacy palette key. */
export function writeStoredAppearance(appearance: StoredAppearance): void {
  localStorage.setItem(
    THEME_STORAGE_KEY,
    JSON.stringify({
      preference: appearance.preference,
      palette: appearance.palette,
      customColor:
        normalizeHexColor(appearance.customColor ?? "") ?? DEFAULT_CUSTOM_COLOR,
      fontScale: normalizeFontScale(appearance.fontScale),
    }),
  );
  localStorage.removeItem(LEGACY_PALETTE_STORAGE_KEY);
}

/** One-shot boot read + migrate for ThemeProvider initial state. */
export function loadAppearanceOnBoot(): StoredAppearance {
  const appearance = readStoredAppearance();
  writeStoredAppearance(appearance);
  return appearance;
}
