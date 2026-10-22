import { afterEach, describe, expect, it } from "vitest";

import { DEFAULT_FONT_SCALE_INDEX } from "./appearanceStorage";
import { applyFontScaleToDocument, fontScaleValue } from "./fontScale";

afterEach(() => {
  document.documentElement.style.removeProperty("--font-scale");
});

describe("fontScaleValue", () => {
  it("maps a step index to its multiplier as a string", () => {
    expect(fontScaleValue(0)).toBe("0.9");
    expect(fontScaleValue(1)).toBe("1");
    expect(fontScaleValue(2)).toBe("1.15");
  });

  it("falls back to the default step for unusable input", () => {
    expect(fontScaleValue(Number.NaN)).toBe(fontScaleValue(DEFAULT_FONT_SCALE_INDEX));
    expect(fontScaleValue(99)).toBe("1.15");
    expect(fontScaleValue(-3)).toBe("0.9");
  });
});

describe("applyFontScaleToDocument", () => {
  it("writes the multiplier onto the root element", () => {
    applyFontScaleToDocument(2);
    expect(
      document.documentElement.style.getPropertyValue("--font-scale"),
    ).toBe("1.15");
  });

  it("clamps out-of-range indices instead of throwing", () => {
    applyFontScaleToDocument(42);
    expect(
      document.documentElement.style.getPropertyValue("--font-scale"),
    ).toBe("1.15");
  });
});
