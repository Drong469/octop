/**
 * SettingsCenterLayout — the left rail shown instead of the main sidebar while
 * the current route belongs to the settings domain (008).
 *
 * It reuses the existing page routes: only the rail changes, the content is
 * still rendered by MainLayout's <Routes>.
 */
import { useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Select } from "antd";
import {
  ArrowLeft,
  Bot,
  Boxes,
  Brain,
  Database,
  Library,
  Link2,
  Plug,
  Keyboard,
  Notebook,
  Puzzle,
  Settings2,
  Shield,
  Sparkles,
  UserCog,
  UserRound,
} from "lucide-react";
import AvatarDropdown from "../components/AvatarDropdown";
import { useCurrentUser } from "../hooks/useCurrentUser";
import { buildSettingsNav, canAccessSettings } from "./settingsNav";
import styles from "./SettingsCenterLayout.module.less";

const ICONS: Record<string, JSX.Element> = {
  account: <UserRound size={16} strokeWidth={1.8} />,
  personalization: <Sparkles size={16} strokeWidth={1.8} />,
  memory: <Notebook size={16} strokeWidth={1.8} />,
  channels: <Link2 size={16} strokeWidth={1.8} />,
  connectors: <Plug size={16} strokeWidth={1.8} />,
  "skill-packages": <Boxes size={16} strokeWidth={1.8} />,
  "knowledge-bases": <Library size={16} strokeWidth={1.8} />,
  acp: <Bot size={16} strokeWidth={1.8} />,
  "admin-users": <UserCog size={16} strokeWidth={1.8} />,
  shortcuts: <Keyboard size={16} strokeWidth={1.8} />,
  models: <Brain size={16} strokeWidth={1.8} />,
  "admin-storage": <Database size={16} strokeWidth={1.8} />,
  "admin-plugins": <Puzzle size={16} strokeWidth={1.8} />,
  "admin-security": <Shield size={16} strokeWidth={1.8} />,
  "admin-advanced": <Settings2 size={16} strokeWidth={1.8} />,
};

/** The personalization page owns several sub-tabs under one prefix. */
function isItemActive(pathname: string, path: string): boolean {
  if (path === "/personalization/skills") {
    return pathname.startsWith("/personalization");
  }
  return pathname === path || pathname.startsWith(`${path}/`);
}

interface SettingsCenterLayoutProps {
  /** rail = desktop left rail; bar = mobile top bar with a category select. */
  variant?: "rail" | "bar";
}

export default function SettingsCenterLayout({
  variant = "rail",
}: SettingsCenterLayoutProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const user = useCurrentUser();

  const groups = useMemo(
    () => buildSettingsNav((perm) => canAccessSettings(user, perm)),
    [user],
  );

  const activeItem =
    groups
      .flatMap((group) => group.items)
      .find((item) => isItemActive(location.pathname, item.path)) ?? null;

  if (variant === "bar") {
    // Mobile: a compact bar so settings categories stay reachable without a
    // 220px rail squeezing the content.
    return (
      <div className={styles.bar}>
        <button
          type="button"
          className={styles.barBack}
          onClick={() => navigate("/chat")}
        >
          <ArrowLeft size={16} strokeWidth={1.8} />
          <span>{t("settingsCenter.back")}</span>
        </button>
        <Select
          className={styles.barSelect}
          value={activeItem?.key}
          onChange={(key) => {
            const next = groups
              .flatMap((group) => group.items)
              .find((item) => item.key === key);
            if (next) navigate(next.path);
          }}
          options={groups.map((group) => ({
            label: t(group.labelKey),
            options: group.items.map((item) => ({
              value: item.key,
              label: t(item.labelKey),
            })),
          }))}
        />
      </div>
    );
  }

  return (
    <aside className={styles.rail}>
      <div className={styles.header}>
        <button
          type="button"
          className={styles.backBtn}
          onClick={() => navigate("/chat")}
        >
          <ArrowLeft size={16} strokeWidth={1.8} />
          <span>{t("settingsCenter.back")}</span>
        </button>
      </div>

      <nav className={styles.nav}>
        {groups.length === 0 ? (
          <div className={styles.empty}>{t("settingsCenter.noAccess")}</div>
        ) : (
          groups.map((group) => (
            <div key={group.id} className={styles.group}>
              <div className={styles.groupTitle}>{t(group.labelKey)}</div>
              {group.items.map((item) => {
                const active = isItemActive(location.pathname, item.path);
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={active ? styles.itemActive : styles.item}
                    onClick={() => {
                      if (!active) navigate(item.path);
                    }}
                  >
                    {ICONS[item.key]}
                    <span>{t(item.labelKey)}</span>
                  </button>
                );
              })}
            </div>
          ))
        )}
      </nav>

      <div className={styles.footer}>
        <AvatarDropdown user={user} placement="sidebar" />
      </div>
    </aside>
  );
}
