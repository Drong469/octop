/**
 * Persist the user's key map next to the other appearance preferences.
 *
 * The stored shape carries a version so a future release can add actions or
 * change defaults without wiping what the user already customised. Until such
 * a release exists, merging already behaves that way: unknown entries are
 * dropped, new actions take their default, and unusable values fall back.
 */

import {
  ACTIONS,
  ACTION_IDS,
  actionById,
  defaultBindings,
  type ShortcutActionId,
} from "./actions";
import { isAllowedAccel } from "./rules";

export const SHORTCUT_STORAGE_KEY = "octop:shortcuts";
export const SHORTCUTS_VERSION = 2;

/**
 * Defaults that moved between versions, keyed by action.
 *
 * A stored value equal to the old default cannot be told apart from a user who
 * deliberately picked it; migrating is the right trade for a single promotion,
 * because a stale default silently keeps a shortcut the user never chose.
 */
const LEGACY_DEFAULTS: Partial<
  Record<ShortcutActionId, { from: string[]; to: string }>
> = {
  // `Esc` stopped being usable inside the composer; `Ctrl+.` turned out to be
  // taken by Microsoft Pinyin (toggle half/full-width punctuation), so the
  // action ended up on the key above Tab.
  "stop-generation": { from: ["Esc", "Ctrl+."], to: "Ctrl+`" },
};

/** Fired after the map is written so live listeners can re-read it. */
export const SHORTCUTS_CHANGED_EVENT = "octop:shortcuts-changed";

export function notifyShortcutsChanged(): void {
  window.dispatchEvent(new CustomEvent(SHORTCUTS_CHANGED_EVENT));
}

export type ShortcutConfig = {
  version: number;
  bindings: Record<ShortcutActionId, string | null>;
};

/** Accelerators that belong to read-only rows and are not free to take. */
const READ_ONLY_ACCELS: ReadonlySet<string> = new Set(
  ACTIONS.filter((action) => action.readOnly)
    .map((action) => action.defaultAccel)
    .filter((accel): accel is string => accel !== null),
);

function isUsableForEditable(value: unknown): value is string {
  if (typeof value !== "string" || value.trim() === "") return false;
  if (READ_ONLY_ACCELS.has(value)) return false;
  return isAllowedAccel(value);
}

export function createDefaultConfig(): ShortcutConfig {
  return { version: SHORTCUTS_VERSION, bindings: defaultBindings() };
}

/**
 * Resolve one stored value.
 *
 * Read-only rows are fixed: they never accept a different accelerator and can
 * never be cleared, so a hand-edited storage file cannot break `Enter`.
 */
function resolveBinding(
  id: ShortcutActionId,
  value: unknown,
  defaults: Record<ShortcutActionId, string | null>,
): string | null {
  const action = actionById(id);
  if (action.readOnly) return defaults[id];
  if (value === null) return null;
  return isUsableForEditable(value) ? value : defaults[id];
}

export function mergeConfig(raw: unknown): ShortcutConfig {
  if (!raw || typeof raw !== "object") return createDefaultConfig();

  const stored = (raw as { bindings?: unknown }).bindings;
  if (!stored || typeof stored !== "object") return createDefaultConfig();

  const defaults = defaultBindings();
  const source = stored as Record<string, unknown>;
  const bindings = {} as Record<ShortcutActionId, string | null>;

  for (const id of ACTION_IDS) {
    bindings[id] = resolveBinding(id, source[id], defaults);
  }

  migrateLegacyDefaults(bindings);

  return { version: SHORTCUTS_VERSION, bindings };
}

/** Replace defaults that moved between versions, once per stored value. */
function migrateLegacyDefaults(
  bindings: Record<ShortcutActionId, string | null>,
): void {
  for (const [id, move] of Object.entries(LEGACY_DEFAULTS)) {
    const actionId = id as ShortcutActionId;
    if (move.from.includes(bindings[actionId] ?? "")) {
      bindings[actionId] = move.to;
    }
  }
}

/** How many rows differ from the shipped defaults. */
export function countChangedBindings(
  bindings: Record<ShortcutActionId, string | null>,
): number {
  const defaults = defaultBindings();
  return ACTION_IDS.filter((id) => bindings[id] !== defaults[id]).length;
}

/** True when at least one row differs from the shipped defaults. */
export function hasCustomizations(config: ShortcutConfig): boolean {
  return countChangedBindings(config.bindings) > 0;
}

export type StorageReader = (key: string) => string | null;
export type StorageWriter = (key: string, value: string) => void;

/** Read the stored map; unreadable payloads degrade to the defaults. */
export function loadShortcutConfig(read: StorageReader): ShortcutConfig {
  const raw = read(SHORTCUT_STORAGE_KEY);
  if (!raw) return createDefaultConfig();

  try {
    return mergeConfig(JSON.parse(raw));
  } catch {
    return createDefaultConfig();
  }
}

export function saveShortcutConfig(
  write: StorageWriter,
  config: ShortcutConfig,
): void {
  write(SHORTCUT_STORAGE_KEY, JSON.stringify(config));
}

/** The browser-backed store used by the settings page. */
export function createLocalStorageStore(): {
  read: StorageReader;
  write: StorageWriter;
} {
  return {
    read: (key) => window.localStorage.getItem(key),
    write: (key, value) => window.localStorage.setItem(key, value),
  };
}
