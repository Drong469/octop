import { afterEach, describe, expect, it, vi } from "vitest";

import { defaultBindings } from "./actions";
import { createDispatcher } from "./dispatcher";
import { registerCommand } from "./registry";

const disposers: Array<() => void> = [];

function dispatcher(bindings = defaultBindings()) {
  return createDispatcher({ getBindings: () => bindings });
}

function keydown(init: KeyboardEventInit): KeyboardEvent {
  return new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    ...init,
  });
}

afterEach(() => {
  while (disposers.length > 0) disposers.pop()?.();
  document.body.innerHTML = "";
});

describe("dispatcher", () => {
  it("runs the bound action and swallows the key event", () => {
    const run = vi.fn();
    disposers.push(registerCommand({ id: "new-chat", run }));

    const event = keydown({ key: "n", ctrlKey: true });
    dispatcher().handleKeyDown(event);

    expect(run).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it("ignores keys pressed while an IME composition is active", () => {
    const run = vi.fn();
    disposers.push(registerCommand({ id: "stop-generation", run }));

    const event = keydown({ key: "Escape", isComposing: true });
    dispatcher().handleKeyDown(event);

    expect(run).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it("never fires read-only actions, even when something registered them", () => {
    const run = vi.fn();
    disposers.push(registerCommand({ id: "send-message", run }));

    const event = keydown({ key: "Enter" });
    dispatcher().handleKeyDown(event);

    expect(run).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it("never swallows a key it did not act on", () => {
    // Recording mode wins over everything, including a bound action.
    const recordingRun = vi.fn();
    disposers.push(registerCommand({ id: "new-chat", run: recordingRun }));
    const recording = keydown({ key: "n", ctrlKey: true });
    createDispatcher({
      getBindings: defaultBindings,
      isRecording: () => true,
    }).handleKeyDown(recording);
    expect(recordingRun).not.toHaveBeenCalled();
    expect(recording.defaultPrevented).toBe(false);

    // The action itself declines to run.
    const decliningRun = vi.fn();
    disposers.push(
      registerCommand({
        id: "stop-generation",
        run: decliningRun,
        canRun: () => false,
      }),
    );
    const declining = keydown({ key: "Escape" });
    dispatcher().handleKeyDown(declining);
    expect(declining.defaultPrevented).toBe(false);
    expect(decliningRun).not.toHaveBeenCalled();

    // A focused field owns the bare key.
    const field = document.createElement("textarea");
    document.body.appendChild(field);
    const inField = keydown({ key: "Escape" });
    Object.defineProperty(inField, "target", { value: field });
    dispatcher().handleKeyDown(inField);
    expect(inField.defaultPrevented).toBe(false);

    // Nothing is bound to this combination.
    const unbound = keydown({ key: "n", ctrlKey: true, shiftKey: true });
    dispatcher().handleKeyDown(unbound);
    expect(unbound.defaultPrevented).toBe(false);
  });

  it("fires a modified key from inside a focused composer", () => {
    const run = vi.fn();
    disposers.push(registerCommand({ id: "new-chat", run }));

    const field = document.createElement("textarea");
    document.body.appendChild(field);
    const event = keydown({ key: "n", ctrlKey: true });
    Object.defineProperty(event, "target", { value: field });
    dispatcher().handleKeyDown(event);

    expect(run).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it("swallows the key before running, so a failing handler cannot leak it", () => {
    disposers.push(
      registerCommand({
        id: "new-chat",
        run: () => {
          throw new Error("boom");
        },
      }),
    );

    const event = keydown({ key: "n", ctrlKey: true });

    expect(() => dispatcher().handleKeyDown(event)).toThrow("boom");
    expect(event.defaultPrevented).toBe(true);
  });

  it("listens once even when attach runs twice, and stops after detach", () => {
    const run = vi.fn();
    disposers.push(registerCommand({ id: "new-chat", run }));

    const instance = dispatcher();
    const detachFirst = instance.attach();
    const detachSecond = instance.attach();

    const press = () =>
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "n",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );

    press();
    expect(run).toHaveBeenCalledTimes(1);

    detachSecond();
    detachFirst();
    press();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("keeps looking past a read-only row that shares the accelerator", () => {
    const run = vi.fn();
    disposers.push(registerCommand({ id: "new-chat", run }));

    const bindings = { "send-message": "Enter", "new-chat": "Enter" } as const;
    const event = keydown({ key: "Enter" });
    createDispatcher({ getBindings: () => ({ ...bindings }) }).handleKeyDown(
      event,
    );

    expect(run).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });
});
