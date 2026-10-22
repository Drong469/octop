import { describe, expect, it } from "vitest";

import { accelFromEvent, formatAccel } from "./accel";

describe("accelFromEvent", () => {
  it("orders modifiers and upper-cases the key", () => {
    expect(
      accelFromEvent({
        key: "n",
        ctrlKey: true,
        shiftKey: true,
        altKey: false,
        metaKey: false,
      }),
    ).toBe("Ctrl+Shift+N");
  });

  it("uses the short name for Escape", () => {
    expect(
      accelFromEvent({
        key: "Escape",
        ctrlKey: false,
        shiftKey: false,
        altKey: false,
        metaKey: false,
      }),
    ).toBe("Esc");
  });

  it("treats the shifted and unshifted forms of zoom keys as one accelerator", () => {
    const base = { ctrlKey: true, altKey: false, metaKey: false };

    expect(accelFromEvent({ ...base, key: "+", shiftKey: true })).toBe(
      "Ctrl+=",
    );
    expect(accelFromEvent({ ...base, key: "=", shiftKey: false })).toBe(
      "Ctrl+=",
    );
    expect(accelFromEvent({ ...base, key: "_", shiftKey: true })).toBe(
      "Ctrl+-",
    );
  });
});

describe("formatAccel", () => {
  it("swaps in command-key symbols on macOS and leaves Windows alone", () => {
    expect(formatAccel("Ctrl+Shift+N", "mac")).toBe("⌘+⇧+N");
    expect(formatAccel("Ctrl+Shift+N", "win")).toBe("Ctrl+Shift+N");
  });
});
