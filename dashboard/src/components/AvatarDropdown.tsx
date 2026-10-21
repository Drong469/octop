import { useState, useMemo } from "react";
import { Tag, Divider, Tooltip, Popover } from "antd";

import {
  ChevronDown,
  ChevronUp,
  Settings2,
  Palette,
  // CircleHelp, // 品牌防泄露：隐藏帮助与反馈外链（恢复则取消注释）
  // Github, // 品牌防泄露：隐藏项目地址外链
  // RefreshCw, // 品牌防泄露：隐藏检查更新入口
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useUserRole } from "../hooks/useUserRole";
import ThemeSwitcher from "./ThemeSwitcher";
import type { OctopUser } from "../api/modules/auth";
// 008: layout picker retired — imports kept for the commented section above.
// import { useLayoutMode } from "../context/LayoutModeContext";
// import type { LayoutMode } from "../layouts/layoutModeStorage";
// import { userCan } from "../utils/permissions"; // 品牌防泄露：随检查更新入口一起注释（恢复则取消注释）
import {
  buildSettingsNav,
  canAccessSettings,
} from "../layouts/settingsNav";
import { ProfileAvatar } from "../pages/Admin/Users/ProfileAvatar";
import styles from "./AvatarDropdown.module.less";

// 品牌防泄露：隐藏上游项目/官网外链（恢复则取消注释）
// const GITHUB_URL = "https://github.com/TencentCloud/Octop";
// const HELP_FEEDBACK_URL = "https://octop.cloud";

interface AvatarDropdownProps {
  user: OctopUser | null;
  /**
   * ``sidebar`` — brand-rail footer trigger (avatar [+ name when expanded]).
   * Default keeps a plain avatar button (legacy header style).
   */
  placement?: "default" | "sidebar";
  /** When placement is sidebar and true, show avatar only (collapsed rail). */
  compact?: boolean;
  /** Called before opening settings / password panels (e.g. close mobile nav drawer). */
  onBeforeOpenSettings?: () => void;
}

export default function AvatarDropdown({
  user,
  placement = "default",
  compact = false,
  onBeforeOpenSettings,
}: AvatarDropdownProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const role = useUserRole();
  // 008: layout picker retired (see the commented section in settingsBody).
  // const { layoutMode, setLayoutMode } = useLayoutMode();
  const [menuOpen, setMenuOpen] = useState(false);

  const roleLabel =
    role === "admin" ? t("account.roleAdmin") : t("account.roleUser");

  const displayName = user?.display_name || user?.username || "—";

  // 008: the settings center collects every configuration page. Land on the
  // first item the user may open (personalization for regular users).
  const firstSettingsPath = useMemo(
    () =>
      buildSettingsNav((perm) => canAccessSettings(user, perm))[0]?.items[0]
        ?.path ?? "/chat",
    [user],
  );

  const openSettingsCenter = () => {
    setMenuOpen(false);
    onBeforeOpenSettings?.();
    navigate(firstSettingsPath);
  };

  const avatar = (
    <ProfileAvatar
      key={`${user?.avatar_icon ?? ""}:${user?.avatar_url ?? ""}`}
      url={user?.avatar_url}
      icon={user?.avatar_icon}
      kind="user"
      className={styles.accountAvatar}
    />
  );

  const menuContent = (
    <div className={styles.menu}>
      <div className={styles.menuHeader}>
        <div className={styles.menuHeaderTop}>
          <span className={styles.menuDisplayName}>{displayName}</span>
          <Tag
            color={role === "admin" ? "blue" : "default"}
            className={styles.roleTag}
          >
            {roleLabel}
          </Tag>
        </div>
        {user?.username && (
          <span className={styles.menuHandle}>@{user.username}</span>
        )}
      </div>

      <Divider className={styles.menuDivider} />

      <div className={styles.menuItemRow}>
        <div className={styles.menuItemLabel}>
          <Palette size={16} strokeWidth={1.8} />
          <span>{t("account.appearance")}</span>
        </div>
        <ThemeSwitcher compact />
      </div>

      {/* 品牌防泄露：隐藏帮助与反馈/项目地址上游外链（恢复则取消注释）
      <a
        className={styles.menuItem}
        href={HELP_FEEDBACK_URL}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => setMenuOpen(false)}
      >
        <CircleHelp size={16} strokeWidth={1.8} />
        <span>{t("account.helpFeedback")}</span>
      </a>

      <a
        className={styles.menuItem}
        href={GITHUB_URL}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => setMenuOpen(false)}
      >
        <Github size={16} strokeWidth={1.8} />
        <span>{t("account.projectUrl")}</span>
      </a>
      */}

      <button
        type="button"
        className={styles.menuItem}
        onClick={openSettingsCenter}
      >
        <Settings2 size={16} strokeWidth={1.8} />
        <span>{t("settingsCenter.title")}</span>
      </button>

      {/* Setups here are single-account per machine: the password is generated
          at install time and auto-login handles the session, so exposing
          "change password" / "sign out" only risks locking the user out of a
          credential nobody knows. Both entries are intentionally gone.
          品牌防泄露：隐藏检查更新入口（指向已移除的更新页；恢复则取消注释）
      {userCan(user, "update") && (
        <button
          type="button"
          className={styles.menuItem}
          onClick={() => {
            setMenuOpen(false);
            navigate("/admin/advanced?tab=updates");
          }}
        >
          <RefreshCw size={16} strokeWidth={1.8} />
          <span>{t("account.checkUpdates")}</span>
        </button>
      )}
      */}
    </div>
  );

  const triggerButton =
    placement === "sidebar" && !compact ? (
      <button
        type="button"
        className={styles.triggerExpanded}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = "var(--fn-sidebar-item-hover)";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = "transparent";
        }}
      >
        {avatar}
        <span className={styles.triggerName}>{displayName}</span>
        {menuOpen ? (
          <ChevronUp
            size={14}
            strokeWidth={1.8}
            className={styles.triggerChevron}
          />
        ) : (
          <ChevronDown
            size={14}
            strokeWidth={1.8}
            className={styles.triggerChevron}
          />
        )}
      </button>
    ) : (
      <Tooltip
        title={placement === "sidebar" ? displayName : undefined}
        placement="right"
        mouseEnterDelay={0.3}
      >
        <span role="button" tabIndex={0} className={styles.triggerCompact}>
          {avatar}
        </span>
      </Tooltip>
    );


  return (
    <Popover
      content={menuContent}
      trigger="click"
      open={menuOpen}
      onOpenChange={setMenuOpen}
      placement="topLeft"
      arrow={false}
      overlayClassName={styles.menuPopover}
      destroyOnHidden
      getPopupContainer={() => document.body}
    >
      {triggerButton}
    </Popover>
  );
}
