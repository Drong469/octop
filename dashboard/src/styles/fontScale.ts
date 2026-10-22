import {
  DEFAULT_FONT_SCALE_INDEX,
  FONT_SCALE_STEPS,
  normalizeFontScale,
} from "./appearanceStorage";

/** CSS custom property consumed by the build-time `calc()` rewrites. */
export const FONT_SCALE_CSS_VAR = "--font-scale";

/** Resolve a step index to the multiplier written into CSS, e.g. `"1.15"`. */
export function fontScaleValue(index: number): string {
  const step = normalizeFontScale(index);
  return String(FONT_SCALE_STEPS[step] ?? FONT_SCALE_STEPS[DEFAULT_FONT_SCALE_INDEX]);
}

/** Push the multiplier onto `:root` so every scaled declaration re-resolves. */
export function applyFontScaleToDocument(index: number): void {
  document.documentElement.style.setProperty(
    FONT_SCALE_CSS_VAR,
    fontScaleValue(index),
  );
}
