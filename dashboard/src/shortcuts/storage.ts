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
export const SHORTCUTS_VERSION = 1;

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

  return { version: SHORTCUTS_VERSION, bindings };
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
