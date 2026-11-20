import { describe, expect, it } from "vitest";

import {
  DEFAULT_EXPERT_AVATAR_PRESET,
  EXPERT_AVATAR_PRESETS,
  defaultPresetForSource,
  expertAvatarPreset,
  hasExpertPortrait,
} from "./expertAvatarPresets";

describe("hasExpertPortrait", () => {
  it("is true for an uploaded/remote photo", () => {
    expect(hasExpertPortrait("/api/agents/a1/avatar", null)).toBe(true);
    expect(hasExpertPortrait(" /experts/avatars/default.svg ", "home")).toBe(true);
  });

  it("is true for a bundled preset without any photo", () => {
    expect(hasExpertPortrait(null, DEFAULT_EXPERT_AVATAR_PRESET)).toBe(true);
  });

  it("is false for a plain Lucide glyph or an empty icon", () => {
    expect(hasExpertPortrait(null, "home")).toBe(false);
    expect(hasExpertPortrait("", null)).toBe(false);
    expect(hasExpertPortrait(undefined, undefined)).toBe(false);
  });
});

describe("defaultPresetForSource", () => {
  it("only the blank template starts on the bundled default portrait", () => {
    expect(defaultPresetForSource({ expert: { id: "default" } })).toBe(
      DEFAULT_EXPERT_AVATAR_PRESET,
    );
    expect(defaultPresetForSource({ expert: { id: "ai-coding-coach" } })).toBeNull();
    expect(defaultPresetForSource(null)).toBeNull();
  });

  it("keeps the default in sync with the first gallery entry", () => {
    expect(DEFAULT_EXPERT_AVATAR_PRESET).toBe(EXPERT_AVATAR_PRESETS[0].id);
    expect(expertAvatarPreset(DEFAULT_EXPERT_AVATAR_PRESET)).not.toBeNull();
  });
});
