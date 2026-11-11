import { describe, expect, it } from "vitest";
import {
  buildDraftModel,
  mergeFetchedModel,
  mergeFetchedModels,
} from "./modelDraft";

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

describe("mergeFetchedModels", () => {
  const qwen = {
    id: "qwen3.8-flash",
    name: "qwen3.8-flash",
    metadata: {
      context_window: 1_000_000,
      max_tokens: 131_072,
      input: ["text", "image", "video"],
      reasoning: true,
      reasoning_config: {
        supported: true,
        toggle: true,
        default_mode: "auto",
        efforts: [],
        default_effort: null,
        effort_type: "enum",
        adapter: "dashscope",
      },
    },
  };

  it("fills metadata into an entry that was pulled before it was known", () => {
    const existing = {
      id: "qwen3.8-flash",
      name: "qwen3.8-flash",
      enabled: true,
      input: ["text"],
    };

    expect(mergeFetchedModel(existing, qwen)).toEqual({
      ...existing,
      input: ["text", "image", "video"],
      context_window: 1_000_000,
      max_tokens: 131_072,
      reasoning: true,
      reasoning_config: qwen.metadata.reasoning_config,
    });
  });

  it("keeps user edits and only adds missing models", () => {
    const edited = {
      id: "qwen3.8-flash",
      name: "My Qwen",
      enabled: true,
      input: ["text", "image"],
      context_window: 32_000,
      reasoning: false,
    };

    const merged = mergeFetchedModels(
      [edited],
      [
        {
          id: "qwen3.8-flash",
          name: "qwen3.8-flash",
          metadata: qwen.metadata,
        },
        { id: "qwen3.8-max", name: "qwen3.8-max" },
      ],
    );

    expect(merged.updated).toBe(1);
    expect(merged.added).toBe(1);
    expect(merged.models[0]).toMatchObject({
      name: "My Qwen",
      input: ["text", "image"],
      context_window: 32_000,
      reasoning: false,
    });
    expect(merged.models[1]).toMatchObject({
      id: "qwen3.8-max",
      enabled: false,
      input: ["text"],
    });
  });
});
