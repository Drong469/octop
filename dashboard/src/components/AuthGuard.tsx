import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Spin } from "antd";
import { clearAuthToken, getAuthToken } from "../api/request";
import { tryDesktopAutoLogin } from "../api/desktopAutoLogin";
import { authApi, type OctopUser } from "../api/modules/auth";
import { applyUserLocale } from "../utils/locale";
import { isNetworkFetchError } from "../utils/networkError";
import { CurrentUserProvider } from "../hooks/useCurrentUser";
import BootOfflinePanel from "./BootOfflinePanel";

interface AuthGuardProps {
  children: React.ReactNode;
}

/**
 * Gate every protected route on (a) the initial admin existing and
 * (b) a valid JWT in localStorage. Octop always requires auth — there is
 * no "password protection disabled" mode like finnie had.
 *
 * Always wait for ``/api/setup/status`` (and ``/auth/me`` when a token
 * exists) before mounting children. Optimistic shell render with a stale
 * token would fire ``/api/agents`` / capabilities / update probes and get
 * 503'd by setup lockdown on first boot.
 *
 * When unauthenticated we must NOT render children: MainLayout / AgentProvider
 * would fire authenticated APIs, trip the 401 interceptor, and race the
 * navigate back to ``/login``.
 *
 * When the backend is unreachable (offline / Failed to fetch), show an
 * explicit offline panel with Retry instead of mounting a blank shell.
 *
 * Auth is checked on mount and on explicit offline retry only. Do not put
 * ``navigate`` in the effect deps: under ``BrowserRouter``, React Router's
 * navigate identity changes with the location, which would re-run the gate
 * on every sidebar click and flash a full-page spinner.
 */
export default function AuthGuard({ children }: AuthGuardProps) {
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  const [checking, setChecking] = useState(true);
  const [authed, setAuthed] = useState(false);
  const [user, setUser] = useState<OctopUser | null>(null);
  const [offline, setOffline] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const check = async () => {
      setOffline(false);
      try {
        const status = await authApi.getAuthStatus();

        // No admin yet → push to setup wizard; drop any leftover JWT from a
        // previous install so background prefetch cannot stampede lockdown.
        if (status.setup_required) {
          clearAuthToken();
          if (!cancelled) navigateRef.current("/setup", { replace: true });
          return;
        }

        // Setup done. Desktop mode always refreshes the token from the
        // shell-injected secret — a leftover token from a previous run may be
        // expired (24h TTL) and the password is random, so trusting it would
        // lock the user out at the login page. Other environments go to
        // /login when no token exists.
        if (status.desktop_mode) {
          await tryDesktopAutoLogin(3_000);
        } else if (!getAuthToken()) {
          const autoLoggedIn = await tryDesktopAutoLogin();
          if (!autoLoggedIn) {
            if (!cancelled) {
              setAuthed(false);
              navigateRef.current("/login", { replace: true });
            }
            return;
          }
        }
        const token = getAuthToken();
        if (!token) {
          if (!cancelled) {
            setAuthed(false);
            // Stay on the spinner until navigation away completes — do not
            // flip ``checking`` off or children would mount and 401→/login.
            navigateRef.current("/login", { replace: true });
          }
          return;
        }

        // Desktop first-run: gate on the model wizard until it is configured
        // or skipped (desktop_setup_done). Regular /setup gating above never
        // triggers in desktop mode because the admin is auto-provisioned.
        if (
          status.desktop_mode &&
          !status.model_configured &&
          !status.desktop_setup_done
        ) {
          if (!cancelled) navigateRef.current("/setup", { replace: true });
          return;
        }

        // Validate the token by hitting /auth/me. On 401 the request.ts
        // interceptor already kicks the user back to /login, so we just
        // need to swallow the throw here.
        try {
          const me = await authApi.me();
          await applyUserLocale(me.locale);
          if (!cancelled) {
            setUser(me);
            setAuthed(true);
            setChecking(false);
          }
        } catch (err) {
          if (cancelled) return;
          if (isNetworkFetchError(err)) {
            setOffline(true);
            setChecking(false);
            setAuthed(false);
            return;
          }
          // A stale token (e.g. expired after a reboot — 24h TTL, password is
          // random so the user cannot sign in manually) must not lock the
          // user out: clear it and retry the desktop secret exchange once.
          if (status.desktop_mode) {
            clearAuthToken();
            if (await tryDesktopAutoLogin(5_000)) {
              try {
                const me = await authApi.me();
                await applyUserLocale(me.locale);
                if (!cancelled) {
                  setUser(me);
                  setAuthed(true);
                  setChecking(false);
                }
                return;
              } catch {
                /* fall through to the login page */
              }
            }
          }
          setAuthed(false);
          navigateRef.current("/login", { replace: true });
        }
      } catch (err) {
        if (cancelled) return;
        // Backend unreachable (or setup/status otherwise failed) — do not
        // mount MainLayout with a null user (that produced a blank white
        // shell with no recovery action).
        void err;
        setOffline(true);
        setChecking(false);
        setAuthed(false);
      }
    };

    void check();
    return () => {
      cancelled = true;
    };
  }, [retryKey]);

  if (offline) {
    return (
      <BootOfflinePanel
        onRetry={() => {
          setChecking(true);
          setAuthed(false);
          setOffline(false);
          setRetryKey((k) => k + 1);
        }}
      />
    );
  }

  if (checking || !authed) {
    return (
      <div
        style={{
          height: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "var(--fn-bg-layout)",
        }}
      >
        <Spin size="large" />
      </div>
    );
  }

  return (
    <CurrentUserProvider user={user} setUser={setUser}>
      {children}
    </CurrentUserProvider>
  );
}
