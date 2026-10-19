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

vi.mock("../hooks/useUserRole", () => ({
  useUserRole: () => "user",
}));

vi.mock("../hooks/useIsMobile", () => ({
  useIsMobile: () => false,
}));

vi.mock("../api/modules/auth", () => ({
  authApi: {
    changePassword: vi.fn(),
    logout: vi.fn(),
  },
}));

vi.mock("./ThemeSwitcher", () => ({ default: () => null }));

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
    expect(screen.getByText("account.roleUser")).toBeInTheDocument();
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

  it("keeps the change-password drawer with footer actions", async () => {
    const view = userEvent.setup();
    render(<AvatarDropdown user={user} placement="sidebar" />);
    await view.click(screen.getByRole("button", { name: /Ada/ }));

    const menuItems = screen.getAllByRole("button", {
      name: "account.changePassword",
    });
    await view.click(menuItems[0]);

    const cancel = await screen.findByRole("button", { name: "common.cancel" });
    const submit = screen.getByRole("button", {
      name: "account.changePassword",
    });
    expect(cancel.closest(".ant-drawer-footer")).toContainElement(submit);
    expect(document.querySelector(".ant-drawer-right")).toBeTruthy();
    expect(document.querySelector(".ant-modal")).toBeNull();
  });
});
