# 005 · 设置中心「个人」分栏改版

> 状态：P1 已实施，产物已同步，待实机验收（2026-10-23）
> 定位：设置中心「个人」分组与个性化页 tab 条存在入口重叠，本文件按条目逐项解耦，一条一定案、一条一验收。
> 关联：`001-ui-changes.md`（UI 总台账，本文件在其 §0 索引登记）、`003-settings-ui-revamp.md`（设置中心外壳与分类结构）

## 1. 需求

| # | 内容 | 分诊 | 状态 |
|---|---|---|---|
| P1 | 个性化页面的「通道」tab 与设置中心左侧栏的「通道」是同一页面的两个入口；移除 tab，功能只由左侧栏承载 | 纯前端，后端零改动 | 方案已定，待实施 |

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
