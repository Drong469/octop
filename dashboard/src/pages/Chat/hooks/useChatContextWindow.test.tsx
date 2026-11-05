import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ResolvedModel } from "../../../api/types";
import { useChatContextWindow } from "./useChatContextWindow";

function model(overrides: Partial<ResolvedModel>): ResolvedModel {
  return {
    provider_id: 1,
    provider_name: "p",
    provider_kind: "openai",
    model: "m",
    name: "m",
    ...overrides,
  } as ResolvedModel;
}

describe("useChatContextWindow fallbacks", () => {
  it("uses 200k when an online model has no context window", () => {
    const models = [model({ model: "deepseek-v5" })];
    const { result } = renderHook(() =>
      useChatContextWindow([], null, "p/deepseek-v5", models, null, null, null),
    );
    expect(result.current.contextMaxTokens).toBe(200_000);
  });

  it("keeps 128k for onboard local runtimes", () => {
    const models = [model({ model: "qwen3:8b", provider_kind: "ollama", local_runtime: true })];
    const { result } = renderHook(() =>
      useChatContextWindow([], null, "p/qwen3:8b", models, null, null, null),
    );
    expect(result.current.contextMaxTokens).toBe(128_000);
  });

  it("still lets the agent cap win over the fallback", () => {
    const models = [model({ model: "deepseek-v5" })];
    const { result } = renderHook(() =>
      useChatContextWindow([], null, "p/deepseek-v5", models, null, null, {
        max_input_length: 32_000,
      }),
    );
    expect(result.current.contextMaxTokens).toBe(32_000);
  });
});
