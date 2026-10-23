import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";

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

describe("ProfilePanel", () => {
  beforeEach(() => {
    vi.mocked(preferencesApi.get).mockReset();
    vi.mocked(preferencesApi.patch).mockReset();
    vi.mocked(authApi.updateProfile).mockReset();
  });

  it("shows the empty hint for every unset field", async () => {
    vi.mocked(preferencesApi.get).mockResolvedValue(EMPTY);

    render(<ProfilePanel />);

    expect(
      await screen.findAllByText("personalization.profile.empty"),
    ).toHaveLength(3);
  });

  it("saves a card field through the preferences API", async () => {
    vi.mocked(preferencesApi.get).mockResolvedValue(EMPTY);
    vi.mocked(preferencesApi.patch).mockResolvedValue({
      ...EMPTY,
      profile_user_name: "老张",
    });

    render(<ProfilePanel />);

    fireEvent.click(
      (await screen.findAllByText("personalization.profile.edit"))[0],
    );
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(
      within(dialog).getByPlaceholderText(
        "personalization.profile.userNamePlaceholder",
      ),
      { target: { value: "  老张  " } },
    );
    fireEvent.click(within(dialog).getByText("personalization.profile.save"));

    await waitFor(() => {
      expect(preferencesApi.patch).toHaveBeenCalledWith({
        profile_user_name: "老张",
      });
    });
  });

  it("mirrors the user name into the account display name", async () => {
    vi.mocked(preferencesApi.get).mockResolvedValue(EMPTY);
    vi.mocked(preferencesApi.patch).mockResolvedValue({
      ...EMPTY,
      profile_user_name: "孙悟空",
    });
    vi.mocked(authApi.updateProfile).mockResolvedValue({
      id: 1,
      username: "admin",
      role: "admin",
      display_name: "孙悟空",
      locale: "zh",
    });

    render(<ProfilePanel />);

    fireEvent.click(
      (await screen.findAllByText("personalization.profile.edit"))[0],
    );
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(
      within(dialog).getByPlaceholderText(
        "personalization.profile.userNamePlaceholder",
      ),
      { target: { value: "孙悟空" } },
    );
    fireEvent.click(within(dialog).getByText("personalization.profile.save"));

    await waitFor(() => {
      expect(authApi.updateProfile).toHaveBeenCalledWith("孙悟空");
    });
  });

  it("leaves the account display name alone for other fields", async () => {
    vi.mocked(preferencesApi.get).mockResolvedValue(EMPTY);
    vi.mocked(preferencesApi.patch).mockResolvedValue({
      ...EMPTY,
      profile_ai_name: "小智",
    });

    render(<ProfilePanel />);

    fireEvent.click(
      (await screen.findAllByText("personalization.profile.edit"))[1],
    );
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(
      within(dialog).getByPlaceholderText(
        "personalization.profile.aiNamePlaceholder",
      ),
      { target: { value: "小智" } },
    );
    fireEvent.click(within(dialog).getByText("personalization.profile.save"));

    await waitFor(() => {
      expect(preferencesApi.patch).toHaveBeenCalledWith({
        profile_ai_name: "小智",
      });
    });
    expect(authApi.updateProfile).not.toHaveBeenCalled();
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
    fireEvent.click(screen.getAllByText("personalization.profile.save")[0]);

    await waitFor(() => {
      expect(preferencesApi.patch).toHaveBeenCalledWith({
        profile_custom_instructions: "- 先给结论",
      });
    });
  });
});
