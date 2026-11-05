import { describe, expect, it } from "vitest";
import { buildDraftModel } from "./modelDraft";

describe("buildDraftModel", () => {
  it("carries vendored metadata into a disabled draft entry", () => {
    const model = buildDraftModel({
      id: "deepseek-flash",
      name: "deepseek-flash",
      metadata: {
        context_window: 1000000,
        max_tokens: 384000,
        input: ["text", "image"],
        reasoning: true,
        reasoning_config: {
          supported: true,
          toggle: true,
          default_mode: "enabled",
          efforts: ["low", "high", "max"],
          default_effort: "high",
          effort_type: "enum",
          adapter: "thinking",
        },
      },
    });

    expect(model).toEqual({
      id: "deepseek-flash",
      name: "deepseek-flash",
      enabled: false,
      input: ["text", "image"],
      context_window: 1000000,
      max_tokens: 384000,
      reasoning: true,
      reasoning_config: {
        supported: true,
        toggle: true,
        default_mode: "enabled",
        efforts: ["low", "high", "max"],
        default_effort: "high",
        effort_type: "enum",
        adapter: "thinking",
      },
    });
  });

  it("falls back to a plain text-only disabled entry without metadata", () => {
    const model = buildDraftModel({ id: "deepseek-v5", name: "deepseek-v5" });

    expect(model).toEqual({
      id: "deepseek-v5",
      name: "deepseek-v5",
      enabled: false,
      input: ["text"],
      thinking: null,
    });
  });
});
