# 控制台导航入口

> 最后核对：2026-11-23

记录"界面上现在能点到哪些入口、哪些被故意隐藏"。隐藏不等于删除：路由、页面、后端接口都还在，直输 URL 可访问。

## 侧边栏

由 `dashboard/src/layouts/sidebarNav.tsx` 的 `buildNavSections()` 单点生成，折叠态与手机端共用同一份数据。

| 分组 | 条目（从左到右） |
|---|---|
| —（顶部无标题） | 对话、专家、自动化任务、Token 用量 |
| 设置 | 个性化、记忆、渠道、技能·连接器、知识库 |
| 控制 | 工作台、ACP 协作 |
| 管理 | 模型、插件、安全防护 |

## 设置中心（左栏）

由 `dashboard/src/layouts/settingsNav.ts` 生成：

系统：账户；个人：个性化、记忆、渠道、技能·连接器；协作：ACP 协作；管理：快捷键、模型、知识库、插件、安全防护。

## 技能·连接器页

`dashboard/src/pages/Agent/Connectors/index.tsx` 的 `CONNECTOR_TABS`：

| tab | 内容 |
|---|---|
| 已启用连接器 | 已创建的连接器实例 |
| 内置连接器 | 目录内置的连接器 |
| 自定义连接器 | `CustomMcpTab`（自定义 MCP 服务） |
| 技能包 | `SkillPackagesPanel`，与 `/skill-packages` 同一份内容，需要 `skill_packages` 权限 |

## 记忆页

`dashboard/src/pages/Agent/Memory/MemoryPanel.tsx` 的 `TABS`：

| tab | 内容 |
|---|---|
| 概览 | 统计卡片、记忆流水线、趋势图 |
| 用户画像 | `ProfileOverview`，含「去记忆库 →」「查看全部」 |
| 设置 | `MemorySettings` |

隐藏的 6 个 tab 与它们现在的入口：

| 隐藏项 | 现在的进入方式 |
|---|---|
| 记忆树（library） | 概览「长期记忆 / 关键主题 / 对话记忆」卡片，或用户画像里的「去记忆库 →」 |
| 记忆沉淀（candidates） | 概览「待处理」卡片，或用户画像的「整理画像」（仅有待审项时出现） |
| 情绪日记、主动关心 | 无入口（只服务彼此，一并隐藏） |
| 整理记录、对话记录 | 无入口（代码里没有第二处引用） |

## 账户菜单

`dashboard/src/components/AvatarDropdown.tsx`：外观（主题切换）、设置中心、版本号（含 build_id）。

## 隐藏项清单

| key | 路由 | 所属导航 | 隐藏原因 | 恢复方式 |
|---|---|---|---|---|
| `remote-desktop` | `/remote-desktop` | 侧边栏·控制 | 使用场景不足 | 取消 `sidebarNav.tsx` 中 control 组的注释，恢复 `Monitor` 与 `userCan` 导入 |
| `admin-users` | `/admin/users` | 侧边栏·管理、设置中心 | 单账号部署，按系统账户隔离 | 取消 `sidebarNav.tsx` 与 `settingsNav.ts` 两处注释，恢复 `UsersIcon` |
| `admin-storage` | `/admin/backend` | 侧边栏·管理、设置中心 | 高级配置，不对最终用户开放 | 取消两处注释 |
| `admin-advanced` | `/admin/advanced` | 侧边栏·管理、设置中心 | 同上 | 取消两处注释 |
| `bridge` | `/bridge` | 侧边栏·设置 | Beta，未交付 | 取消 `sidebarNav.tsx` 中 settings 组的注释 |
| `skill-packages` | `/skill-packages` | 侧边栏·设置、设置中心 | 入口并入「技能·连接器」页的技能包 tab | 取消两处注释，恢复 `Package` 导入 |

侧边栏的全部隐藏项同时登记在 `sidebarNav.test.ts` 的 `hidden` 清单里，作为"目录项总数减去故意隐藏项"的守卫；设置中心同理在 `settingsNav.test.ts` 断言 `paths` 不含这些路由。

## 记忆页的隐藏视图

隐藏 tab 的内容不能留在 `Tabs.items` 里，否则指向它的跳转会落进不存在的面板。当前实现：

```
openHiddenView(tab, from)   记录 returnTab，切到该 tab
   ├─ library    → 记忆树（libraryContent）
   └─ candidates → 候选列表（CandidatesReview）
渲染：activeTab 命中两者之一时绕开 Tabs，渲染返回按钮 + 对应内容
返回按钮文案：returnTab === "profile" → 「返回用户画像」，其余 → 「返回概览」
```

新增隐藏视图只需在 `hiddenViewContent` 的分支里加一项，并在 `openHiddenView` 的调用处记录来源。

## 不变量

- 任何新增的隐藏项都要同步两处测试的 `hidden` 清单，否则守卫失败。
- 隐藏 tab 必须同时把内容拆出 `Tabs` 渲染，否则原有跳转会白屏。
- 隐藏"会主动产生副作用"的功能时，同一批改动里必须处理默认值（主动关心默认 `enabled=False`，见 `plan/adr/004-hidden-entry-points.md`）。
- 判定与文案不要在前端复制后端规则：技能包挂载已出现前端镜像判断与后端不一致的问题（见 `plan/adr/005-skill-package-mounting.md`）。
