import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/utils/antdMessage", () => ({
  message: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

import ExpertAvatarPicker from "./ExpertAvatarPicker";
import { EXPERT_AVATAR_PRESETS } from "./expertAvatarPresets";

describe("ExpertAvatarPicker presets", () => {
  it("hides the gallery when no handler is supplied", () => {
    render(<ExpertAvatarPicker onPick={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "experts.avatarPresetDoctor" })).toBeNull();
  });

  it("renders every bundled preset and reports the picked id", async () => {
    const onSelectPreset = vi.fn();
    render(<ExpertAvatarPicker onPick={vi.fn()} onSelectPreset={onSelectPreset} />);

    for (const preset of EXPERT_AVATAR_PRESETS) {
      expect(screen.getByRole("button", { name: preset.labelKey })).toBeTruthy();
    }

    await userEvent.click(
      screen.getByRole("button", { name: "experts.avatarPresetDoctor" }),
    );
    expect(onSelectPreset).toHaveBeenCalledWith("preset-doctor");
  });

  it("reports the clicked id even for the active preset (toggle is the caller's call)", async () => {
    const onSelectPreset = vi.fn();
    render(
      <ExpertAvatarPicker
        iconName="preset-chef"
        onPick={vi.fn()}
        onSelectPreset={onSelectPreset}
      />,
    );

    const active = screen.getByRole("button", { name: "experts.avatarPresetChef" });
    expect(active.getAttribute("aria-pressed")).toBe("true");

    await userEvent.click(active);
    expect(onSelectPreset).toHaveBeenCalledWith("preset-chef");
  });

  it("ignores the preset highlight once a photo is uploaded", () => {
    render(
      <ExpertAvatarPicker
        iconUrl="/api/agents/a1/avatar"
        iconName="preset-chef"
        onPick={vi.fn()}
        onSelectPreset={vi.fn()}
      />,
    );

    const preset = screen.getByRole("button", { name: "experts.avatarPresetChef" });
    expect(preset.getAttribute("aria-pressed")).toBe("false");
  });
});
