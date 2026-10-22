import { describe, expect, it } from "vitest";

import { isFontSizeFixed, rewriteFontSize } from "../../vite-plugins/postcss-font-scale";

describe("rewriteFontSize", () => {
  it("scales a plain pixel value through the CSS variable", () => {
    expect(rewriteFontSize("12px")).toBe("calc(12px * var(--font-scale, 1))");
  });

  it("keeps fractional pixel values intact", () => {
    expect(rewriteFontSize("11.5px")).toBe("calc(11.5px * var(--font-scale, 1))");
  });

  it("preserves !important", () => {
    expect(rewriteFontSize("12px !important")).toBe(
      "calc(12px * var(--font-scale, 1)) !important",
    );
  });

  it("ignores relative units", () => {
    expect(rewriteFontSize("1.2em")).toBeNull();
    expect(rewriteFontSize("80%")).toBeNull();
  });

  it("is idempotent: an already scaled value is left alone", () => {
    expect(rewriteFontSize("calc(12px * var(--font-scale, 1))")).toBeNull();
  });
});

describe("isFontSizeFixed", () => {
  const declaration = { type: "decl" };

  it("opts out when the previous sibling is a fs:fixed comment", () => {
    const siblings = [{ type: "comment", text: "fs:fixed" }, declaration];
    expect(isFontSizeFixed(siblings, 1)).toBe(true);
  });

  it("does not opt out for unrelated comments or a missing predecessor", () => {
    expect(
      isFontSizeFixed([{ type: "comment", text: "row" }, declaration], 1),
    ).toBe(false);
    expect(isFontSizeFixed([declaration], 0)).toBe(false);
  });
});
