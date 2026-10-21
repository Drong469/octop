import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchMock = vi.fn();
const isDesktopShellMock = vi.fn(() => true);

vi.mock("./config", () => ({
  getApiUrl: (path: string) => `/api${path}`,
}));

vi.mock("../utils/desktopChrome", () => ({
  isDesktopShell: () => isDesktopShellMock(),
}));

import {
  DESKTOP_SECRET_KEY,
  tryDesktopAutoLogin,
} from "./desktopAutoLogin";

describe("desktop auto-login", () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    sessionStorage.clear();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    isDesktopShellMock.mockReturnValue(true);
  });

  it("is a no-op outside the desktop shell (no polling, no fetch)", async () => {
    isDesktopShellMock.mockReturnValue(false);
    const ok = await tryDesktopAutoLogin(50);
    expect(ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falls back to an existing token when no secret arrives", async () => {
    localStorage.setItem("auth_token", "existing");
    const ok = await tryDesktopAutoLogin(50);
    expect(ok).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("prefers a fresh exchange over a leftover token (expiry safety)", async () => {
    localStorage.setItem("auth_token", "stale");
    localStorage.setItem(DESKTOP_SECRET_KEY, "shell-secret");
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ access_token: "fresh-jwt" }), { status: 200 }),
    );
    const ok = await tryDesktopAutoLogin(50);
    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("auth_token")).toBe("fresh-jwt");
    // The secret is deliberately kept so the login page can re-exchange it.
    expect(localStorage.getItem(DESKTOP_SECRET_KEY)).toBe("shell-secret");
  });

  it("exchanges the shell secret for a JWT and keeps it for re-login", async () => {
    localStorage.setItem(DESKTOP_SECRET_KEY, "shell-secret");
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ access_token: "jwt-1" }), { status: 200 }),
    );
    const ok = await tryDesktopAutoLogin(50);
    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/desktop-token", {
      method: "POST",
      headers: { "X-Desktop-Secret": "shell-secret" },
    });
    expect(localStorage.getItem("auth_token")).toBe("jwt-1");
    expect(localStorage.getItem(DESKTOP_SECRET_KEY)).toBe("shell-secret");
  });

  it("returns false when the backend rejects the secret", async () => {
    localStorage.setItem(DESKTOP_SECRET_KEY, "bad-secret");
    fetchMock.mockResolvedValue(new Response("denied", { status: 403 }));
    const ok = await tryDesktopAutoLogin(50);
    expect(ok).toBe(false);
    expect(localStorage.getItem("auth_token")).toBeNull();
  });

  it("returns false when the exchange throws (network error)", async () => {
    localStorage.setItem(DESKTOP_SECRET_KEY, "shell-secret");
    fetchMock.mockRejectedValue(new Error("offline"));
    const ok = await tryDesktopAutoLogin(50);
    expect(ok).toBe(false);
  });

  it("gives up when the secret never appears", async () => {
    const ok = await tryDesktopAutoLogin(10);
    expect(ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
