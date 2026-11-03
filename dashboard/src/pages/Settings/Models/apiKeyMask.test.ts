import { describe, expect, it } from "vitest";
import {
  containsMask,
  maskApiKey,
  maskApiKeyFullLength,
} from "./apiKeyMask";

describe("maskApiKey", () => {
  it("returns null for empty input", () => {
    expect(maskApiKey(null)).toBeNull();
    expect(maskApiKey(undefined)).toBeNull();
    expect(maskApiKey("")).toBeNull();
  });

  it("fully masks short keys", () => {
    expect(maskApiKey("sk-123")).toBe("••••••");
    expect(maskApiKey("1234567890")).toBe("••••••••••");
  });

  it("keeps first and last four characters for long keys", () => {
    expect(maskApiKey("sk-abcdefghijklmnop-454a")).toBe("sk-a••••••454a");
  });
});

describe("maskApiKeyFullLength", () => {
  it("pads the mask to the real key length", () => {
    const key = "sk-abcdefghijklmnop-454a";
    const masked = maskApiKeyFullLength(key);
    expect(masked).toBe(`sk-a${"•".repeat(16)}454a`);
    expect(masked).toHaveLength(key.length);
  });

  it("fully masks short keys and keeps null for empty", () => {
    expect(maskApiKeyFullLength("sk-123")).toBe("••••••");
    expect(maskApiKeyFullLength("")).toBeNull();
    expect(maskApiKeyFullLength(null)).toBeNull();
  });
});

describe("containsMask", () => {
  it("detects leftover mask characters", () => {
    expect(containsMask("sk-a••••••454a")).toBe(true);
    expect(containsMask("sk-real-key")).toBe(false);
    expect(containsMask("")).toBe(false);
    expect(containsMask(undefined)).toBe(false);
  });
});
