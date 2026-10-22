/**
 * The single keyboard entry point.
 *
 * Responsibilities, in order: let the recorder win, hand the key back when the
 * focused surface owns it, translate the event into an accelerator, and run the
 * matching command. Only a command that actually ran may swallow the event —
 * swallowing keys that do nothing would break the browser's own shortcuts.
 */

import { accelFromEvent } from "./accel";
import { actionById, type ShortcutActionId } from "./actions";
import { shouldYield } from "./guards";
import { commandWillRun, runCommand } from "./registry";

export type DispatcherOptions = {
  /** Current key map, read on every keypress so edits apply immediately. */
  getBindings: () => Partial<Record<ShortcutActionId, string | null>>;
  /** True while the settings page is capturing a new combination. */
  isRecording?: () => boolean;
};

export type Dispatcher = {
  handleKeyDown: (event: KeyboardEvent) => void;
  /** Listen on `window` in the capture phase; returns an unsubscribe. */
  attach: () => () => void;
};

function actionFor(
  accel: string,
  bindings: Partial<Record<ShortcutActionId, string | null>>,
): ShortcutActionId | null {
  for (const [id, binding] of Object.entries(bindings)) {
    if (binding !== accel) continue;
    const action = actionById(id as ShortcutActionId);
    // Read-only rows document behaviour their owner already implements (the
    // composer sends on Enter); dispatching them again would double-fire. Keep
    // scanning: a malformed map may put a read-only row before a real one.
    if (action.readOnly) continue;
    return action.id;
  }
  return null;
}

export function createDispatcher(options: DispatcherOptions): Dispatcher {
  const handleKeyDown = (event: KeyboardEvent) => {
    if (options.isRecording?.()) return;
    // An IME owns the keyboard while it is composing: Enter accepts candidates
    // and Escape cancels them, so neither may reach an action.
    if (event.isComposing) return;
    if (
      shouldYield({
        key: event.key,
        shiftKey: event.shiftKey,
        ctrlKey: event.ctrlKey,
        altKey: event.altKey,
        metaKey: event.metaKey,
        target: event.target,
      })
    ) {
      return;
    }

    const accel = accelFromEvent({
      key: event.key,
      ctrlKey: event.ctrlKey,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      metaKey: event.metaKey,
    });

    const id = actionFor(accel, options.getBindings());
    if (!id) return;
    if (!commandWillRun(id)) return;

    // Swallow first: if the handler throws, the key must not also reach the
    // WebView's own zoom or the page underneath.
    event.preventDefault();
    event.stopPropagation();

    runCommand(id);
  };

  const attach = () => {
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  };

  return { handleKeyDown, attach };
}
