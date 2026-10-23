# 005 · 设置中心「个人」分栏改版

> 状态：P1 已实施，产物已同步，待实机验收（2026-10-23）
> 定位：设置中心「个人」分组与个性化页 tab 条存在入口重叠，本文件按条目逐项解耦，一条一定案、一条一验收。
> 关联：`001-ui-changes.md`（UI 总台账，本文件在其 §0 索引登记）、`003-settings-ui-revamp.md`（设置中心外壳与分类结构）

## 1. 需求

| # | 内容 | 分诊 | 状态 |
|---|---|---|---|
| P1 | 个性化页面的「通道」tab 与设置中心左侧栏的「通道」是同一页面的两个入口；移除 tab，功能只由左侧栏承载 | 纯前端，后端零改动 | 已实施，待实机验收（2026-10-23，§5） |
| P2 | 个性化页 tab 条混装「能力配置」与「数据资产」；把「记忆」摘出，作为设置中心左侧栏「个人」分区的独立条目，位置在「个性化」与「通道」之间 | 前端为主；后端仅同步侧边栏 key 白名单 | 已实施，待实机验收（2026-10-23，§8） |
| P3 | 个性化页「MBTI」tab 入口隐藏，组件与逻辑保留 | 纯前端，后端零改动 | 已完成并同步（2026-10-23，§9） |

## 2. 现状实证（2026-10-23 核对）

| 事实 | 位置 |
|---|---|
| 设置中心左侧栏「通道」项的 `path` 为 `/personalization/channels` | `layouts/settingsNav.ts:87-92` |
| 个性化页 tab 集合包含 `channels`，路径同为 `/personalization/channels` | `pages/Agent/Personalization/index.tsx:29-46` |
| 两处渲染的是同一个组件 `<ChannelsPanel agentId={activeAgentId} />` | `Personalization/index.tsx:250-260` |
| 页面外壳为同一个 `PageShell`，标题「个性化 / 通道」，副标题复用 `personalization.description` | `Personalization/index.tsx:98-122` |
| `/channels` 当前只是重定向到 `/personalization/channels` | `routes/index.tsx:175-178` |
| `pages/Agent/Channels/index.tsx` 只做 re-export，没有页面壳 | 该文件全文 |
| `usePathTabs` 遇到不属于 tab 集合的路径段时，会跳回已保存的 tab 或默认 tab | `hooks/usePathTabs.ts:72-95` |
| 权限映射已同时覆盖 `/channels` 与 `/personalization/channels` | `utils/permissions.ts:169-175` |

结论：两者不是「功能相同」，而是同一 URL 的同一渲染结果，重复的只有入口。直接删 tab 而不改路径会导致左侧栏「通道」被 `usePathTabs` 判定为非法段并跳回技能页，因此路径必须同步迁移。

## 3. 决策记录

| # | 决策点 | 结论 | 日期 |
|---|---|---|---|
| D1 | 通道页承载路径 | 新路径 `/channels`；`/personalization/channels` 保留为 302 式重定向到 `/channels`，旧书签与历史链接不断 | 2026-10-23 |
| D2 | 通道页副标题 | 「配置当前专家的消息通道」，新增键 `channels.pageSubtitle` | 2026-10-23 |
| D3 | 团队专家可见性 | 保持现状：通道页对团队专家开放（`showTeams` 含通道） | 2026-10-23 |
| D4 | 个性化页 | 删除 `channels` tab，副标题去掉「通道」二字 | 2026-10-23 |
| D5 | 技能相关（技能独立成栏、技能包全局/挂载语义） | 本轮不动，见 §7 | 2026-10-23 |

## 4. 技术方案

### 4.1 通道页页面壳

`pages/Agent/Channels/index.tsx` 由 re-export 改为真实页面组件，结构与个性化页的通道分支完全一致：

