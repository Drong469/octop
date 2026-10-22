import { describe, expect, it } from "vitest";

import { isAllowedAccel } from "./rules";

describe("isAllowedAccel", () => {
  it("rejects a bare letter because it would swallow typing", () => {
    expect(isAllowedAccel("N")).toBe(false);
    expect(isAllowedAccel("Shift+N")).toBe(false);
    expect(isAllowedAccel("Alt+N")).toBe(false);
  });

  it("allows Esc and F1-F11 without a modifier", () => {
    expect(isAllowedAccel("Esc")).toBe(true);
    expect(isAllowedAccel("F1")).toBe(true);
    expect(isAllowedAccel("F11")).toBe(true);
  });

  it("rejects keys the system or browser already owns", () => {
    expect(isAllowedAccel("Ctrl+W")).toBe(false);
    expect(isAllowedAccel("Ctrl+Shift+I")).toBe(false);
    expect(isAllowedAccel("F12")).toBe(false);
    expect(isAllowedAccel("Alt+F4")).toBe(false);
  });

  it("rejects a modifier pressed on its own as the main key", () => {
    expect(isAllowedAccel("Ctrl+Control")).toBe(false);
    expect(isAllowedAccel("Ctrl+Shift+Shift")).toBe(false);
  });
});
