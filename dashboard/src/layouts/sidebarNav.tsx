import type { ReactNode } from "react";
import {
  // Monitor, 远程桌面入口隐藏（功能保留）：恢复时取消本行注释。
  MessageSquareText,
  Timer,
  // 008: SlidersHorizontal is only used by the commented-out 应用设置 entry.
  // SlidersHorizontal,
  Waypoints,
  Link2,
  Database,
  Cpu,
  // Users as UsersIcon, 用户入口隐藏（功能保留）：恢复时取消本行注释。
  Activity,
  // Share2,  ACP 协作入口隐藏（功能保留）：恢复时取消本行注释。
  // Cloudy,  // 云端协同（BETA）已彻底隐藏
  Sparkles,
  Puzzle,
  Notebook,
  // Package,  技能包入口并入「技能·连接器」：恢复时取消本行注释。
  // HardDrive,  存储入口隐藏（功能保留）：恢复时取消本行注释。
  GraduationCap,
  Shield,
  // PanelsTopLeft, 工作台入口隐藏（功能保留）：恢复时取消本行注释。
} from "lucide-react";
import type { OctopUser } from "../api/modules/auth";
// userCan 仅被已注释的远程桌面入口使用，恢复入口时改回 `{ navAllowed, userCan }`。
import { navAllowed } from "../utils/permissions";

export const EXPANDED_WIDTH = 220;
export const COLLAPSED_WIDTH = 56;

const iconSize = 16;
const iconStroke = 1.8;

export interface NavItem {
  key: string;
  path: string;
  icon: ReactNode;
  labelKey: string;
  badge?: string;
}

export interface NavSection {
  /** Stable group id. Omitted for the ungrouped block at the top. */
  id?: string;
  /** Built-in label key. Omitted when {@link title} is set or the block is ungrouped. */
  groupKey?: string;
  /** User-defined group title. Wins over {@link groupKey}. */
  title?: string;
  items: NavItem[];
}

/** Every nav item key the sidebar can show. Keep in sync with `SIDEBAR_NAV_KEYS` in `octop.infra.users.preferences`. */
export const SIDEBAR_NAV_KEYS = [
  "chat",
  "experts",
  "tasks",
  "token-usage",
  "personalization",
  "memory",
  "channels",
  "connectors",
  "skill-packages",
  "knowledge-bases",
  "bridge",
  "workbench",
  "remote-desktop",
  "acp",
  "admin-users",
  "models",
  "admin-storage",
  "admin-plugins",
  "admin-security",
  "admin-advanced",
] as const;

export const BUILTIN_NAV_GROUP_IDS = ["settings", "control", "admin"] as const;

const BUILTIN_NAV_GROUP_LABEL_KEYS: Record<
  (typeof BUILTIN_NAV_GROUP_IDS)[number],
  string
> = {
  settings: "nav.settings",
  control: "nav.control",
  admin: "nav.admin",
};

export function isBuiltinNavGroupId(id: string): boolean {
  return (BUILTIN_NAV_GROUP_IDS as readonly string[]).includes(id);
}

export function builtinNavGroupLabelKey(id: string): string | null {
  if (!isBuiltinNavGroupId(id)) return null;
  return BUILTIN_NAV_GROUP_LABEL_KEYS[
    id as (typeof BUILTIN_NAV_GROUP_IDS)[number]
  ];
}

export function navSectionLabel(
  section: NavSection,
  translate: (key: string) => string,
): string {
  if (section.title) return section.title;
  if (section.groupKey) return translate(section.groupKey);
  return "";
}

/**
 * Catalog of nav item keys that live under settings / control / admin groups.
 * Permission-independent — used for pane/route helpers; visibility still
 * comes from {@link buildNavSections}.
 */
export const SIDEBAR_GROUPED_NAV_KEYS = [
  "personalization",
  "memory",
  "channels",
  "connectors",
  "skill-packages",
  "knowledge-bases",
  "bridge",
  "workbench",
  "remote-desktop",
  "acp",
  "admin-users",
  "models",
  "admin-storage",
  "admin-plugins",
  "admin-security",
  "admin-advanced",
  "agent-config",
] as const;

