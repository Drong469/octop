import { useShortcutDispatcher } from "./shortcuts/useShortcutDispatcher";
import { registerCommand } from "./shortcuts/registry";
import { ConfigProvider, theme as antdTheme } from "antd";
import zhCN from "antd/locale/zh_CN";
import enUS from "antd/locale/en_US";
import dayjs from "dayjs";
import "dayjs/locale/zh-cn";
import { lazy, Suspense, useEffect, useMemo } from "react";
import DesktopWindowControls from "./components/DesktopWindowControls";
import PageLoading from "./components/PageLoading";
import {
  DesktopChromeProvider,
  useDesktopChrome,
} from "./hooks/useDesktopChrome";
import { BrowserRouter, Routes, Route, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import AuthGuard from "./components/AuthGuard";

const MainLayout = lazy(() => import("./layouts/MainLayout"));
const LoginPage = lazy(() => import("./pages/Login"));
const OidcComplete = lazy(() => import("./pages/Login/OidcComplete"));
const SetupPage = lazy(() => import("./pages/Setup"));
const InvitePage = lazy(() => import("./pages/Invite"));
import OctopSpinner from "./components/OctopSpinner";
import { AntdAppProvider } from "./components/AntdAppProvider";
import GlobalErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider, useTheme } from "./context/ThemeContext";
import { AgentProvider } from "./context/AgentContext";
import { LayoutModeProvider } from "./context/LayoutModeContext";
import { VoiceOutputProvider } from "./context/VoiceOutputContext";
import { useIsMobile } from "./hooks/useIsMobile";
import { useUnauthorizedRedirect } from "./hooks/useUnauthorizedRedirect";
import { installDesktopExternalLinks } from "./utils/desktopExternalLinks";
import { brandTokensFor } from "./styles/themePalettes";
import "./styles/theme-vars.css";
import "./styles/layout.css";
import "./styles/form-override.css";
import "./styles/spin-override.css";

