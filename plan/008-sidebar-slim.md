# 008 · 侧边栏精简与设置中心（WorkBuddy 风格）

> 背景：侧边栏条目过多，希望模仿 WorkBuddy——主界面极简，配置类页面全部收进「设置中心」，从左下角用户栏进入。
> 2026-10-19 立档。关联：005（打包）、007（模型设置 UI，同为 UI 改造）。

## 1. 需求

1. **默认改为极简模式，且不再提供经典模式**（经典模式代码注释保留，可逆）。
2. **隐藏侧边栏「应用设置」入口**（注释方式，可逆；nav key 必须保留——用户自定义布局与后端白名单引用它）。
3. **新建设置中心**（视觉对齐 WorkBuddy：左侧分类导航 + 右侧内容），入口 = 左下角用户栏 →「设置」。
4. 原侧边栏「设置 / 管理」分组内的配置类页面全部移入设置中心；**工作台、远程桌面保留在主侧边栏**（它们是"干活的桌面"而非配置项，且全屏 keep-alive 特殊）。
5. 原「个人设置」Drawer 的账号内容并入设置中心「账号」分类；**「修改密码」保留在原处不动**；「页面布局」开关注释掉。

## 2. 现状事实（代码实证）

| 项 | 事实 |
|---|---|
| 布局模式 | `layouts/layoutModeStorage.ts:2` `LayoutMode = "classic" \| "minimal"`；`:18` 默认 `return "classic"`；`:38` pane 默认 `records`；测试 `layoutModeStorage.test.ts:17-20` 断言 classic |
| 极简模式 | 已完整存在：单栏 primary（对话/专家/自动化/Token 统计）+ pane 切换（records=任务列表 / settings=设置组三组全列）；折叠态 icon rail |
| 模式开关 | `components/AvatarDropdown.tsx:600-618` 个人设置 Drawer 内「页面布局」Segmented |
| 导航定义 | `layouts/sidebarNav.tsx` `buildNavSections()`：未分组 4 项 + 设置组（个性化/通道/连接器/技能包/知识库）+ 控制组（工作台/远程桌面/ACP）+ 管理组（用户/模型/存储/插件/安全防护/**应用设置** `:307-314`） |
| 应用设置 | key `admin-advanced` → `/admin/advanced`（环境变量/可观测/备份恢复/HTTPS/登录验证码，页面内 TabBar） |
| 用户栏 | `AvatarDropdown.tsx:346-445` 菜单：外观/自定义导航/个人设置（480px Drawer：身份/头像/姓名/页面布局/语言/配色/单点登录）/修改密码/退出 |
| 页面壳 | 目标页面均为 `PageShell`（自带标题/内部 Tabs/`?tab=`/路径段 tab）；权限按 `location.pathname` 判定（`RequirePermission`） |
| 关键耦合 | `?tab=` 单参数被 5 个页面共读；路径段 tab 会 `navigate` 跳转；工作台/远程桌面 keep-alive + `FULLSCREEN_PATHS`；`SIDEBAR_NAV_KEYS` 为前后端持久化契约 |

## 3. 决策（2026-10-19 用户拍板）

| # | 决策 |
|---|---|
| D1 | 设置中心 = **独立全屏页 + 左侧分类导航**（不改 12 个页面内部逻辑；视觉与 WorkBuddy 一致） |
| D2 | 收纳范围 = 截图全部配置类，**不含工作台/远程桌面**（留在主侧边栏） |
| D3 | 账号设置并入设置中心「账号」分类；**修改密码留在原 Drawer 不动**；「页面布局」开关注释掉 |
| D4 | 主侧栏保留：对话 / 专家 / 自动化 / Token 统计（现状 4 项） |
| D5 | 明确要求：**注释可逆**（隐藏应用设置入口、去掉经典模式选项，均不删代码） |
| D6 | 实现选择：**路径不变、只换左侧导航**——设置域内主侧栏渲染为「设置分类导航」，右侧仍是现有页面组件；不新建 12 条重复路由 |

**D6 派生设计（自行决策，可调）**：
- 设置域判定：`pathname` ∈ 设置域集合（个性化/*、通道、连接器、技能包、知识库、ACP、用户、模型、存储、插件、安全防护、应用设置、/settings/account）
- 主侧栏极简模式：primary 增加 **工作台 / 远程桌面**（原在设置 pane 内），**移除 settings pane 与 paneToggle**（设置全部迁走，无第二 pane 可切）
- 设置中心左侧导航分组：账号 / 个人 / 应用与集成 / 管理 / 系统（应用设置）
- 设置中心左上角提供「返回」按钮回主界面；用户栏菜单改为：设置（进设置中心）/ 修改密码 / 退出登录
- 权限：沿用现有 `NAV_PERMISSIONS` 过滤设置导航；页面内 `RequirePermission` 仍按原 pathname 生效（路径未变）

## 4. 技术方案

```
MainLayout
├─ pathname ∈ SETTINGS_PATHS ?
│    ├─ 是 → <SettingsCenterLayout>
│    │        ├─ 左侧 <SettingsNav>（分组分类，按权限过滤，active 由 pathname 决定）
│    │        ├─ 顶部「返回」按钮
│    │        └─ 右侧 <Routes>（现有页面组件，路由不变）
│    └─ 否 → <Sidebar>（极简：对话/专家/自动化/工作台/远程桌面/Token统计）+ <Routes>
```

- 新增 `layouts/settingsNav.ts`（设置域 path 集合 + 分类数据：group/key/path/icon/labelKey/perm）
- 新增 `layouts/SettingsCenterLayout.tsx`（左侧分类 + 返回 + 内容插槽）
- `MainLayout`：按 `SETTINGS_PATHS` 分流左侧渲染；设置域内隐藏原 `<Sidebar>`
- 新增 `pages/Settings/Account/index.tsx`：承接 AvatarDropdown 的 `settingsBody`（去掉页面布局 Segmented，注释保留）
- `AvatarDropdown`：菜单项「个人设置」改为「设置」→ `navigate(首项)`；保留「修改密码」；「页面布局」Segmented 注释
- `layoutModeStorage.ts`：`loadLayoutMode()` 强制 `"minimal"`（读到的 `classic` 也归 minimal；经典分支注释保留）
- `sidebarNav.tsx`：注释 `admin-advanced` 项（key 保留在 `SIDEBAR_NAV_KEYS`）
- 极简模式 `Sidebar.tsx`：primary 追加 workbench/remote-desktop（沿用现有能力门控），移除 settings pane + paneToggle

## 5. 步骤执行表

| 步骤 | 内容 | 验证 | 状态 |
|---|---|---|---|
| S1 | 布局默认改极简（强制 minimal、注释经典开关、测试更新） | 测试绿；重启进极简 | ✅ 2026-10-19（tsc CLEAN；测试 5/5；见 6.1） |
| S2 | 主侧栏调整（primary 加工作台/远程桌面；移除 settings pane/paneToggle） | 极简侧栏 6 项且无设置组 | ✅ 2026-10-19（tsc CLEAN；产物同步 14:11:02；见 6.2） |
| S3 | 注释隐藏「应用设置」导航项 | 侧栏无应用设置；直接访问 `/admin/advanced` 仍可用 | ✅ 2026-10-19（见 6.3） |
| S4 | 设置中心外壳（settingsNav + SettingsCenterLayout + MainLayout 分流 + 返回） | 设置域内左侧分类导航、右侧页面正常、返回可用 | ✅ 2026-10-19（TDD 5 测试红→绿；tsc CLEAN；产物同步 14:24:17；见 6.4） |
| S5 | 账号分类页（抽 AvatarDropdown settingsBody）+ 用户栏菜单改造 | 「设置」进中心；修改密码/退出不变 | ✅ 2026-10-19（TDD 红→绿 5/5；tsc CLEAN；产物同步 14:41:56；见 6.5） |
| S6 | i18n + 完整验收 + 构建同步（+ 打包提交另议） | tsc/测试绿；用户实机验收 | ✅ 2026-10-19（双轴 code-review 并修复 6 项；tsc CLEAN；13/13 绿；产物同步 14:57:06；见 6.6） |

## 6. 问题与改动记录（随做随记）

### 2026-10-19 · 附加：Setup 向导模型步与 007 对齐（用户提出）

**背景**：007 只改了设置页（当时决定「向导先保留卡片」）。用户核对向导发现两处未对齐，要求修正：预置模型预填要去掉、测试连通后要自动拉列表。

**现状核对结论**：向导没有「默认模型」字段 ✓；但（a）预置模板模型仍会预填并勾选；（b）只有「测试连接」，**完全不拉模型列表**。

**后端**（`src/octop/api/routers/setup.py`）：
- `POST /setup/test-provider`：探测成功且 `type=openai` 时**同一响应附带 `models`**（一次点击 = 测连通 + 拉列表）
- 新增 `POST /setup/fetch-models`（probe token 鉴权、`SetupFetchModelsBody`）：模型列表为空时的直拉通道（此时拉列表即连通验证）
- 复用 `fetch_openai_compatible_models`，`py_compile` 通过

**前端**（`pages/Setup/steps/ModelStep.tsx` + `wizardClient.ts`）：
- 初始加载与 `applyPreset` 不再勾选/预填模板模型（`selectedModels: []`），模型区从空开始并提示「先填 Key，点测试自动拉取」
- 渲染列表改为仅 `extraPresetModels`（拉取结果 + 手动添加），删除模板模型展示；全选基于该列表
- `handleTest` 重写：有模型 → `testProvider`（附带 models 合并，默认全选）；无模型 → `fetchModels` 直拉并全选；两者成功都置 `testPassed`
- `collectPresetDraft` 改用 `extraPresetModels` 构建（不再引用模板模型）
- 新增 `mergeRemoteModels(models, target)`（preset → `extraPresetModels`；custom → `customModels`，去重 + 默认勾选）
- i18n：`wizard.model.fetchSuccess` / `fetchNoNew` / `fetchEmptyHint`（zh/en）

**验证**：`tsc` CLEAN；`py_compile` 通过；前端产物与 `setup.py` 已同步用户绿包（16:13:42 / 16:09:05）。
**验证限制**：向导仅在 setup 未完成时出现；当前实例已完成 setup，需新装（或清空 `~/.octop`）才能实测。

### 2026-10-19 · S4 补充：用户栏「设置」入口（提前自 S5）

用户实测反馈「没有任何能进设置的入口」（S4 只做了设置域内的左侧导航，入口在 S5）。

- `components/AvatarDropdown.tsx`：新增菜单项「设置」（`Settings2` 图标，置于「个人设置」上方）→ `openSettingsCenter()` = `navigate(firstSettingsPath)`；`firstSettingsPath` 由 `buildSettingsNav(can)` 取第一个可访问项（普通用户落到个性化，管理员/有权限者按权限）。
- **临时状态**：原「个人设置」Drawer 入口暂留（账号信息/头像/语言/配色/SSO 的过渡入口），S5 完成账号分类页后移除该临时项；「修改密码」按用户要求保持不动。
- 验证：`tsc` CLEAN；构建产物同步绿包（14:31:10）。

### 2026-10-19 · S5 账号分类页 + 用户栏收口（TDD）

**TDD（先红后绿）**：`settingsNav.test.ts` 增加「账号组」期望——分组顺序 `account → personal → collab → admin → system`；权限受限场景下 `account` 与 `personalization`（`perm:"any"`）仍保留。先红 2/5（账号组缺失），实现后 **5/5 绿**。

**新增**：
- `pages/Settings/Account/index.tsx`：账号设置页（`PageShell` + 身份/头像 `ProfileAvatarPicker`/显示名称保存/语言 `Segmented`/配色 `PaletteSwitcher`/SSO 绑定列表），状态与请求全部就地持有（`useCurrentUser`/`useSetCurrentUser` + `authApi` + `preferencesApi`），复用 `AvatarDropdown.module.less` 的 `settings*` 样式零视觉漂移。
- `routes/index.tsx`：注册 `/settings/account`（lazy）。
- `layouts/settingsNav.ts`：新增 `account` 组（`perm: "any"`，任何登录用户可见）。
- i18n：`settingsCenter.*`（title/account/accountTitle/accountSubtitle/groupAccount/groupPersonal/groupCollab/groupAdmin/groupSystem/noAccess/forbidden）zh/en 各 13 条（原计划 S6，提前落地）。

**AvatarDropdown 瘦身**（账号能力整体迁出）：
- 删除 `settingsBody`（8166 字符）、账号 Drawer、`settingsOpen/saving/ssoProviders/ssoBindingKind/profileForm`、`handleSaveProfile/handleLocaleChange/handleBindOauth/handleUnbindOauth`、两段 SSO useEffect、菜单「个人设置」项
- 清理 imports（Segmented/preferencesApi/applyUserLocale/ssoPopup/PaletteSwitcher/ProfileAvatarPicker/渠道图标等 12 项）
- **保留**：「修改密码」Drawer（用户明确要求不动）、退出登录、外观切换、自定义导航、「设置」入口（`Settings2`）
- `onUserChange` prop 保留但组件内不再使用（标注兼容）

**验证**：`tsc` CLEAN；`settingsNav` 5/5 + `layoutModeStorage` 5/5 绿；构建产物同步绿包（14:41:56）。

### 2026-10-19 · S6 + 双轴 code-review（Standards × Spec，Matt Pocock 技能）

**评审基点**：`8144d9f6`（上次提交）→ 工作区改动（diff 导出 `.artifacts/review-008.diff`，74470 字节）+ 6 个新增文件。Standards 源：`AGENTS.md` / `CONTRIBUTING.md` / `CONTEXT.md` + Fowler 坏味道基线；Spec 源：本文档。

**Spec 轴发现（4 偏离 + 2 scope creep）与处置**：
| # | 发现 | 处置 |
|---|---|---|
| 1 | 「页面布局」开关是删除而非注释（违反 D5 可逆） | ✅ 账号页补回注释块（含恢复说明） |
| 2 | 移动端无设置分类导航（配置页不可达） | ✅ `SettingsCenterLayout` 新增 `variant="bar"`（返回 + 分组 Select），MainLayout 移动端设置域顶部渲染 |
| 3 | 返回按钮文案为「设置」而非「返回」 | ✅ 新 key `settingsCenter.back`（返回/Back），rail 与 bar 共用 |
| 4 | 入口落点记录过时（现恒落 /settings/account） | ✅ 本节记录更正：`account` 组为 `perm:"any"` 首组，所有人先落账号页 |
| 5 | `admin-advanced` 手写二次权限拦截（不可达、与 PERM 重复） | ✅ 删除 |
| 6 | 分组名「协作」vs 方案「应用与集成」 | ✅ 接受「协作」为最终命名（ACP 归协作，语义更准），方案文字随本记录生效 |

**Standards 轴发现（1 硬违规 + 若干坏味道）与处置**：
| 发现 | 处置 |
|---|---|
| CHANGELOG 未更新（CONTRIBUTING 硬要求） | ✅ `[Unreleased]` 补新增/变更/修复三节 |
| 权限闭包 `can` 在 rail 与菜单重复 | ✅ 抽 `canAccessSettings(user, perm)` 到 `settingsNav.ts`，两处共用 |
| 中文字面量 fallback（`t(key, "中文")`）与 `t(labelKey, labelKey)` 兜底 | ✅ 补齐 `settingsCenter.*` zh/en（含 back），改为纯 key 调用 |
| `onUserChange` 保留但无人用（Speculative Generality / Middle Man） | ✅ 从 props 与所有调用点删除（Sidebar 同步清理 `useSetCurrentUser`） |
| 注释死代码（AGENTS 建议删除孤儿 import） | ⚠️ 保留——**用户明确要求「注释可逆」**（D5），用户指令优先于该仓库规范；已在代码注释中标明恢复方式 |
| 重复 i18n key（account/accountTitle/groupAccount 同值） | 暂留（语义区分：页面标题/组标题/菜单项），不阻塞 |
| `minimalPane`/`saveLayoutMode` 成为无人读的写 | 暂留（经典模式可逆性依赖），台账记录 |

**测试**：`AvatarDropdown.displayName.test.tsx` 重写为 3 用例（菜单身份展示 / 「设置」跳转 `/settings/account` 且无抽屉 / 修改密码 Drawer footer 保留）——原用例依赖已删除的账号 Drawer。合计 **13/13 绿**（layoutMode 5 + settingsNav 5 + avatar 3）。

**验证**：`tsc` CLEAN；`npm run build` 通过；产物同步用户绿包（14:57:06）。

### 2026-10-19 · S1 布局默认改极简

- `layouts/layoutModeStorage.ts`：`loadLayoutMode()` 强制返回 `"minimal"`（原读取逻辑以注释保留；存储的 `classic` 一律忽略 → 老用户也进极简）
- `context/LayoutModeContext.tsx`：createContext 默认值 `classic → minimal`（注释保留原值）
- `components/AvatarDropdown.tsx`：个人设置 Drawer 内「页面布局」Segmented 整段注释（含相关 import 与 `useLayoutMode()` 解构，注释保留可逆）
- `layouts/layoutModeStorage.test.ts`：断言改为默认 minimal / 忽略存储 classic / invalid → minimal
- 验证：`npx tsc -b` CLEAN；`layoutModeStorage.test.ts` **5/5 绿**（首轮 1 个旧断言 `classic` 失败，已改）

### 2026-10-19 · S2 主侧栏调整

- `layouts/Sidebar.tsx`：
  - 极简主栏 items = 未分组 4 项（对话/专家/自动化/Token 统计）+ **控制组的 工作台/远程桌面**（`minimalPrimaryItems`，沿用原能力门控）
  - 删除 `minimalSettingsPane` 整块（设置分组不再出现在侧栏）
  - 删除 `paneToggle`（`SidebarMinimalPaneToggle` import 注释保留）、`settingsPaneLabel`/`firstNamed`/`groupedItems`/pane 兜底 useEffect
  - `minimalPane` 解构移除；records pane 显示条件简化为 `!isRailCollapsed`；两处 `overflow: isMinimal && minimalPane==="records" ? hidden : auto` → `isMinimal ? hidden : auto`
  - 折叠态 icon rail 只画 `minimalPrimaryItems`
- 中间态提醒：S2 后设置类页面暂无侧栏入口（S4/S5 设置中心接入），属预期。
- 验证：`npx tsc -b` CLEAN；构建产物同步用户绿包（14:11:02）。

### 2026-10-19 · S3 隐藏「应用设置」导航项

- `layouts/sidebarNav.tsx`：`adminItems.push({ key: "admin-advanced", … })` 整块**注释**（含 `SlidersHorizontal` import）；`SIDEBAR_NAV_KEYS` / `pathToKey` / 后端白名单保持不变（持久化契约）。
- 直接访问 `/admin/advanced` 仍可用（仅入口隐藏）。

### 2026-10-19 · S4 设置中心外壳（Matt Pocock TDD）

**Seam（先定后测）**：`layouts/settingsNav.ts` 纯函数——`isSettingsPath(pathname)`（路径归类）与 `buildSettingsNav(can)`（权限过滤后的分组导航数据）。组件层不做单测（沿用 007 做法：纯逻辑 TDD + 组件靠 tsc/实测）。

**TDD（红→绿）**：`settingsNav.test.ts` 5 用例，先红（模块不存在，collect 阶段失败），实现后 **5/5 绿**：
1. 设置域包含配置页（/admin/models、/personalization/skills、/admin/advanced、/settings/account）
2. 排除工作区与相似前缀（/chat、/workbench、/remote-desktop、`/admin/models-extra` 段边界安全）
3. 全权限用户分组顺序稳定（personal → collab → admin → system），且不含 workbench/remote-desktop
4. 仅 models 权限 → 只留「模型」且只留 admin 组
5. 全无权限 → 空数组

**实现**：
- `layouts/settingsNav.ts`：`SETTINGS_PATHS` 前缀集合（含 `/settings/account` 预留）+ `SETTINGS_NAV_GROUPS`（personal/collab/admin/system，复用 `nav.*` labelKey，`SettingsPerm = PermissionKeys | "any"`）
- `layouts/SettingsCenterLayout.tsx`：左侧 rail（返回按钮 → /chat、分组标题、图标映射、active 判定——个性化按前缀匹配、底部保留 `AvatarDropdown`）；权限 can = any/admin/userCanAny
- `layouts/SettingsCenterLayout.module.less`：rail 220px（`--fn-sidebar-bg` / `--fn-sidebar-item-hover` / `--fn-radius-md`）
- `layouts/MainLayout/index.tsx`：`inSettings = isSettingsPath(currentPath)`；**桌面端**设置域渲染 `SettingsCenterLayout` 取代 `Sidebar`（并隐藏 RailEdgeControl）；**移动端维持原抽屉侧栏**（避免 220px rail 挤压小屏）
- 验证：`tsc` CLEAN；`settingsNav.test.ts` 5/5 + `layoutModeStorage.test.ts` 5/5 全绿；构建产物同步绿包（14:24:17）。
