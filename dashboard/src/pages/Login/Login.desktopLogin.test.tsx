import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const navigateMock = vi.fn();
vi.mock("react-router-dom", async () => {
  const actual =
    await vi.importActual<typeof import("react-router-dom")>(
      "react-router-dom",
    );
  return { ...actual, useNavigate: () => navigateMock };
});

vi.mock("../../context/ThemeContext", () => ({
  useTheme: () => ({ isDark: false }),
}));

vi.mock("../../api/modules/auth", () => ({
  authApi: {
    getAuthStatus: () => Promise.resolve({ setup_required: false }),
    getOauthStatus: () => Promise.resolve({ providers: [] }),
    getCaptcha: () => Promise.resolve({ provider: "none" }),
  },
}));

vi.mock("../../utils/locale", () => ({
  applyGuestLocale: () => Promise.resolve(),
  applyUserLocale: () => Promise.resolve(),
}));

vi.mock("./CaptchaField", () => ({
  default: () => null,
}));

let desktopShell = true;
vi.mock("../../utils/desktopChrome", () => ({
  isDesktopShell: () => desktopShell,
}));

const tryAutoLoginMock = vi.fn(() => Promise.resolve(true));
vi.mock("../../api/desktopAutoLogin", () => ({
  tryDesktopAutoLogin: (...args: unknown[]) => tryAutoLoginMock(...args),
}));

import LoginPage from "./index";

function renderPage() {
  return render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>,
  );
}

describe("Login page — desktop 'sign in with this device'", () => {
  beforeEach(() => {
    navigateMock.mockClear();
    tryAutoLoginMock.mockClear();
    desktopShell = true;
  });

  it("signs in with the shell credential instead of asking for a password", async () => {
    const view = userEvent.setup();
    renderPage();

    const button = await screen.findByTestId("login-desktop-login");
    await view.click(button);

    await waitFor(() => {
      expect(tryAutoLoginMock).toHaveBeenCalledTimes(1);
      expect(navigateMock).toHaveBeenCalledWith("/chat", { replace: true });
    });
  });

  it("stays hidden in a browser session (no shell credential to use)", async () => {
    desktopShell = false;
    renderPage();

    await screen.findByPlaceholderText(
      /login\.username|用户名或邮箱|username or email/i,
    );
    expect(screen.queryByTestId("login-desktop-login")).toBeNull();
  });
});
