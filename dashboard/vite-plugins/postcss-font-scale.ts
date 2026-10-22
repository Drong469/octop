import type { Declaration, Plugin } from "postcss";

/**
 * Build-time font scaling.
 *
 * Rewrites every `font-size: <n>px` declaration into
 * `calc(<n>px * var(--font-scale, 1))`, so the UI can resize text at runtime
 * by flipping one CSS variable — icons, spacing and borders keep their pixel
 * sizes. Source styles stay in px, which keeps upstream merges conflict-free.
 *
 * Escape hatch: put a `fs:fixed` comment on the line above a declaration to
 * keep it at a fixed size (badges whose height is hard-coded and the like).
 *
 * NOTE: `postcss` is not a direct dependency; the type-only import is erased
 * at build time and resolved through Vite, which always ships PostCSS.
 */

export const FONT_SCALE_CSS_VAR = "--font-scale";
const FIXED_MARKER = "fs:fixed";
const PX_VALUE = /^(\d+(?:\.\d+)?)px(\s*!\s*important)?$/i;

/** Return the scaled form of a declaration value, or null when it must stay. */
export function rewriteFontSize(value: string): string | null {
  const match = PX_VALUE.exec(value.trim());
  if (!match) return null;
  const suffix = match[2] ? " !important" : "";
  return `calc(${match[1]}px * var(${FONT_SCALE_CSS_VAR}, 1))${suffix}`;
}

/** True when the declaration is preceded by a `fs:fixed` opt-out comment. */
export function isFontSizeFixed(
  siblings: readonly SiblingNode[],
  index: number,
): boolean {
  const previous = index > 0 ? siblings[index - 1] : undefined;
  if (!previous) return false;
  // Only a directly adjacent comment opts out; a blank line breaks the link.
  return (
    previous.type === "comment" && (previous.text ?? "").includes(FIXED_MARKER)
  );
}

type SiblingNode = { type: string; text?: string };

type PluginState = { rewritten: number };

export function createFontScalePlugin(): Plugin {
  const state: PluginState = { rewritten: 0 };

  return {
    postcssPlugin: "octop-font-scale",
    Once() {
      state.rewritten = 0;
    },
    Declaration(decl: Declaration) {
      if (decl.prop.toLowerCase() !== "font-size") return;
      const siblings = (decl.parent?.nodes ?? []) as unknown as SiblingNode[];
      if (
        isFontSizeFixed(
          siblings,
          siblings.indexOf(decl as unknown as SiblingNode),
        )
      ) {
        return;
      }
      const next = rewriteFontSize(decl.value);
      if (next === null) return;
      decl.value = next;
      state.rewritten += 1;
    },
    OnceExit() {
      if (state.rewritten > 0) {
        console.log(
          `[font-scale] scaled ${state.rewritten} font-size declarations`,
        );
      }
    },
  };
}

export const fontScalePlugin: Plugin = createFontScalePlugin();