function ThemedApp() {
  const { isDark, palette, customColor } = useTheme();
  const { t, i18n } = useTranslation();
  const isMobile = useIsMobile();
  const desktopChrome = useDesktopChrome();
  const brandTokens = useMemo(
    () => brandTokensFor(palette, isDark, customColor),
    [palette, isDark, customColor],
  );
  // Make antd built-ins (Popconfirm OK/Cancel, Modal default footer, Empty,
  // Pagination, DatePicker, Table… ) follow the current UI language.
  // DatePicker month/weekday labels come from dayjs — keep it in sync too.
  const isZh = i18n.language?.toLowerCase().startsWith("zh") ?? false;
  const antdLocale = isZh ? zhCN : enUS;
  dayjs.locale(isZh ? "zh-cn" : "en");

  useUnauthorizedRedirect();

  useEffect(() => installDesktopExternalLinks(), []);

  // Set document title based on current language
  useEffect(() => {
    document.title = t("app.pageTitle");
  }, [t]);

  const themeConfig = useMemo(
    () => ({
      algorithm: isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
      token: {
        borderRadius: 10,
        ...(isMobile
          ? {
              fontSize: 15,
              fontSizeSM: 13,
              fontSizeLG: 17,
              fontSizeXL: 22,
              controlHeight: 36,
            }
          : {}),
        ...(isDark
          ? {
              colorBgBase: "#0f1117",
              colorTextBase: "#e7e7ed",
              colorBgContainer: "#0f1117",
              colorBgElevated: "#1a1c28",
              colorBgLayout: "#0b0d14",
              colorBgSpotlight: "rgba(0, 0, 0, 0.85)",
              colorBgMask: "rgba(5, 5, 8, 0.80)",
              colorBorder: "rgba(255,255,255,0.08)",
              colorBorderSecondary: "rgba(255,255,255,0.05)",
              colorText: "rgba(255, 255, 255, 0.92)",
              colorTextSecondary: "rgba(255, 255, 255, 0.64)",
              colorTextTertiary: "rgba(255, 255, 255, 0.38)",
              colorTextQuaternary: "rgba(255, 255, 255, 0.22)",
              colorFill: "rgba(255, 255, 255, 0.06)",
              colorFillSecondary: "rgba(255, 255, 255, 0.04)",
              colorFillTertiary: "rgba(255, 255, 255, 0.03)",
              colorFillQuaternary: "rgba(255, 255, 255, 0.02)",
              colorBgTextHover: "rgba(255, 255, 255, 0.06)",
              ...brandTokens,
              boxShadow: "0px 4px 6px 0px rgba(0, 0, 0, 0.3)",
              boxShadowSecondary:
                "0px 12px 24px -16px rgba(0, 0, 0, 0.2), 0px 8px 40px 0px rgba(0, 0, 0, 0.3)",
            }
          : {
              ...brandTokens,
            }),
      },
      components: isDark
        ? {
            Modal: { headerBg: "#1a1c28", contentBg: "#1a1c28" },
            Input: { colorBgBase: "#0f1117" },
            InputNumber: { colorBgBase: "#0f1117" },
            Select: { colorBgBase: "#0f1117", selectorBg: "#0f1117" },
            DatePicker: { colorBgBase: "#0f1117" },
            Segmented: { itemSelectedBg: "#1a1c28" },
            Card: { colorBgContainer: "#161822" },
            Tooltip: { colorBgSpotlight: "#424242" },
          }
        : {},
    }),
    [brandTokens, isDark, isMobile],
  );

  return (
    <ConfigProvider
      theme={themeConfig}
      prefixCls="octop"
      locale={antdLocale}
      spin={{ indicator: <OctopSpinner /> }}
    >
      <AntdAppProvider>
        <DesktopChromeProvider value={desktopChrome}>
          {desktopChrome ? (
            <DesktopWindowControls chrome={desktopChrome} />
          ) : null}
          <Suspense fallback={<PageLoading />}>
            <Routes>
              {/* Pre-auth screens keep the default text scale: if a large step
                  broke their layout the user would have no way back in. */}
              <Route
                path="/login"
                element={
                  <div className="octop-fixed-text">
                    <LoginPage />
                  </div>
                }
              />
              <Route
                path="/login/oidc/complete"
                element={
                  <div className="octop-fixed-text">
                    <OidcComplete />
                  </div>
                }
              />
              <Route
                path="/setup"
                element={
                  <div className="octop-fixed-text">
                    <SetupPage />
                  </div>
                }
              />
              <Route path="/invite" element={<InvitePage />} />
              <Route
                path="/*"
                element={
                  <AuthGuard>
                    <AgentProvider>
                      <LayoutModeProvider>
                        <VoiceOutputProvider>
                          <MainLayout />
                        </VoiceOutputProvider>
                      </LayoutModeProvider>
                    </AgentProvider>
                  </AuthGuard>
                }
              />
            </Routes>
          </Suspense>
        </DesktopChromeProvider>
      </AntdAppProvider>
    </ConfigProvider>
  );
}

/** Mounts the global shortcut dispatcher and page-independent commands. */
function ShortcutHost() {
  useShortcutDispatcher();
  const navigate = useNavigate();

  useEffect(() => {
    return registerCommand({
      id: "open-settings",
      run: () => navigate("/settings/account"),
    });
  }, [navigate]);

  return null;
}

function App() {
  return (
    // `useTransitions` off: with router transitions on, React keeps the old
    // page mounted while a lazy route chunk downloads and never renders the
    // Suspense fallback, so a nav click looks like it did nothing.
    <BrowserRouter useTransitions={false}>
      <GlobalErrorBoundary>
        <ThemeProvider>
          <ShortcutHost />
          <ThemedApp />
        </ThemeProvider>
      </GlobalErrorBoundary>
    </BrowserRouter>
  );
}

export default App;