- `PageShell`：`title={t("channels.title")}`、`subtitle={t("channels.pageSubtitle")}`、`agentScoped`、`showTeams`、`fill={!isMobile}`
- 内容：`<div className={pageShellStyles.fillChild}><ChannelsPanel agentId={activeAgentId} /></div>`
- `ChannelsPanel` 组件本身不改，其对外导出保持可用

### 4.2 路由

| 路由 | 改动 |
|---|---|
| `/channels` | 由重定向改为渲染新页面 |
| `/personalization/channels` | 新增 `<RedirectPreserveSearch to="/channels" />`，位于 `/personalization/*` 之前 |
| `pathToKey` | 增加 `"/channels": "channels"`，保留既有 `"/personalization/channels"` |
| `prefetch.ts` | 增加 `/channels` 预取 |

### 4.3 导航

- `settingsNav.ts`：「个人」组通道项 `path` 改为 `/channels`；`SETTINGS_PATHS` 增加 `/channels`，使该页继续在设置中心外壳内渲染
- `SettingsCenterLayout.tsx`：`isItemActive` 对 `/personalization/skills` 的特判不变；`/channels` 走通用前缀匹配，无需改动
- `sidebarNav.tsx`：主侧边栏通道项 `path` 同步改为 `/channels`（该项当前不渲染，保持一致性，避免日后启用时指向失效路径）

### 4.4 个性化页删减

`pages/Agent/Personalization/index.tsx` 删除以下内容：

| 项 | 位置 |
|---|---|
| `PersonalizationTab` 联合类型中的 `channels` | :29-36 |
| `PERSONALIZATION_TABS` 中的 `channels` | :38-46 |
| `TAB_ICONS.channels` | :48-56 |
| `isAllowed` 中的 `channels` 分支 | :64-70 |
| `showTeams` 中的 `channels`，只留 `memory` | :101 |
| bridge 提示中的 `channels` 分支 | :129-138 |
| `isMounted("channels")` 渲染块 | :250-260 |
| 对应 import（`ChannelsPanel`、`Waypoints`） | :10 / :26 |

同时修改 `personalization.description` 文案，去掉「通道」；`personalization.tabs.channels` 键保留不删，避免多语言文件产生无意义差异。

### 4.5 不动的部分

- 后端与 API 零改动
- `ChannelsPanel`、`useChannels`、通道相关组件零改动
- `utils/permissions.ts` 的权限映射已覆盖新路径，不改
- `personalization.tabs.channels`、`channels.description` 等既有 i18n 键保留

## 5. 步骤执行表

| 编号 | 事项 | 验证口径 | 状态 |
|---|---|---|---|
| S1 | 新页面壳 + 路由迁移 | `npx tsc -b` 零错误；`/channels` 渲染通道页，`/personalization/channels` 跳转到 `/channels` | ✅ 2026-10-23（tsc EXIT=0） |
| S2 | 导航与路径同步（settingsNav / SETTINGS_PATHS / sidebarNav / prefetch） | 左侧栏「通道」高亮正确，页面仍在设置中心外壳内；`/channels` 直接访问不落 404 | ✅ 2026-10-23（tsc EXIT=0；实机项随 S5 验收） |
| S3 | 个性化页删除 channels tab 与副标题文案 | tab 条剩 6 项；`/personalization/channels` 不再停留在个性化页 | ✅ 2026-10-23（tsc EXIT=0；实机项随 S5 验收） |
| S4 | 测试复核 | `controlAdminPath.test.ts` 既有断言（`/personalization/channels` → `channels` 权限）仍成立；`npx vitest run` 相关文件通过 | ✅ 2026-10-23（3 文件 22 测试通过；`sidebarNav.test.ts` 既有失败不在名单内新增） |
| S5 | 构建与实机验证 | `npm run build` 通过；产物同步至两处便携包目录；重启客户端后逐项验收 §6 | 构建与同步 ✅；实机验收待用户重启客户端后确认 |

## 6. 验收口径

