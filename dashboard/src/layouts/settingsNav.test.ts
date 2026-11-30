import { describe, expect, it } from "vitest";
import { PERM } from "../utils/permissions";
import { buildSettingsNav, isSettingsPath } from "./settingsNav";

describe("isSettingsPath", () => {
  it("includes configuration pages", () => {
    expect(isSettingsPath("/admin/models")).toBe(true);
    expect(isSettingsPath("/personalization/skills")).toBe(true);
    expect(isSettingsPath("/channels")).toBe(true);
    expect(isSettingsPath("/memory")).toBe(true);
    expect(isSettingsPath("/admin/advanced")).toBe(true);
    expect(isSettingsPath("/settings/account")).toBe(true);
  });

  it("excludes working surfaces and look-alike prefixes", () => {
    expect(isSettingsPath("/chat")).toBe(false);
    expect(isSettingsPath("/workbench")).toBe(false);
    expect(isSettingsPath("/remote-desktop")).toBe(false);
    expect(isSettingsPath("/admin/models-extra")).toBe(false);
  });
});

describe("buildSettingsNav", () => {
  const allowAll = () => true;

  it("groups items in a stable order for a full-access user", () => {
    const groups = buildSettingsNav(allowAll);
    expect(groups.map((group) => group.id)).toEqual([
      "system",
      "personal",
      "admin",
    ]);
    const paths = groups.flatMap((group) =>
      group.items.map((item) => item.path),
    );
    expect(paths).toContain("/settings/account");
    expect(paths).toContain("/personalization");
    expect(paths).toContain("/admin/models");
    // The retired advanced settings page keeps its URL but loses its nav entry.
    expect(paths).not.toContain("/admin/advanced");
    expect(isSettingsPath("/admin/advanced")).toBe(true);
    // 存储入口隐藏，URL 保留。
    expect(paths).not.toContain("/admin/backend");
    expect(isSettingsPath("/admin/backend")).toBe(true);
    // 用户入口隐藏，URL 保留。
    expect(paths).not.toContain("/admin/users");
    expect(isSettingsPath("/admin/users")).toBe(true);
    // 知识库挂在「管理」组，不在「个人」组。
    const personal = groups.find((group) => group.id === "personal");
    const admin = groups.find((group) => group.id === "admin");
    expect(personal?.items.map((item) => item.path)).not.toContain(
      "/knowledge-bases",
    );
    expect(admin?.items.map((item) => item.path)).toContain("/knowledge-bases");
    // 技能包入口并入「技能·连接器」页的 tab，URL 保留。
    expect(paths).not.toContain("/skill-packages");
    expect(isSettingsPath("/skill-packages")).toBe(true);
    // ACP 协作入口隐藏，URL 保留。
    expect(paths).not.toContain("/acp");
    expect(isSettingsPath("/acp")).toBe(true);
    // Working surfaces never live in the settings center.
    expect(paths).not.toContain("/workbench");
    expect(paths).not.toContain("/remote-desktop");
  });

  it("drops items and empty groups the user cannot access", () => {
    // "any" = available to every signed-in user (the account page).
    const groups = buildSettingsNav(
      (perm) => perm === "any" || perm === PERM.modelsPage,
    );
    // Account, personalization and shortcuts are open to every signed-in user;
    // everything else is permission-gated.
    expect(
      groups.flatMap((group) => group.items.map((item) => item.path)),
    ).toEqual([
      "/settings/account",
      "/personalization",
      "/memory",
      "/settings/shortcuts",
      "/admin/models",
    ]);
    expect(groups.map((group) => group.id)).toEqual([
      "system",
      "personal",
      "admin",
    ]);
  });

  it("returns no groups when nothing is allowed", () => {
    expect(buildSettingsNav(() => false)).toEqual([]);
  });
});
