/**
 * Accelerator helpers: turn a keyboard event into the canonical
 * `Ctrl+Shift+N` form used for storage, comparison and display.
 *
 * `Meta` is folded into `Ctrl` so one configuration works on every platform.
 */

export type AccelEvent = {
  key: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
};

const MODIFIER_ORDER = ["Ctrl", "Shift", "Alt"] as const;

/** Event key names folded onto one canonical name. */
const KEY_ALIASES: Record<string, string> = {
  Escape: "Esc",
  "+": "=",
  _: "-",
};

function normalizeKey(key: string): string {
  const alias = KEY_ALIASES[key];
  if (alias) return alias;
  return key.length === 1 ? key.toUpperCase() : key;
}

export function accelFromEvent(event: AccelEvent): string {
  const parts: string[] = [];

  // Shift is part of how the user reaches `+` / `_`; folding it into the key
  // keeps a single accelerator for "zoom in" and "zoom out" on every layout.
  const shiftIsImpliedByKey = event.key === "+" || event.key === "_";

  if (event.ctrlKey || event.metaKey) parts.push(MODIFIER_ORDER[0]);
  if (event.shiftKey && !shiftIsImpliedByKey) parts.push(MODIFIER_ORDER[1]);
  if (event.altKey) parts.push(MODIFIER_ORDER[2]);

  parts.push(normalizeKey(event.key));

  return parts.join("+");
}

/** Key names as the settings page renders them, one cap per entry. */
const DISPLAY_KEYS: Record<string, string> = {
  // Stored as `=` so both the main-row and numpad plus keys match; users think
  // of it as `+`, so that is what the caps show.
  "=": "+",
};

/** Split an accelerator into the caps a row should render. */
export function displayKeys(accel: string): string[] {
  return accel.split("+").map((part) => DISPLAY_KEYS[part] ?? part);
}
