/**
 * The fixed catalogue of keyboard actions.
 *
 * Order matters: it is the order the settings page renders, with editable
 * actions first and read-only ones last. Labels are added by the page that
 * renders them, so this module stays free of UI concerns.
 */

export type ShortcutActionId =
  | "open-settings"
  | "new-chat"
  | "toggle-sidebar"
  | "font-increase"
  | "font-decrease"
  | "font-reset"
  | "stop-generation"
  | "send-message"
  | "newline";

export type ActionDefinition = {
  id: ShortcutActionId;
  /** Default accelerator, or null when the action ships unbound. */
  defaultAccel: string | null;
  /** Read-only rows are shown for reference and cannot be rebound. */
  readOnly: boolean;
};

export const ACTIONS: readonly ActionDefinition[] = [
  { id: "open-settings", defaultAccel: "Ctrl+,", readOnly: false },
  { id: "new-chat", defaultAccel: "Ctrl+N", readOnly: false },
  { id: "toggle-sidebar", defaultAccel: "Ctrl+B", readOnly: false },
  { id: "font-increase", defaultAccel: "Ctrl+=", readOnly: false },
  { id: "font-decrease", defaultAccel: "Ctrl+-", readOnly: false },
  { id: "font-reset", defaultAccel: "Ctrl+0", readOnly: false },
  { id: "stop-generation", defaultAccel: "Ctrl+`", readOnly: false },
  { id: "send-message", defaultAccel: "Enter", readOnly: true },
  { id: "newline", defaultAccel: "Shift+Enter", readOnly: true },
] as const;

export const ACTION_IDS: readonly ShortcutActionId[] = ACTIONS.map(
  (action) => action.id,
);

export function actionById(id: ShortcutActionId): ActionDefinition {
  const found = ACTIONS.find((action) => action.id === id);
  if (!found) throw new Error(`unknown shortcut action: ${id}`);
  return found;
}

export function defaultBindings(): Record<ShortcutActionId, string | null> {
  const entries = ACTIONS.map((action) => [action.id, action.defaultAccel]);
  return Object.fromEntries(entries) as Record<ShortcutActionId, string | null>;
}
