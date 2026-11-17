import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "zh" },
  }),
}));

const navigateMock = vi.fn();
vi.mock("react-router-dom", () => ({
  useNavigate: () => navigateMock,
}));

vi.mock("./ThemeSwitcher", () => ({ default: () => null }));
vi.mock("./CurrentVersionBadge", () => ({ default: () => null }));

vi.mock("../pages/Admin/Users/ProfileAvatar", () => ({
  ProfileAvatar: () => <span data-testid="profile-avatar" />,
}));

import AvatarDropdown from "./AvatarDropdown";

const user = {
  id: 1,
  username: "ada",
  role: "user",
  display_name: "Ada",
  locale: "zh",
};

describe("AvatarDropdown menu (008)", () => {
  beforeEach(() => {
    navigateMock.mockClear();
  });

  it("shows identity in the menu header", async () => {
    const view = userEvent.setup();
    render(<AvatarDropdown user={user} placement="sidebar" />);
    await view.click(screen.getByRole("button", { name: /Ada/ }));

    expect(screen.getByText("@ada")).toBeInTheDocument();
    expect(screen.queryByText("account.roleUser")).toBeNull();
    expect(screen.queryByText("account.roleAdmin")).toBeNull();
  });

  it("opens the settings center instead of the old account drawer", async () => {
    const view = userEvent.setup();
    render(<AvatarDropdown user={user} placement="sidebar" />);
    await view.click(screen.getByRole("button", { name: /Ada/ }));

    // The retired "personal settings" drawer entry is gone.
    expect(
      screen.queryByRole("button", { name: "account.settings" }),
    ).toBeNull();

    await view.click(
      screen.getByRole("button", { name: "settingsCenter.title" }),
    );
    // Regular users land on the account page (first "any" item).
    expect(navigateMock).toHaveBeenCalledWith("/settings/account");
    expect(document.querySelector(".ant-drawer-content")).toBeNull();
  });

  it("hides change-password and sign-out for single-account installs", async () => {
    const view = userEvent.setup();
    render(<AvatarDropdown user={user} placement="sidebar" />);
    await view.click(screen.getByRole("button", { name: /Ada/ }));

    // The password is generated at install time and the session is restored
    // automatically, so neither entry may be offered — pressing "sign out"
    // would lock the user out of a credential nobody knows.
    expect(
      screen.queryByRole("button", { name: "account.changePassword" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "auth.logout" })).toBeNull();
    expect(document.querySelector(".ant-drawer-content")).toBeNull();
  });
});
