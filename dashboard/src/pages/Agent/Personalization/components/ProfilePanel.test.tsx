import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/utils/antdMessage", () => ({
  message: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("../../../../api/modules/preferences", () => ({
  preferencesApi: { get: vi.fn(), patch: vi.fn() },
}));

vi.mock("../../../../api/modules/auth", () => ({
  authApi: { updateProfile: vi.fn() },
}));

import { authApi } from "../../../../api/modules/auth";
import { preferencesApi } from "../../../../api/modules/preferences";
import ProfilePanel from "./ProfilePanel";

const EMPTY = {
  locale: "zh",
  remote_browser_bookmarks: [],
  preferred_model: null,
  model_reasoning: {},
  sidebar_nav: null,
  profile_ai_name: null,
  profile_user_name: null,
  profile_persona: null,
  profile_custom_instructions: null,
};

/** 保存按钮顺序：称呼 / 名字 / 人设 / 自定义指令。 */
function saveButtons() {
  return screen.getAllByRole("button", {
    name: "personalization.profile.save",
  });
}

describe("ProfilePanel", () => {
  beforeEach(() => {
    vi.mocked(preferencesApi.get).mockReset();
    vi.mocked(preferencesApi.patch).mockReset();
    vi.mocked(authApi.updateProfile).mockReset();
  });

  it("edits every field inline and keeps 保存 disabled until something changes", async () => {
    vi.mocked(preferencesApi.get).mockResolvedValue(EMPTY);

    render(<ProfilePanel />);

    // 三张身份卡片都直接给输入框，不再有「编辑」按钮与弹窗。
    expect(
      await screen.findByPlaceholderText(
        "personalization.profile.userNamePlaceholder",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText("personalization.profile.aiNamePlaceholder"),
    ).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText("personalization.profile.personaPlaceholder"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("personalization.profile.edit"),
    ).not.toBeInTheDocument();

    const buttons = saveButtons();
    expect(buttons).toHaveLength(4);
    for (const button of buttons) expect(button).toBeDisabled();
  });

  it("saves the user name inline and mirrors it into the account", async () => {
    vi.mocked(preferencesApi.get).mockResolvedValue(EMPTY);
    vi.mocked(preferencesApi.patch).mockResolvedValue({
      ...EMPTY,
      profile_user_name: "老张",
    });
    vi.mocked(authApi.updateProfile).mockResolvedValue({
      id: 1,
      username: "admin",
      role: "admin",
      display_name: "老张",
      locale: "zh",
    });

    render(<ProfilePanel />);

    fireEvent.change(
      await screen.findByPlaceholderText(
        "personalization.profile.userNamePlaceholder",
      ),
      { target: { value: "  老张  " } },
    );
    fireEvent.click(saveButtons()[0]);

    await waitFor(() => {
      expect(preferencesApi.patch).toHaveBeenCalledWith({
        profile_user_name: "老张",
      });
    });
    expect(authApi.updateProfile).toHaveBeenCalledWith("老张");
  });

  it("leaves the account display name alone for other fields", async () => {
    vi.mocked(preferencesApi.get).mockResolvedValue(EMPTY);
    vi.mocked(preferencesApi.patch).mockResolvedValue({
      ...EMPTY,
      profile_ai_name: "小智",
    });

    render(<ProfilePanel />);

    fireEvent.change(
      await screen.findByPlaceholderText(
        "personalization.profile.aiNamePlaceholder",
      ),
      { target: { value: "小智" } },
    );
    fireEvent.click(saveButtons()[1]);

    await waitFor(() => {
      expect(preferencesApi.patch).toHaveBeenCalledWith({
        profile_ai_name: "小智",
      });
    });
    expect(authApi.updateProfile).not.toHaveBeenCalled();
  });

  it("saves the persona from its inline textarea", async () => {
    vi.mocked(preferencesApi.get).mockResolvedValue(EMPTY);
    vi.mocked(preferencesApi.patch).mockResolvedValue({
      ...EMPTY,
      profile_persona: "说话简短",
    });

    render(<ProfilePanel />);

    fireEvent.change(
      await screen.findByPlaceholderText(
        "personalization.profile.personaPlaceholder",
      ),
      { target: { value: "说话简短" } },
    );
    fireEvent.click(saveButtons()[2]);

    await waitFor(() => {
      expect(preferencesApi.patch).toHaveBeenCalledWith({
        profile_persona: "说话简短",
      });
    });
  });

  it("saves the custom instructions from the textarea", async () => {
    vi.mocked(preferencesApi.get).mockResolvedValue(EMPTY);
    vi.mocked(preferencesApi.patch).mockResolvedValue({
      ...EMPTY,
      profile_custom_instructions: "- 先给结论",
    });

    render(<ProfilePanel />);

    fireEvent.change(
      await screen.findByPlaceholderText(
        "personalization.profile.customPlaceholder",
      ),
      { target: { value: "- 先给结论" } },
    );
    fireEvent.click(saveButtons()[3]);

    await waitFor(() => {
      expect(preferencesApi.patch).toHaveBeenCalledWith({
        profile_custom_instructions: "- 先给结论",
      });
    });
  });
});
