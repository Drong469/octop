/**
 * Decide whether the application should hand a key back to whatever has focus.
 *
 * Three situations win over a global shortcut: typing surfaces (for the keys
 * that belong to typing), embedded interactive panes, and any visible overlay.
 * Recording mode is handled by the dispatcher, before this module is consulted.
 */

/** Attribute marking a subtree whose own keyboard handling must not be stolen. */
export const BLOCKED_SURFACE_ATTR = "data-shortcut-block";

const EDITABLE_SELECTOR = "input, textarea, select, [contenteditable='true']";

/** Keys that stay with the focused field even inside a shortcut-enabled app. */
const FIELD_OWNED_KEYS: ReadonlySet<string> = new Set(["Enter", "Escape"]);

/**
 * Overlay roots antd leaves in the DOM while something is open.
 *
 * Tooltips are deliberately excluded: they follow the pointer, so including
 * them would mute every shortcut whenever the mouse rests on a button.
 *
 * These class names come from the UI library, so an antd upgrade that renames
 * them would silently stop the guard from firing — covered by the same layout
 * probe rather than by a config flag on purpose.
 */
const OVERLAY_SELECTOR = [
  ".ant-modal-wrap",
  ".ant-drawer-open",
  ".ant-popover",
  ".ant-dropdown",
  ".ant-select-dropdown",
].join(", ");

export type ShortcutKeyEvent = {
  key: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  target: EventTarget | null;
};

/** True when the event carries a modifier beyond Shift. */
function hasCommandModifier(event: ShortcutKeyEvent): boolean {
  return Boolean(event.ctrlKey || event.metaKey || event.altKey);
}

function asElement(target: EventTarget | null): Element | null {
  return target instanceof Element ? target : null;
}

export function isEditableTarget(target: EventTarget | null): boolean {
  const element = asElement(target);
  if (!element) return false;
  return element.closest(EDITABLE_SELECTOR) !== null;
}

export function isInsideBlockedSurface(target: EventTarget | null): boolean {
  const element = asElement(target);
  if (!element) return false;
  return element.closest(`[${BLOCKED_SURFACE_ATTR}]`) !== null;
}

/**
 * True when a dialog or drawer covers the app.
 *
 * Visibility comes from layout rather than from a class, because antd keeps the
 * node mounted (and briefly laid out) during open/close animations.
 */
export function hasVisibleOverlay(): boolean {
  const overlays = document.querySelectorAll(OVERLAY_SELECTOR);
  for (const overlay of overlays) {
    const box = overlay.getBoundingClientRect();
    if (box.width > 0 && box.height > 0) return true;
  }
  return false;
}

export function shouldYield(event: ShortcutKeyEvent): boolean {
  // The field owns the bare key (its own Esc closes a menu); once a command
  // modifier is held it is a shortcut, e.g. Ctrl+Escape to stop a turn.
  if (
    isEditableTarget(event.target) &&
    FIELD_OWNED_KEYS.has(event.key) &&
    !hasCommandModifier(event)
  ) {
    return true;
  }
  if (isInsideBlockedSurface(event.target)) return true;
  return hasVisibleOverlay();
}
