import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { defaultBindings } from "./actions";
import { setShortcutRecording } from "./recording";
import { registerCommand } from "./registry";
import {
  SHORTCUT_STORAGE_KEY,
  createDefaultConfig,
  notifyShortcutsChanged,
} from "./storage";
import { useShortcutDispatcher } from "./useShortcutDispatcher";

const disposers: Array<() => void> = [];

function press(init: KeyboardEventInit): void {
  act(() => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        ...init,
      }),
    );
  });
}

afterEach(() => {
  while (disposers.length > 0) disposers.pop()?.();
  setShortcutRecording(false);
  window.localStorage.clear();
  document.body.innerHTML = "";
});

describe("useShortcutDispatcher", () => {
  it("drives registered commands from the stored map", () => {
    const run = vi.fn();
    disposers.push(registerCommand({ id: "new-chat", run }));

    renderHook(() => useShortcutDispatcher());
    press({ key: "n", ctrlKey: true });

    expect(run).toHaveBeenCalledTimes(1);
  });

  it("picks up a rebind without remounting", () => {
    const run = vi.fn();
    disposers.push(registerCommand({ id: "new-chat", run }));

    renderHook(() => useShortcutDispatcher());

    const config = createDefaultConfig();
    config.bindings["new-chat"] = "Ctrl+Shift+N";
    window.localStorage.setItem("octop:shortcuts", JSON.stringify(config));
    act(() => notifyShortcutsChanged());

    press({ key: "n", ctrlKey: true });
    expect(run).not.toHaveBeenCalled();

    press({ key: "n", ctrlKey: true, shiftKey: true });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("stays out of the way while a shortcut is being recorded", () => {
    const run = vi.fn();
    disposers.push(registerCommand({ id: "new-chat", run }));

    renderHook(() => useShortcutDispatcher());
    act(() => setShortcutRecording(true));

    press({ key: "n", ctrlKey: true });
    expect(run).not.toHaveBeenCalled();
  });

  it("uses the default map when storage holds nothing", () => {
    expect(window.localStorage.getItem(SHORTCUT_STORAGE_KEY)).toBeNull();

    const run = vi.fn();
    disposers.push(registerCommand({ id: "font-reset", run }));

    renderHook(() => useShortcutDispatcher());
    press({ key: "0", ctrlKey: true });

    expect(run).toHaveBeenCalledTimes(1);
    // Guard against a stray import of defaultBindings mocking the real read.
    expect(defaultBindings()["font-reset"]).toBe("Ctrl+0");
  });
});
