/**
 * PresetProviderSelect — dropdown of preset providers (007 R1).
 *
 * Three click paths: unconfigured single site → onSelectPreset; multi-site
 * brand → variant drawer → onSelectPreset(variant); configured → onEditConfigured.
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ProviderPreset, ProviderRow } from "../../useProviders";
import { PresetProviderSelect } from "./PresetProviderSelect";

const preset = (over: Partial<ProviderPreset>): ProviderPreset => ({
  id: "p",
  name: "P",
  base_url: "https://api.example.com/v1",
  protocol: "openai",
  models: [],
  ...over,
});

const provider = (over: Partial<ProviderRow>): ProviderRow => ({
  id: 1,
  name: "DeepSeek",
  kind: "openai",
  base_url: "https://api.deepseek.com",
  api_key: "sk-x",
  models: [],
  note: null,
  enabled: true,
  ...over,
});

describe("PresetProviderSelect", () => {
  it("renders a trigger button", () => {
    render(
      <PresetProviderSelect
        cloudPresets={[preset({ id: "deepseek", name: "DeepSeek" })]}
        providers={[]}
        onSelectPreset={() => {}}
        onEditConfigured={() => {}}
      />,
    );
    expect(screen.getByTestId("preset-select-trigger")).toBeInTheDocument();
  });

  it("opens the panel and lists presets on click", () => {
    render(
      <PresetProviderSelect
        cloudPresets={[
          preset({ id: "deepseek", name: "DeepSeek" }),
          preset({ id: "kimi", name: "Kimi" }),
        ]}
        providers={[]}
        onSelectPreset={() => {}}
        onEditConfigured={() => {}}
      />,
    );
    fireEvent.click(screen.getByTestId("preset-select-trigger"));
    expect(screen.getByTestId("preset-panel")).toBeInTheDocument();
    expect(screen.getByText("DeepSeek")).toBeInTheDocument();
    expect(screen.getByText("Kimi")).toBeInTheDocument();
  });

  it("calls onSelectPreset for an unconfigured single-site preset", () => {
    const onSelectPreset = vi.fn();
    const deepseek = preset({ id: "deepseek", name: "DeepSeek" });
    render(
      <PresetProviderSelect
        cloudPresets={[deepseek]}
        providers={[]}
        onSelectPreset={onSelectPreset}
        onEditConfigured={() => {}}
      />,
    );
    fireEvent.click(screen.getByTestId("preset-select-trigger"));
    fireEvent.click(screen.getByText("DeepSeek"));
    expect(onSelectPreset).toHaveBeenCalledWith(deepseek);
  });

  it("marks configured presets and routes clicks to onEditConfigured", () => {
    const onEditConfigured = vi.fn();
    const deepseek = preset({ id: "deepseek", name: "DeepSeek" });
    const row = provider({ name: "DeepSeek" });
    render(
      <PresetProviderSelect
        cloudPresets={[deepseek]}
        providers={[row]}
        onSelectPreset={() => {}}
        onEditConfigured={onEditConfigured}
      />,
    );
    fireEvent.click(screen.getByTestId("preset-select-trigger"));
    expect(screen.getByTestId("preset-configured-dot")).toBeInTheDocument();
    fireEvent.click(screen.getByText("DeepSeek"));
    expect(onEditConfigured).toHaveBeenCalledWith(row);
  });

  it("opens the variant picker for a multi-site brand and selects a variant", () => {
    const onSelectPreset = vi.fn();
    const cn = preset({
      id: "kimi-cn",
      name: "Kimi",
      provider_group: "kimi",
      provider_group_name: "Kimi",
      provider_variant: "open_platform_cn",
    });
    // Overseas variants are hidden, so a brand stays multi-site only through
    // its domestic variants (standard API + coding plan).
    const plan = preset({
      id: "kimi-codingplan",
      name: "Kimi",
      provider_group: "kimi",
      provider_group_name: "Kimi",
      provider_variant: "coding_plan_cn",
    });
    render(
      <PresetProviderSelect
        cloudPresets={[cn, plan]}
        providers={[]}
        onSelectPreset={onSelectPreset}
        onEditConfigured={() => {}}
      />,
    );
    fireEvent.click(screen.getByTestId("preset-select-trigger"));
    fireEvent.click(screen.getByText("Kimi"));
    // Variant drawer lists the domestic sites by their variant labels.
    fireEvent.click(screen.getByText("China"));
    expect(onSelectPreset).toHaveBeenCalledWith(cn);
  });
});
