/**
 * Mount the global keyboard dispatcher for the lifetime of the app.
 *
 * The map is re-read whenever the settings page announces a change, so a rebind
 * takes effect on the next keypress rather than on the next launch.
 */
import { useEffect, useMemo, useState } from "react";

import { createDispatcher } from "./dispatcher";
import { isShortcutRecording } from "./recording";
import {
  SHORTCUTS_CHANGED_EVENT,
  createLocalStorageStore,
  loadShortcutConfig,
  type ShortcutConfig,
} from "./storage";

export function useShortcutDispatcher(): void {
  const store = useMemo(() => createLocalStorageStore(), []);
  const [config, setConfig] = useState<ShortcutConfig>(() =>
    loadShortcutConfig(store.read),
  );

  useEffect(() => {
    const reload = () => setConfig(loadShortcutConfig(store.read));
    window.addEventListener(SHORTCUTS_CHANGED_EVENT, reload);
    return () => window.removeEventListener(SHORTCUTS_CHANGED_EVENT, reload);
  }, [store]);

  useEffect(() => {
    const dispatcher = createDispatcher({
      getBindings: () => config.bindings,
      isRecording: isShortcutRecording,
    });
    return dispatcher.attach();
  }, [config]);
}
