/**
 * Which accelerators a user is allowed to bind.
 *
 * A binding must carry `Ctrl` (platform Meta is folded into `Ctrl` upstream) so
 * it can never shadow plain typing. The only exceptions are keys with no typing
 * meaning, and a reserved list that must stay available to the system itself.
 */

/** Keys that carry no typing meaning, so they may stand alone. */
const STANDALONE_KEYS = /^(Esc|F([1-9]|1[0-2]))$/;

/** A modifier can never be the key that the shortcut ends on. */
export const MODIFIER_KEYS: ReadonlySet<string> = new Set([
  "Ctrl",
  "Control",
  "Shift",
  "Alt",
  "Meta",
  "CapsLock",
]);

function mainKey(accel: string): string {
  const parts = accel.split("+");
  return parts[parts.length - 1] ?? "";
}

/** Combinations the OS, the WebView or a screen reader needs for itself. */
export const RESERVED_ACCELERATORS: ReadonlySet<string> = new Set([
  "Ctrl+C",
  "Ctrl+V",
  "Ctrl+X",
  "Ctrl+Z",
  "Ctrl+A",
  "Ctrl+S",
  "Ctrl+F",
  "Ctrl+P",
  "Ctrl+W",
  "Ctrl+F5",
  "Ctrl+Shift+I",
  "Ctrl+Shift+J",
  "F12",
  "Alt+F4",
]);

export function isAllowedAccel(accel: string): boolean {
  if (RESERVED_ACCELERATORS.has(accel)) return false;
  if (MODIFIER_KEYS.has(mainKey(accel))) return false;
  if (STANDALONE_KEYS.test(accel)) return true;
  return accel.startsWith("Ctrl+");
}
