import { useState, useCallback, useMemo } from "react";
import {
  Drawer,
  Form,
  Input,
  Button,
  Tag,
  Divider,
  Tooltip,
  Popover,
} from "antd";
import { message } from "@/utils/antdMessage";

import {
  LogOut,
  ChevronDown,
  ChevronUp,
  Settings2,
  Palette,
  // CircleHelp, // 品牌防泄露：隐藏帮助与反馈外链（恢复则取消注释）
  // Github, // 品牌防泄露：隐藏项目地址外链
  // RefreshCw, // 品牌防泄露：隐藏检查更新入口
  KeyRound,
  Lock,
  LockOpen,
  SlidersHorizontal,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { authApi } from "../api/modules/auth";
import { clearAuthToken } from "../api/request";
import { applyGuestLocale } from "../utils/locale";
import { apiErrorMessage } from "../utils/apiError";
import {
  MIN_PASSWORD_LENGTH,
  passwordPolicyIssue,
} from "../utils/passwordPolicy";
import { useUserRole } from "../hooks/useUserRole";
import { useIsMobile } from "../hooks/useIsMobile";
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

const PASSWORD_FIELD_ICON_PROPS = {
  size: 14 as const,
  style: { color: "var(--fn-text-tertiary)" },
};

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
  /** Opens the sidebar layout editor. Omitted when that editor is unavailable. */
  onCustomizeNav?: () => void;
}