1. 设置中心左侧栏只剩一条「通道」；个性化页 tab 条不再出现「通道」
2. 左侧栏点「通道」进入通道页，标题「通道」，副标题「配置当前专家的消息通道」
3. 通道卡片列表、开关、刷新、「更多通道」等交互与改造前一致
4. 团队专家进入通道页行为与改造前一致（不出现「此页请选择专家」空态）
5. 手动访问 `/personalization/channels` 落到 `/channels`
6. 浏览器历史中保存的个性化 tab 为通道时，下次进入个性化页停在该 tab 不存在的合法 tab 上，不出现白屏

## 7. 范围外与后续待决

| # | 事项 | 现状 |
|---|---|---|
| Q1 | 技能独立成栏：把个性化页的「技能」搬为左侧栏独立条目 | 方案讨论过两轮，未定案；关键分歧在技能包的管理语义（全局包与按专家挂载） |
| Q2 | 技能包的全局定位与挂载入口 | 后端模型为「全局包 + 每专家 `skill_package_ids` 引用」，前端待定如何呈现 |
| Q3 | 「挂载到全部专家」批量操作 | 未立项 |
| Q4 | 插件从个性化解耦 | 2026-10-23 评估后不动：管理页的开关是全局启用，个性化页的开关是对当前专家启用，同页并存会混淆两级语义 |
| Q5 | MBTI | 入口已隐藏（§9），组件与逻辑保留 |

## 8. P2 · 记忆解耦（2026-10-23）

### 8.1 需求

个性化页 tab 条混装两类内容：「技能 / 子智能体 / 工具 / 插件」是能力配置，「记忆」是数据资产。把记忆摘出，作为设置中心左侧栏「个人」分区的独立条目，位于「个性化」与「通道」之间。

### 8.2 现状实证

| 事实 | 位置 |
|---|---|
| 个性化页 memory 分支渲染 `<MemoryPanel agentId={activeAgentId} />`，桌面用 `fillChild` 包裹，移动端 `fill={false}` | `Personalization/index.tsx:220-233` |
| `showTeams` 当前仅由 memory 触发（团队专家可进入记忆页） | `Personalization/index.tsx:86` |
| `MemoryPanel` 自包含，props 仅 `{ agentId, fill }` | `pages/Agent/Memory/MemoryPanel.tsx:117-126` |
| `/memory` 当前只是重定向到 `/personalization/memory` | `routes/index.tsx` |
| 主侧边栏与设置中心左栏各自维护一份分组 key 清单 | `layouts/sidebarNav.tsx:110-127`、`layouts/settingsNav.ts:40-54` |
| i18n 已有 `memory.title`（记忆）与 `memory.description` | `locales/zh.json:4012-4014` |

### 8.3 决策

| # | 决策点 | 结论 |
|---|---|---|
| D6 | 承载路径 | 新路径 `/memory`；`/personalization/memory` 保留重定向 |
| D7 | 导航位置 | 设置中心「个人」分区第二项，位于「个性化」之后、「通道」之前 |
| D8 | 主侧边栏 | 同步增加「记忆」分组项，两套导航保持一致 |
| D9 | 页面标题与副标题 | `memory.title` 与 `memory.description`，不新增 i18n 键 |
| D10 | 团队专家 | 保持现状，记忆页对团队专家开放（`showTeams`） |
| D11 | 个性化页 | 删除 memory tab；`showTeams` 随之移除（此后恒为 false） |

### 8.4 技术方案