const GROUPED_NAV_KEY_SET = new Set<string>(SIDEBAR_GROUPED_NAV_KEYS);

export function isGroupedNavKey(key: string): boolean {
  return GROUPED_NAV_KEY_SET.has(key);
}

// 参数名加下划线：mobileEnabled 只服务已注释的远程桌面入口，
// 恢复入口时改回 `opts` 并同步取消上方注释。
export function buildNavSections(
  user: OctopUser | null,
  _opts?: { mobileEnabled?: boolean },
): NavSection[] {
  const topItems: NavItem[] = [
    {
      key: "chat",
      path: "/chat",
      icon: <MessageSquareText size={iconSize} strokeWidth={iconStroke} />,
      labelKey: "nav.chat",
    },
  ];
  if (navAllowed(user, "experts")) {
    topItems.push({
      key: "experts",
      path: "/experts",
      icon: <GraduationCap size={iconSize} strokeWidth={iconStroke} />,
      labelKey: "nav.experts",
    });
  }
  if (navAllowed(user, "tasks")) {
    topItems.push({
      key: "tasks",
      path: "/tasks",
      icon: <Timer size={iconSize} strokeWidth={iconStroke} />,
      labelKey: "nav.tasks",
    });
  }
  if (navAllowed(user, "token-usage")) {
    topItems.push({
      key: "token-usage",
      path: "/token-usage",
      icon: <Activity size={iconSize} strokeWidth={iconStroke} />,
      labelKey: "nav.tokenUsage",
    });
  }
  const sections: NavSection[] = [{ items: topItems }];

  const settingsItems: NavItem[] = [
    {
      key: "personalization",
      path: "/personalization",
      icon: <Sparkles size={iconSize} strokeWidth={iconStroke} />,
      labelKey: "nav.personalization",
    },
    {
      key: "memory",
      path: "/memory",
      icon: <Notebook size={iconSize} strokeWidth={iconStroke} />,
      labelKey: "nav.memory",
    },
  ];
  if (navAllowed(user, "channels")) {
    settingsItems.push({
      key: "channels",
      path: "/channels",
      icon: <Waypoints size={iconSize} strokeWidth={iconStroke} />,
      labelKey: "nav.channels",
    });
  }
  if (navAllowed(user, "connectors")) {
    settingsItems.push({
      key: "connectors",
      path: "/connectors",
      icon: <Link2 size={iconSize} strokeWidth={iconStroke} />,
      labelKey: "nav.connectorsSkills",
    });
  }
  // 技能包入口并入「技能·连接器」页的 tab；`/skill-packages` 路由保留，直输可达。
  // 恢复：取消本段注释即可。
  // if (navAllowed(user, "skill-packages")) {
  //   settingsItems.push({
  //     key: "skill-packages",
  //     path: "/skill-packages",
  //     icon: <Package size={iconSize} strokeWidth={iconStroke} />,
  //     labelKey: "nav.skillPackages",
  //   });
  // }
  if (navAllowed(user, "knowledge-bases")) {
    settingsItems.push({
      key: "knowledge-bases",
      path: "/knowledge-bases",
      icon: <Database size={iconSize} strokeWidth={iconStroke} />,
      labelKey: "nav.knowledgeBases",
    });
  }
  // 云端协同（BETA）已彻底隐藏（2026-10-15）：任何用户侧入口均不可见，恢复时取消注释。
  // settingsItems.push({
  //   key: "bridge",
  //   path: "/bridge",
  //   icon: <Cloudy size={iconSize} strokeWidth={iconStroke} />,
  //   labelKey: "nav.bridge",
  //   badge: "Beta",
  // });
  if (settingsItems.length > 0) {
    sections.push({
      id: "settings",
      groupKey: "nav.settings",
      items: settingsItems,
    });
  }

  const controlItems: NavItem[] = [];
  // 工作台入口隐藏（功能保留）：路由 `/workbench` 与页面均未删除，
  // 需要恢复时取消本段注释，并把顶部 PanelsTopLeft 的 import 一并恢复。
  // if (navAllowed(user, "workbench")) {
  //   controlItems.push({
  //     key: "workbench",
  //     path: "/workbench",
  //     icon: <PanelsTopLeft size={iconSize} strokeWidth={iconStroke} />,
  //     labelKey: "nav.workbench",
  //   });
  // }
  // 远程桌面入口隐藏（功能保留）：路由 `/remote-desktop` 与页面均未删除，
  // 需要恢复时取消本段注释，并把顶部 Monitor 与 userCan 的 import 一并恢复。
  // if (
  //   userCan(user, "desktop") ||
  //   (opts?.mobileEnabled && userCan(user, "mobile"))
  // ) {
  //   controlItems.push({
  //     key: "remote-desktop",
  //     path: "/remote-desktop",
  //     icon: <Monitor size={iconSize} strokeWidth={iconStroke} />,
  //     labelKey: "nav.remoteDesktop",
  //   });
  // }
  // ACP 协作入口隐藏（功能保留）：`/acp` 路由与页面未删除，需要恢复时取消本段注释即可。
  // if (navAllowed(user, "acp")) {
  //   controlItems.push({
  //     key: "acp",
  //     path: "/acp",
  //     icon: <Share2 size={iconSize} strokeWidth={iconStroke} />,
  //     labelKey: "nav.acp",
  //   });
  // }
  if (controlItems.length > 0) {
    sections.push({
      id: "control",
      groupKey: "nav.control",
      items: controlItems,
    });
  }

  const adminItems: NavItem[] = [];
  // 用户入口隐藏（功能保留）：按电脑系统账户隔离用户，单账号不需要用户管理。
  // 路由 `/admin/users`（含角色、OIDC/LDAP 等登录方式配置）未删除，
  // 需要恢复时取消本段注释与顶部 UsersIcon 的 import 注释。
  // if (navAllowed(user, "admin-users")) {
  //   adminItems.push({
  //     key: "admin-users",
  //     path: "/admin/users",
  //     icon: <UsersIcon size={iconSize} strokeWidth={iconStroke} />,
  //     labelKey: "nav.adminUsers",
  //   });
  // }
  if (navAllowed(user, "models")) {
    adminItems.push({
      key: "models",
      path: "/admin/models",
      icon: <Cpu size={iconSize} strokeWidth={iconStroke} />,
      labelKey: "nav.models",
    });
  }
  // 存储入口隐藏（功能保留）：路由 `/admin/backend` 与页面均未删除，
  // 需要恢复时取消本段注释即可。
  // if (navAllowed(user, "admin-storage")) {
  //   adminItems.push({
  //     key: "admin-storage",
  //     path: "/admin/backend",
  //     icon: <HardDrive size={iconSize} strokeWidth={iconStroke} />,
  //     labelKey: "nav.adminStorage",
  //   });
  // }
  if (navAllowed(user, "admin-plugins")) {
    adminItems.push({
      key: "admin-plugins",
      path: "/admin/plugins",
      icon: <Puzzle size={iconSize} strokeWidth={iconStroke} />,
      labelKey: "nav.adminPlugins",
    });
  }
  if (navAllowed(user, "admin-security")) {
    adminItems.push({
      key: "admin-security",
      path: "/admin/security",
      icon: <Shield size={iconSize} strokeWidth={iconStroke} />,
      labelKey: "nav.security",
    });
  }
  // 008: the "应用设置" entry is hidden from the sidebar — it lives in the
  // settings center now. The key stays in SIDEBAR_NAV_KEYS (persisted user
  // layouts and the backend whitelist reference it), so only the item is
  // commented out. Restore by uncommenting this block.
  // if (navAllowed(user, "admin-advanced")) {
  //   adminItems.push({
  //     key: "admin-advanced",
  //     path: "/admin/advanced",
  //     icon: <SlidersHorizontal size={iconSize} strokeWidth={iconStroke} />,
  //     labelKey: "nav.adminAdvanced",
  //   });
  // }
  if (adminItems.length > 0) {
    sections.push({ id: "admin", groupKey: "nav.admin", items: adminItems });
  }
  return sections;
}
