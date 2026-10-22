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
  return String(
    FONT_SCALE_STEPS[step] ?? FONT_SCALE_STEPS[DEFAULT_FONT_SCALE_INDEX],
  );
}

/** Push the multiplier onto `:root` so every scaled declaration re-resolves. */
export function applyFontScaleToDocument(index: number): void {
  document.documentElement.style.setProperty(
    FONT_SCALE_CSS_VAR,
    fontScaleValue(index),
  );
}

/**
 * Inline-style counterpart of the build-time rewrite.
 *
 * `font-size` declared in `style={{ ... }}` never reaches PostCSS, so those
 * spots call `fs(14)` instead of a bare number to stay on the same ladder.
 */
export function fs(px: number): string {
  return `calc(${px}px * var(${FONT_SCALE_CSS_VAR}, 1))`;
}

/**
 * Map a keyboard event to a step delta: Ctrl/Cmd + `+` zooms text in,
 * Ctrl/Cmd + `-` zooms out. Returns null for anything else.
 *
 * Both `=` (unshifted key on most layouts) and `+` (shifted / numpad) count as
 * zoom-in; `_` covers the shifted form of `-` on some layouts.
 */
export function resolveFontScaleShortcut(event: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}): number | null {
  if (event.altKey) return null;
  if (!event.ctrlKey && !event.metaKey) return null;
  if (event.key === "+" || event.key === "=") return 1;
  if (event.key === "-" || event.key === "_") return -1;
  return null;
}
