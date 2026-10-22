import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The first-paint script cannot import TS, so it receives the ladder through a
 * build-time placeholder. This guards the two halves of that contract.
 */
describe("boot font scale script", () => {
  const html = readFileSync(
    path.resolve(__dirname, "../../index.html"),
    "utf8",
  );

  it("reads the ladder from the injected placeholder, not a local copy", () => {
    expect(html).toContain('JSON.parse("__OCTOP_FONT_SCALE_STEPS__")');
    // Only the pre-injection fallback may hard-code a ladder.
    expect(html.match(/\[\s*0\.9/g) ?? []).toHaveLength(0);
  });

  it("stays runnable before injection so tests can execute it raw", () => {
    expect(html).toContain("var FONT_SCALE_STEPS = [1];");
    expect(html).toContain("try {");
  });

  it("applies the ladder to the root element before first paint", () => {
    expect(html).toContain('"--font-scale"');
    expect(html).toContain("FONT_SCALE_STEPS[fontStep]");
  });
});
