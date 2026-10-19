import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { UNAUTHORIZED_EVENT } from "../api/request";
import { tryDesktopAutoLogin } from "../api/desktopAutoLogin";
import { isDesktopShell } from "../utils/desktopChrome";

/**
 * Route an expired session to /login through the router.
 *
 * Claiming the event (``preventDefault``) keeps ``request.ts`` from doing a
 * full-page navigation, which would abort every in-flight lazy chunk and leave
 * the user staring at a blank page.
 *
 * Desktop shells recover silently instead: the shell rewrites the secret on
 * every launch, so a 401 usually just means the token expired mid-session —
 * exchange the secret for a fresh token and stay on the page. Only when the
 * exchange fails do we fall back to the login page.
 */
export function useUnauthorizedRedirect(): void {
  const navigate = useNavigate();

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      if (!isDesktopShell()) {
        navigate("/login", { replace: true });
        return;
      }
      void (async () => {
        if (await tryDesktopAutoLogin(3_000)) return;
        navigate("/login", { replace: true });
      })();
    };
    window.addEventListener(UNAUTHORIZED_EVENT, handler);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handler);
  }, [navigate]);
}
