import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PICK_DIR_TIMEOUT_MS,
  pickDirectory,
  resetPickDirState,
  type PickDirWindow,
} from "./desktopPickDir";

type TestWindow = PickDirWindow & {
  __octopPickDir?: (token: string, path: string) => void;
};

function desktopWindow(invoke: (message: string) => void): TestWindow {
  const win = window as TestWindow;
  win._wails = { invoke };
  return win;
}

function tokenOf(message: string): string {
  const marker = "wails:event:emit:desktop:pick-dir:";
  expect(message.startsWith(marker)).toBe(true);
  return message.slice(marker.length);
}

beforeEach(() => {
  resetPickDirState();
  delete (window as TestWindow).__octopPickDir;
  delete (window as TestWindow)._wails;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("pickDirectory", () => {
  it("resolves with the path the shell reports", async () => {
    let token = "";
    const win = desktopWindow((message) => {
      token = tokenOf(message);
      queueMicrotask(() => win.__octopPickDir?.(token, "E:\\DEMO"));
    });

    await expect(pickDirectory(win)).resolves.toBe("E:\\DEMO");
  });

  it("resolves null when the user cancels", async () => {
    const win = desktopWindow((message) => {
      queueMicrotask(() => win.__octopPickDir?.(tokenOf(message), ""));
    });

    await expect(pickDirectory(win)).resolves.toBeNull();
  });

  it("gives up after the timeout", async () => {
    vi.useFakeTimers();
    const win = desktopWindow(() => undefined);

    const pending = pickDirectory(win);
    await vi.advanceTimersByTimeAsync(PICK_DIR_TIMEOUT_MS);

    await expect(pending).resolves.toBeNull();
  });

  it("is a no-op outside the desktop shell", async () => {
    const invoke = vi.fn();
    (window as TestWindow)._wails = undefined;

    await expect(pickDirectory(window as TestWindow)).resolves.toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });
});
