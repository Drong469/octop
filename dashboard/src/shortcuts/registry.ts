/**
 * The command layer: actions register their handler where they live, and the
 * dispatcher only knows ids. Keeping this indirection means pages never have to
 * teach the global keyboard handler about themselves.
 */

import type { ShortcutActionId } from "./actions";

export type ShortcutCommand = {
  id: ShortcutActionId;
  run: () => void;
  /** Return false when the action has nothing to do right now. */
  canRun?: () => boolean;
};

const handlers = new Map<ShortcutActionId, ShortcutCommand>();

/** Register a handler; the returned function removes it again. */
export function registerCommand(command: ShortcutCommand): () => void {
  handlers.set(command.id, command);
  return () => {
    if (handlers.get(command.id) === command) handlers.delete(command.id);
  };
}

/**
 * Run the handler for `id`.
 *
 * Returns false when nothing happened — either no page registered the action or
 * the action itself reports it cannot run here. Callers stay silent in that
 * case: a shortcut that does not apply is not an error.
 */
export function runCommand(id: ShortcutActionId): boolean {
  const command = handlers.get(id);
  if (!command) return false;
  if (command.canRun && !command.canRun()) return false;
  command.run();
  return true;
}
