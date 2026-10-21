/**
 * Desktop single-user auto-login: exchange the shell-injected secret for a JWT.
 *
 * The Wails shell writes the one-shot secret to
 * ``localStorage["octop:desktop-secret"]`` (retried for ~8s after page load).
 * We poll briefly for it, swap it at ``POST /api/auth/desktop-token``,
 * persist the JWT like a remembered login, then delete the secret.
 * Outside the desktop shell this is a no-op.
 */

import { getApiUrl } from "./config";
import { getAuthToken, setAuthToken } from "./request";
import { isDesktopShell } from "../utils/desktopChrome";

export const DESKTOP_SECRET_KEY = "octop:desktop-secret";
const POLL_INTERVAL_MS = 250;
const POLL_TIMEOUT_MS = 12_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Attempt secret-gated auto-login. Returns true when a token is available
 * afterwards (pre-existing or freshly issued). Never throws — failure means
 * the caller falls back to the regular login page.
 */
export async function tryDesktopAutoLogin(
  timeoutMs: number = POLL_TIMEOUT_MS,
): Promise<boolean> {
  if (!isDesktopShell()) return false;

  // A token left over from a previous run may already be expired (24h TTL) —
  // that must not lock the user out, since the password is random and unknown.
  // The shell rewrites the secret on every launch, so always prefer a fresh
  // exchange; when no secret arrives in time, fall back to the existing token
  // and let the caller's /auth/me validation decide.
  const hasToken = Boolean(getAuthToken());
  const deadline = Date.now() + (hasToken ? Math.min(timeoutMs, 3_000) : timeoutMs);
  let secret = "";
  while (Date.now() < deadline) {
    secret = localStorage.getItem(DESKTOP_SECRET_KEY) || "";
    if (secret) break;
    await sleep(POLL_INTERVAL_MS);
  }
  if (!secret) return hasToken;

  try {
    const response = await fetch(getApiUrl("/auth/desktop-token"), {
      method: "POST",
      headers: { "X-Desktop-Secret": secret },
    });
    if (!response.ok) return false;
    const body = (await response.json()) as { access_token?: string };
    if (!body.access_token) return false;
    setAuthToken(body.access_token, true);
    // Keep the secret in place: the login page offers a "sign in with this
    // device" button, and re-running this exchange is the only way back in
    // without a password (the password is generated and never shown). The
    // shell rewrites the secret on every launch, so it is short-lived anyway.
    return true;
  } catch {
    return false;
  }
}