export default function AvatarDropdown({
  user,
  placement = "default",
  compact = false,
  onBeforeOpenSettings,
  onCustomizeNav,
}: AvatarDropdownProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const role = useUserRole();
  const isMobile = useIsMobile();
  // 008: layout picker retired (see the commented section in settingsBody).
  // const { layoutMode, setLayoutMode } = useLayoutMode();
  const [menuOpen, setMenuOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [changingPw, setChangingPw] = useState(false);
  // 008: account profile/sso state moved to pages/Settings/Account.
  const [pwForm] = Form.useForm<{
    old_password: string;
    new_password: string;
    confirm: string;
  }>();

  const handleLogout = useCallback(async () => {
    setMenuOpen(false);
    await authApi.logout();
    clearAuthToken();
    await applyGuestLocale();
    navigate("/login", { replace: true });
  }, [navigate]);

  const handleChangePw = async (values: {
    old_password: string;
    new_password: string;
    confirm: string;
  }) => {
    setChangingPw(true);
    try {
      await authApi.changePassword(values.old_password, values.new_password);
      message.success(t("account.passwordChanged"));
      pwForm.resetFields();
      setPasswordOpen(false);
    } catch (e) {
      message.error(apiErrorMessage(e, t("account.passwordChangeFailed"), t));
    } finally {
      setChangingPw(false);
    }
  };

  const passwordPolicyMessage = (
    issue: ReturnType<typeof passwordPolicyIssue>,
  ) => {
    switch (issue) {
      case "same_as_old":
        return t("account.passwordSameAsOld");
      case "too_short":
        return t("account.passwordTooShort", { min: MIN_PASSWORD_LENGTH });
      case "need_letter_and_digit":
        return t("account.passwordNeedLetterAndDigit");
      case "too_common":
        return t("account.passwordTooCommon");
      default:
        return t("account.passwordTooWeak");
    }
  };

  const roleLabel =
    role === "admin" ? t("account.roleAdmin") : t("account.roleUser");

  const displayName = user?.display_name || user?.username || "—";

  /** Defer panel open so the account Popover / mobile sidebar can unmount first. */
  const deferOpen = (open: () => void) => {
    window.setTimeout(open, 0);
  };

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

  const openPassword = () => {
    setMenuOpen(false);
    onBeforeOpenSettings?.();
    pwForm.resetFields();
    deferOpen(() => setPasswordOpen(true));
  };

  const openCustomizeNav = () => {
    setMenuOpen(false);
    onBeforeOpenSettings?.();
    deferOpen(() => onCustomizeNav?.());
  };

  const closePassword = () => setPasswordOpen(false);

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

      {onCustomizeNav ? (
        <button
          type="button"
          className={styles.menuItem}
          onClick={openCustomizeNav}
        >
          <SlidersHorizontal size={16} strokeWidth={1.8} />
          <span>{t("nav.customize")}</span>
        </button>
      ) : null}

      <button
        type="button"
        className={styles.menuItem}
        onClick={openSettingsCenter}
      >
        <Settings2 size={16} strokeWidth={1.8} />
        <span>{t("settingsCenter.title")}</span>
      </button>

      {/* 008: the account drawer moved to the settings center (/settings/account). */}
      <button type="button" className={styles.menuItem} onClick={openPassword}>
        <KeyRound size={16} strokeWidth={1.8} />
        <span>{t("account.changePassword")}</span>
      </button>

      {/* 品牌防泄露：隐藏检查更新入口（指向已移除的更新页；恢复则取消注释）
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

      <Divider className={styles.menuDivider} />

      <button
        type="button"
        className={`${styles.menuItem} ${styles.menuItemDanger}`}
        onClick={() => void handleLogout()}
      >
        <LogOut size={16} strokeWidth={1.8} />
        <span>{t("auth.logout")}</span>
      </button>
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

  const passwordBody = (
    <div className={styles.settingsBody}>
      <section className={styles.settingsSection}>
        <div className={styles.settingsSectionHead}>
          <p className={styles.settingsSectionDesc}>
            {t("account.changePasswordHint")}
          </p>
        </div>
        <Form
          form={pwForm}
          onFinish={handleChangePw}
          layout="vertical"
          requiredMark={false}
          className={styles.settingsForm}
        >
          <Form.Item
            name="old_password"
            label={t("account.currentPassword")}
            rules={[
              {
                required: true,
                message: t("account.currentPasswordRequired"),
              },
            ]}
          >
            <Input.Password
              autoComplete="current-password"
              prefix={<Lock {...PASSWORD_FIELD_ICON_PROPS} />}
            />
          </Form.Item>
          <Form.Item
            name="new_password"
            label={t("account.newPassword")}
            dependencies={["old_password"]}
            rules={[
              {
                required: true,
                message: t("account.newPasswordRequired"),
              },
              ({ getFieldValue }) => ({
                validator(_, value: string) {
                  if (!value) return Promise.resolve();
                  const issue = passwordPolicyIssue(
                    value,
                    getFieldValue("old_password") as string | undefined,
                  );
                  if (issue) {
                    return Promise.reject(
                      new Error(passwordPolicyMessage(issue)),
                    );
                  }
                  return Promise.resolve();
                },
              }),
            ]}
          >
            <Input.Password
              autoComplete="new-password"
              prefix={<Lock {...PASSWORD_FIELD_ICON_PROPS} />}
            />
          </Form.Item>
          <Form.Item
            name="confirm"
            label={t("account.confirmPassword")}
            dependencies={["new_password"]}
            rules={[
              {
                required: true,
                message: t("account.confirmPasswordRequired"),
              },
              ({ getFieldValue }) => ({
                validator(_, value: string) {
                  if (!value || getFieldValue("new_password") === value) {
                    return Promise.resolve();
                  }
                  return Promise.reject(
                    new Error(t("account.passwordMismatch")),
                  );
                },
              }),
            ]}
          >
            <Input.Password
              autoComplete="new-password"
              prefix={<LockOpen {...PASSWORD_FIELD_ICON_PROPS} />}
            />
          </Form.Item>
        </Form>
      </section>
    </div>
  );

  return (
    <>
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

      <Drawer
        title={t("account.changePassword")}
        open={passwordOpen}
        onClose={closePassword}
        placement="right"
        width={isMobile ? "100%" : 420}
        destroyOnHidden
        className={styles.settingsDrawer}
        footer={
          <div className={styles.settingsDrawerFooter}>
            <Button onClick={closePassword}>{t("common.cancel")}</Button>
            <Button
              type="primary"
              loading={changingPw}
              onClick={() => pwForm.submit()}
            >
              {t("account.changePassword")}
            </Button>
          </div>
        }
      >
        {passwordBody}
      </Drawer>
    </>
  );
}
