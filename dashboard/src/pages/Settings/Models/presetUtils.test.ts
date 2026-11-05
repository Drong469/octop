import { describe, expect, it } from "vitest";
import {
  groupPresets,
  isLocalProviderRow,
  isOllamaProviderRow,
  isOllamaRuntimeUrl,
  isOnnxProviderRow,
  isOverseasVariant,
  looksLikeOllamaProvider,
} from "./presetUtils";
import type { ProviderPreset } from "./useProviders";

describe("isOnnxProviderRow", () => {
  it("matches the onboard ONNX placeholder key or exact name", () => {
    expect(isOnnxProviderRow({ name: "anything", api_key: "onnx" })).toBe(true);
    expect(isOnnxProviderRow({ name: "ONNX (Local)" })).toBe(true);
    expect(isOnnxProviderRow({ name: "  ONNX (Local)  " })).toBe(true);
    expect(
      isOnnxProviderRow({ name: "My ONNX Cloud Proxy", api_key: "sk-x" }),
    ).toBe(false);
  });
});

describe("isOllamaProviderRow", () => {
  it("matches onboard identity only — not a coincidental Ollama URL", () => {
    expect(isOllamaProviderRow({ name: "anything", api_key: "ollama" })).toBe(
      true,
    );
    expect(isOllamaProviderRow({ name: "Ollama (Local)" })).toBe(true);
    expect(isOllamaProviderRow({ name: "  ollama (local)  " })).toBe(true);
    expect(
      isOllamaProviderRow({
        name: "home-ollama",
        api_key: "sk-x",
        base_url: "http://127.0.0.1:11434",
      }),
    ).toBe(false);
    expect(
      isOllamaProviderRow({
        name: "docker-ollama",
        api_key: "sk-x",
        base_url: "http://ollama:11434",
      }),
    ).toBe(false);
  });

  it("does not treat custom local OpenAI-compat providers as onboard Ollama", () => {
    expect(
      isOllamaProviderRow({
        name: "my-local-llm",
        api_key: "sk-local",
        base_url: "http://127.0.0.1:8000/v1",
      }),
    ).toBe(false);
    expect(
      isLocalProviderRow({
        name: "lm-studio",
        api_key: "lm-studio",
        base_url: "http://localhost:1234/v1",
      }),
    ).toBe(false);
    expect(
      isLocalProviderRow({
        name: "company-ollama",
        api_key: "sk-x",
        base_url: "http://192.168.1.10:11434",
      }),
    ).toBe(false);
  });
});

describe("looksLikeOllamaProvider", () => {
  it("keeps URL hints for the Ollama management UI", () => {
    expect(isOllamaRuntimeUrl("http://127.0.0.1:11434")).toBe(true);
    expect(isOllamaRuntimeUrl("http://ollama")).toBe(true);
    expect(isOllamaRuntimeUrl("http://host/qwen11434")).toBe(false);
    expect(isOllamaRuntimeUrl("https://ollama.com/v1")).toBe(false);
    expect(
      looksLikeOllamaProvider({
        name: "company-ollama",
        api_key: "sk-x",
        base_url: "http://192.168.1.10:11434",
      }),
    ).toBe(true);
    expect(
      looksLikeOllamaProvider({
        name: "my-local-llm",
        api_key: "sk-local",
        base_url: "http://127.0.0.1:8000/v1",
      }),
    ).toBe(false);
  });
});

function preset(
  id: string,
  variant: string,
  group = "zhipu",
): ProviderPreset {
  return {
    id,
    name: id,
    base_url: `https://${id}.example.com/v1`,
    protocol: "openai",
    api_key_prefix: "sk-",
    models: [],
    provider_group: group,
    provider_group_name: "Zhipu",
    variant,
    provider_variant: variant,
  } as ProviderPreset;
}

describe("isOverseasVariant", () => {
  it("flags international variants of a domestic brand", () => {
    expect(isOverseasVariant(preset("zhipu-intl", "open_platform_intl"))).toBe(true);
    expect(isOverseasVariant(preset("zhipu-intl-codingplan", "coding_plan_intl"))).toBe(true);
    expect(isOverseasVariant(preset("siliconflow-intl", "international"))).toBe(true);
  });

  it("keeps domestic variants visible", () => {
    expect(isOverseasVariant(preset("zhipu-cn", "open_platform_cn"))).toBe(false);
    expect(isOverseasVariant(preset("zhipu-cn-codingplan", "coding_plan_cn"))).toBe(false);
  });
});

describe("groupPresets", () => {
  it("drops overseas variants from a brand group", () => {
    const { grouped, ungrouped } = groupPresets([
      preset("zhipu-cn", "open_platform_cn"),
      preset("zhipu-intl", "open_platform_intl"),
      preset("zhipu-cn-codingplan", "coding_plan_cn"),
      preset("zhipu-intl-codingplan", "coding_plan_intl"),
    ]);

    expect(ungrouped).toHaveLength(0);
    expect(grouped).toHaveLength(1);
    expect(grouped[0].presets.map((p) => p.id)).toEqual([
      "zhipu-cn",
      "zhipu-cn-codingplan",
    ]);
  });

  it("falls back to a single card when only one domestic variant remains", () => {
    const { grouped, ungrouped } = groupPresets([
      preset("minimax-cn", "open_platform_cn", "minimax"),
      preset("minimax-intl", "open_platform_intl", "minimax"),
    ]);

    expect(grouped).toHaveLength(0);
    expect(ungrouped.map((p) => p.id)).toEqual(["minimax-cn"]);
  });
});
