import { afterEach, describe, expect, it } from "vitest";

import { DEFAULT_FONT_SCALE_INDEX } from "./appearanceStorage";
import {
  applyFontScaleToDocument,
  fontScaleValue,
  fs,
  resolveFontScaleShortcut,
} from "./fontScale";

afterEach(() => {
  document.documentElement.style.removeProperty("--font-scale");
});

describe("fontScaleValue", () => {
  it("maps a step index to its multiplier as a string", () => {
    expect(fontScaleValue(0)).toBe("0.9");
    expect(fontScaleValue(1)).toBe("1");
    expect(fontScaleValue(4)).toBe("1.22");
  });

  it("falls back to the default step for unusable input", () => {
    expect(fontScaleValue(Number.NaN)).toBe(
      fontScaleValue(DEFAULT_FONT_SCALE_INDEX),
    );
    expect(fontScaleValue(99)).toBe("1.22");
    expect(fontScaleValue(-3)).toBe("0.9");
  });
});

describe("fs", () => {
  it("wraps an inline pixel size in the same scale ladder", () => {
    expect(fs(14)).toBe("calc(14px * var(--font-scale, 1))");
  });
});

describe("resolveFontScaleShortcut", () => {
  it("steps up on Ctrl/Cmd with +, = or numpad +", () => {
    expect(resolveFontScaleShortcut({ key: "+", ctrlKey: true })).toBe(1);
    expect(resolveFontScaleShortcut({ key: "=", ctrlKey: true })).toBe(1);
    expect(resolveFontScaleShortcut({ key: "+", metaKey: true })).toBe(1);
  });

  it("steps down on Ctrl/Cmd with - or _", () => {
    expect(resolveFontScaleShortcut({ key: "-", ctrlKey: true })).toBe(-1);
    expect(resolveFontScaleShortcut({ key: "_", ctrlKey: true })).toBe(-1);
  });

  it("ignores plain keys and other modifiers", () => {
    expect(resolveFontScaleShortcut({ key: "+" })).toBeNull();
    expect(resolveFontScaleShortcut({ key: "-" })).toBeNull();
    expect(
      resolveFontScaleShortcut({ key: "+", ctrlKey: true, altKey: true }),
    ).toBeNull();
    expect(resolveFontScaleShortcut({ key: "f", ctrlKey: true })).toBeNull();
  });
});

describe("applyFontScaleToDocument", () => {
  it("writes the multiplier onto the root element", () => {
    applyFontScaleToDocument(2);
    expect(
      document.documentElement.style.getPropertyValue("--font-scale"),
    ).toBe("1.08");
  });

  it("clamps out-of-range indices instead of throwing", () => {
    applyFontScaleToDocument(42);
    expect(
      document.documentElement.style.getPropertyValue("--font-scale"),
    ).toBe("1.22");
  });
});
