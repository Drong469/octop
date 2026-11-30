/**
 * Settings center navigation (008).
 *
 * The settings center reuses the existing page routes — only the left rail
 * changes when the current path belongs to the settings domain. This module is
 * the pure seam: path classification + permission-filtered nav data.
 */
import {
  PERM,
  userCanAny,
  type PermissionHolder,
  type PermissionKeys,
} from "../utils/permissions";

export type SettingsPerm = PermissionKeys | "any";

export interface SettingsNavItem {
  key: string;
  path: string;
  labelKey: string;
}

export interface SettingsNavGroup {
  id: string;
  labelKey: string;
  items: SettingsNavItem[];
}

interface NavEntry extends SettingsNavItem {
  perm: SettingsPerm;
}

interface GroupDef {
  id: string;
  labelKey: string;
  items: NavEntry[];
}

/** Every route that renders inside the settings center. */
const SETTINGS_PATHS = [
  "/personalization",
  "/memory",
  "/channels",
  "/connectors",
  "/skill-packages",
  "/knowledge-bases",
  "/acp",
  "/admin/users",
  "/admin/models",
  "/admin/backend",
  "/admin/plugins",
  "/admin/security",
  "/admin/advanced",
  "/settings/account",
  "/settings/shortcuts",
];

/** True when the path belongs to the settings domain (segment-boundary safe). */
export function isSettingsPath(pathname: string): boolean {
  return SETTINGS_PATHS.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** Grouped settings navigation; empty groups (no allowed items) are dropped. */
const SETTINGS_NAV_GROUPS: GroupDef[] = [
  {
    id: "system",
    labelKey: "settingsCenter.groupSystem",
    items: [
      {
        key: "account",
        path: "/settings/account",
        labelKey: "nav.adminAdvanced",
        perm: "any",
      },
    ],
  },
  {
    id: "personal",
    labelKey: "settingsCenter.groupPersonal",
    items: [
      {
        key: "personalization",
        path: "/personalization",
        labelKey: "nav.personalization",
        perm: "any",
      },
      {
        key: "memory",
        path: "/memory",
        labelKey: "nav.memory",
        perm: "any",
      },
      {
        key: "channels",
        path: "/channels",
        labelKey: "nav.channels",
        perm: PERM.channels,
      },
      {
        key: "connectors",
        path: "/connectors",
        labelKey: "nav.connectorsSkills",
        perm: PERM.connectors,
      },
      // 技能包入口并入「技能·连接器」页的 tab；`/skill-packages` 路由保留，直输可达。
      // 恢复：取消本段注释即可。
      // {
      //   key: "skill-packages",
      //   path: "/skill-packages",
      //   labelKey: "nav.skillPackages",
      //   perm: PERM.skillPackages,
      // },
    ],
  },
  // ACP 协作入口隐藏（功能保留）：`/acp` 路由与页面未删除，需要恢复时取消本段注释即可。
  // {
  //   id: "collab",
  //   labelKey: "settingsCenter.groupCollab",
  //   items: [
  //     {
  //       key: "acp",
  //       path: "/acp",
  //       labelKey: "nav.acp",
  //       perm: "admin",
  //     },
  //   ],
  // },
  {
    id: "admin",
    labelKey: "settingsCenter.groupAdmin",
    items: [
      // 用户入口隐藏（功能保留）：按电脑系统账户隔离用户，单账号不需要用户管理。
      // `/admin/users` 路由与页面未删除，需要恢复时取消本段注释即可。
      // {
      //   key: "admin-users",
      //   path: "/admin/users",
      //   labelKey: "nav.adminUsers",
      //   perm: PERM.usersPage,
      // },
      {
        key: "shortcuts",
        path: "/settings/shortcuts",
        labelKey: "nav.shortcuts",
        perm: "any",
      },
      {
        key: "models",
        path: "/admin/models",
        labelKey: "nav.models",
        perm: PERM.modelsPage,
      },
      {
        key: "knowledge-bases",
        path: "/knowledge-bases",
        labelKey: "nav.knowledgeBases",
        perm: PERM.knowledgeBasesPage,
      },
      // 存储入口隐藏（功能保留）：`/admin/backend` 路由与页面均未删除，
      // 需要恢复时取消本段注释即可。
      // {
      //   key: "admin-storage",
      //   path: "/admin/backend",
      //   labelKey: "nav.adminStorage",
      //   perm: PERM.storage,
      // },
      {
        key: "admin-plugins",
        path: "/admin/plugins",
        labelKey: "nav.adminPlugins",
        perm: PERM.plugins,
      },
      {
        key: "admin-security",
        path: "/admin/security",
        labelKey: "nav.security",
        perm: PERM.securityPage,
      },
    ],
  },
  // 「应用设置」已合并进系统组的首项（/settings/account）。旧入口保留为 URL
  // 直达（/admin/advanced 仍在 SETTINGS_PATHS 内），导航不再展示。
  // 恢复：取消注释即重新出现。
  // {
  //   id: "advanced",
  //   labelKey: "settingsCenter.groupSystem",
  //   items: [
  //     {
  //       key: "admin-advanced",
  //       path: "/admin/advanced",
  //       labelKey: "nav.adminAdvanced",
  //       perm: PERM.advancedPage,
  //     },
  //   ],
  // },
];

/**
 * Single authority for "may this user see/open this settings entry".
 * Kept here so the rail, the avatar menu and the page guard cannot drift.
 */
export function canAccessSettings(
  user: PermissionHolder | null | undefined,
  perm: SettingsPerm,
): boolean {
  if (!user) return false;
  if (perm === "any") return true;
  if (perm === "admin") return user.role === "admin";
  return userCanAny(user, perm);
}

export function buildSettingsNav(
  can: (perm: SettingsPerm) => boolean,
): SettingsNavGroup[] {
  return SETTINGS_NAV_GROUPS.map((group) => ({
    id: group.id,
    labelKey: group.labelKey,
    items: group.items
      .filter((item) => can(item.perm))
      .map(({ perm: _perm, ...item }) => item),
  })).filter((group) => group.items.length > 0);
}
