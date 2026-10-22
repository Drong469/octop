import { afterEach, describe, expect, it, vi } from "vitest";

import { registerCommand, runCommand } from "./registry";

const disposers: Array<() => void> = [];

function register(command: Parameters<typeof registerCommand>[0]): void {
  disposers.push(registerCommand(command));
}

afterEach(() => {
  while (disposers.length > 0) disposers.pop()?.();
});

describe("runCommand", () => {
  it("runs the handler registered for an action", () => {
    const run = vi.fn();
    register({ id: "new-chat", run });

    expect(runCommand("new-chat")).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("stays silent when the action cannot run, or when nobody registered it", () => {
    const run = vi.fn();
    register({ id: "stop-generation", run, canRun: () => false });

    expect(runCommand("stop-generation")).toBe(false);
    expect(run).not.toHaveBeenCalled();
    expect(runCommand("open-settings")).toBe(false);
  });

  it("stops running once the disposer is called", () => {
    const run = vi.fn();
    const dispose = registerCommand({ id: "toggle-sidebar", run });
    dispose();

    expect(runCommand("toggle-sidebar")).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });

  it("lets the newest registration win and keeps an old disposer harmless", () => {
    const first = vi.fn();
    const second = vi.fn();
    const disposeFirst = registerCommand({ id: "font-reset", run: first });
    register({ id: "font-reset", run: second });
    disposers.push(disposeFirst);

    disposeFirst();

    expect(runCommand("font-reset")).toBe(true);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });
});