| 文件 | 改动 |
|---|---|
| `pages/Agent/Memory/index.tsx`（新建） | 页面壳：`PageShell(title=memory.title, subtitle=memory.description, agentScoped, showTeams, fill={!isMobile})`；内容 `<MemoryPanel agentId={activeAgentId} fill />`，移动端 `fill={false}`，桌面用 `fillChild` 包裹，与个性化页原分支一致 |
| `routes/index.tsx` | 新增 `MemoryPage` 懒加载；`/memory` 由重定向改为渲染；新增 `/personalization/memory` → `/memory` 重定向（置于 `/personalization/*` 之前）；`pathToKey` 的 `/memory` 由 `personalization` 改为 `memory` |
| `layouts/settingsNav.ts` | `SETTINGS_PATHS` 增加 `/memory`；「个人」组在个性化后插入 `{ key: "memory", path: "/memory", labelKey: "nav.memory", perm: "any" }` |
| `layouts/SettingsCenterLayout.tsx` | `ICONS` 增加 `memory`（`Notebook` 图标） |
| `layouts/sidebarNav.tsx` | `SIDEBAR_NAV_KEYS` 与 `SIDEBAR_GROUPED_NAV_KEYS` 增加 `memory`；`settingsItems` 在个性化后插入记忆项 |
| `routes/prefetch.ts` | `/memory`、`/personalization/memory` 的预取目标改为 `pages/Agent/Memory` |
| `pages/Agent/Personalization/index.tsx` | 删除 memory tab：类型、`PERSONALIZATION_TABS`、`TAB_ICONS.memory`、渲染块、`MemoryPanel` 与 `Notebook` import；`showTeams` 变量与 prop 一并删除 |
| `layouts/settingsNav.test.ts` | 全权限用户的导航路径断言补入 `/memory` |

不动的部分：后端与 API、`MemoryPanel` 内部、`personalization.tabs.memory` 键、权限映射（`/memory` 无需权限）。

### 8.5 步骤执行表

| 编号 | 事项 | 验证口径 | 状态 |
|---|---|---|---|
| M1 | 记忆页页面壳 + 路由迁移 | `npx tsc -b` 零错误；`/memory` 渲染记忆页 | ✅ 2026-10-23（tsc EXIT=0） |
| M2 | 导航同步（settingsNav / SETTINGS_PATHS / sidebarNav / ICONS / prefetch） | 左栏「个人」分区出现「记忆」且位置正确，点击高亮正确 | ✅ 2026-10-23（tsc EXIT=0；含后端 `preferences.py` 白名单 +1） |
| M3 | 个性化页删除 memory tab | tab 条剩 4 项（技能 / 子智能体 / 工具 / 插件）；`/personalization/memory` 落到 `/memory` | ✅ 2026-10-23（tsc EXIT=0） |
| M4 | 测试复核 | `settingsNav.test.ts` 顺序断言更新后通过；`sidebarNav.test.ts` 既有失败不新增 | ✅ 2026-10-23（4 文件 24 通过；修正 `sidebarNavLayout.test.ts` 目录顺序断言） |
| M5 | 构建与实机验证 | `npm run build` 通过；产物同步两处便携包；重启客户端后按 §8.6 验收 | 构建与同步 ✅；实机验收待重启客户端后确认 |

### 8.6 验收口径

1. 设置中心左侧栏「个人」分区依次为：个性化 / 记忆 / 通道 / 连接器 / 技能包 / 知识库
2. 记忆页标题「记忆」，内容与个性化页原记忆 tab 一致，团队专家可正常进入
3. 个性化页 tab 条为 4 项，不再出现「记忆」
4. 手动访问 `/personalization/memory` 落到 `/memory`
5. 记忆页内概览、候选、日记、设置等子 tab 交互与改造前一致

## 9. P3 · MBTI 入口隐藏（2026-10-23）

| 项 | 做法 |
|---|---|
| 入口 | 个性化页 tab 条移除「MBTI」，仅此一处 |
| 保留 | `PersonalizationTab` 类型、`TAB_ICONS.mbti`、`isMounted("mbti")` 渲染块、`MBTISelector` / `MBTITest` 组件、`/mbti` 与 `/personalization/mbti` 路由、专家页的人格标签与菜单入口 |
| 可逆方式 | `PERSONALIZATION_TABS` 中 `"mbti",` 与顶部 `MBTISelector` import 各以注释保留，恢复时取消注释；渲染块整体包在 JSX 注释内 |
| 验证 | `npx tsc -b` 零错误；`npm run build` 通过；产物同步两处便携包 |
