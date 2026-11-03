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
| P4 | 个性化页新增「个人资料」面板：AI 对你的称呼、AI 的名字、人设描述、自定义指令；设定为使用者级，新建与运行中的 Agent 均同步 | **跨端**：前端新面板 + 后端偏好字段与启动注入 | 方案已定，待实施（§10） |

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

## 10. P4 · 个性化「个人资料」面板（方案已定，待实施）

### 10.1 需求

在个性化页新增一个 tab，承载四项可编辑内容：

| 项 | 说明 |
|---|---|
| AI 对你的称呼 | Agent 怎么称呼使用者 |
| AI 的名字 | Agent 的自称 |
| AI 的人设 / 人格描述 | Agent 的深层人格设定 |
| 自定义指令 | 使用者希望 Agent 始终遵循的规则 |

这四项是**使用者级设定**，不是单个专家的设定。改一次，新建的 Agent 与正在运行的 Agent 都同步。

### 10.2 现状实证（2026-10-23 核对）

| 事实 | 位置 |
|---|---|
| 用户级偏好以 JSON 存于 `users.preferences_json`，已有 GET/PATCH 接口 | `api/routers/preferences.py:147-215`、`api/modules/preferences.ts` |
| 现有偏好键只有 locale / 书签 / 模型 / 推理档 / 时区 / 侧边栏布局，无任何人设字段 | `infra/users/preferences.py:14-19` |
| harness 默认记忆文件清单为 `AGENTS.md / MEMORY.md / USER.md / SOUL.md`，只加载**实际存在**的文件 | `octop_harness/backends/workspace.py:80`、`memory_paths():1234-1240` |
| 该清单在构建对话图谱时被读入 system prompt | `octop_harness/agent.py:1255` |
| 未完成引导（无 `.bootstrapped`）的 Agent 强制 `memory=()`，任何记忆文件都不加载 | `infra/agents/manager.py:3660-3664` |
| `USER.md` 内置模板分「关于我（Agent）」与「关于用户」两个区块，各自有 `- **名字：**` 字段 | `octop_harness/builtin/md_files/zh/USER.md` |
| 自建 Agent 的初始模板只有 AGENTS / BOOTSTRAP / MEMORY / PROACTIVE / USER，**没有 SOUL.md** | `octop_harness/builtin/md_files/zh/` 目录 |
| 内置专家的 SOUL.md 来自专家模板目录复制 | `infra/agents/experts/catalog.py:214` `seed_expert_directory` |
| 每个 Agent 的 system prompt 以固定前缀开头，内含「默认名字叫小元，用户给你起了别的名字就用用户的」 | `infra/agents/global_identity.md` |
| 工作区文件读写走 `BackendWorkspace`，写用 `awrite_text(path, content, force=True)` | `api/routers/skills.py:139-144` |
| HTTP 侧写文件要求 Agent 处于运行态 | `api/routers/workspace.py:173-186`（`require_running_workspace`） |
| 启动链路 `_start_agent → acreate_agent → _post_start_agent`；重建链路 `_reload_agent → arebuild_agent → _post_start_agent` | `manager.py:2929-2980`、`3252-3272` |
| 批量并发重载已有内部方法 | `manager.py:1802` `_reload_agents` |
| 单个重载的公共入口 `POST /agents/{id}/reload` 调用 `agent_registry.reload` | `api/routers/agents.py:548-560` |
| 前端保存文件后「写盘 + reload」已有范例 | `pages/Experts/components/FileEditModal.tsx:92-100` |

### 10.3 决策

| # | 决策点 | 结论 |
|---|---|---|
| D12 | 设定作用域 | 使用者级，全局一份，存 `preferences_json`，不跟随单个专家 |
| D13 | 存储位置 | 复用 `users.preferences_json`，新增四个键；不新建表、不新建配置文件 |
| D14 | USER.md 写入粒度 | 只替换「关于我（Agent）」与「关于用户」区块内的 `名字` 字段值，其余内容原样保留 |
| D15 | 人设描述写入条件 | 仅在 `SOUL.md` **不存在**时创建；已有 SOUL.md 的（内置专家）不写 |
| D16 | 自定义指令写入方式 | 追加/替换 `AGENTS.md` 末尾的 `## 自定义指令` 段落，段落外正文一字不动 |
| D17 | 生效时机 | Agent 启动（含新建）时应用；保存设定后对所有运行中的 Agent 触发重载 |
| D18 | 未完成引导的 Agent | 文件照写（幂等），待引导完成后自然生效；面板不做阻断 |
| D19 | 编辑形态 | 卡片点「编辑」打开单字段弹窗（普通输入控件），不做整文件 Markdown 编辑 |

### 10.4 数据模型

`preferences_json` 新增四个键：

```json
{
  "profile_ai_name": "小元",
  "profile_user_name": "老赖",
  "profile_persona": "你是一个……（多行）",
  "profile_custom_instructions": "- 回答先给结论\n- 不要用敬语"
}
```

| 键 | 类型 | 上限 | 说明 |
|---|---|---|---|
| `profile_ai_name` | string \| null | 40 字符 | Agent 自称 |
| `profile_user_name` | string \| null | 40 字符 | 对使用者的称呼 |
| `profile_persona` | string \| null | 4000 字符 | 人设全文 |
| `profile_custom_instructions` | string \| null | 1500 字符 | 自定义指令 |

四个键都允许 `null`（表示未设置），保存时按 `model_fields_set` 判断，与现有 timezone / sidebar_nav 的处理方式一致。空白字符串与 `null` 等价，均视为清除该键；写入与读取都会去掉首尾空白。

### 10.5 应用规则（`apply_global_profile`）

新增 `infra/users/profile.py`，对外一个入口：

```
async def apply_global_profile(workspace, profile) -> None
```

内部按文件分别处理，全部幂等（内容相同则不写盘）。

**USER.md**

1. 不存在 → 用 Octop 内置模板（与 harness 模板同构，含两个区块）初始化
2. 解析区块：`## 关于我（Agent）` 到下一个 `## ` 之间为 Agent 区，`## 关于用户` 到下一个 `## ` 之间为用户区
3. 在区块内定位 `- **名字：**` 行，替换 `**名字：**` 之后的值为目标值（`profile_ai_name` → Agent 区，`profile_user_name` → 用户区）
4. 区块或字段缺失 → 在对应区块末尾补一行 `- **名字：** 值`；区块整体缺失 → 文件末尾补区块
5. 名字按单行写入；输入含换行或连续空白时压成单个空格，避免破坏列表结构

**SOUL.md**

1. 文件已存在 → 跳过，不做任何修改
2. 不存在且 `profile_persona` 非空 → 写入人设全文
3. 不存在且 `profile_persona` 为空 → 不创建

**AGENTS.md**

1. 文件不存在 → 以 `## 自定义指令` 为唯一内容创建（正常情况由 harness 模板创建，此处仅兜底）
2. 已存在 `## 自定义指令` 段落 → 用新内容替换该段落到文件末尾或下一个 `## ` 之间的部分；指令为空则删除该段落
3. 不存在该段落 → 在文件末尾追加

### 10.6 后端改动

| 文件 | 改动 |
|---|---|
| `infra/users/preferences.py` | 新增四个键常量与 `get_profile_from_json` / `merge_profile_json` 读写函数 |
| `api/routers/preferences.py` | `PreferencesResponse` 与 `PatchPreferencesBody` 增四个字段；`at_least_one_field` 校验集合补充；`_response` 与 PATCH 分支处理；保存后触发重载 |
| `infra/users/profile.py`（新建） | `apply_global_profile` 与三个文件的解析写入逻辑 |
| `infra/agents/manager.py` | `_start_agent` 与 `_reload_agent` 在 `acreate_agent` / `arebuild_agent` **之前**调用 `_project_profile_into_workspace(row)`（此时 workspace 可由 `_backend_workspace_for_row(row)` 取得，模板 seed 不覆盖已存在文件，图谱构建可读到新内容）；团队 Host 跳过；失败只记日志，不阻断启动 |
| `infra/agents/manager.py` | 新增公共方法 `apply_profile_to_all(user_id)`：筛出该用户运行中、非团队 Host 的 Agent，逐个 `_schedule_reload` 排队，不阻塞 HTTP 响应 |

写入时机必须放在建图谱之前：`_post_start_agent` 在图谱构建之后才执行，放那里会导致本次重载仍读旧内容。

### 10.7 前端改动

| 文件 | 改动 |
|---|---|
| `pages/Agent/Personalization/index.tsx` | 新增 `profile` tab，置于 `PERSONALIZATION_TABS` 首位并作为默认 tab |
| `pages/Agent/Personalization/components/ProfilePanel.tsx`（新建） | 三张卡片 + 自定义指令区；卡片点击打开单字段弹窗；保存调用 `preferencesApi.patch` |
| `api/modules/preferences.ts` | `UserPreferences` / `PatchPreferencesBody` 增四个字段 |
| `locales/zh.json` / `en.json` | 新增 `personalization.tabs.profile`、卡片标题、空状态、弹窗与校验文案 |

面板结构：

```
卡片 1  AI 对你的称呼      值或「暂无内容，点击编辑添加」  [编辑]
卡片 2  AI 的名字          值或「暂无内容，点击编辑添加」  [编辑]
卡片 3  AI 的人设 / 人格    值摘要（超过 N 行折叠）        [编辑]
自定义指令                 文本域（1500 字计数）+ [保存]
```

保存成功后提示「已保存，正在同步到所有专家」，并静默拉取一次偏好以回显。

### 10.8 步骤执行表

| 编号 | 事项 | 验证口径 | 状态 |
|---|---|---|---|
| N1 | `infra/users/profile.py`：三个文件的解析与应用 | 单元测试覆盖：USER.md 只改名字字段、区块缺失时补写、SOUL.md 存在时不覆盖、AGENTS.md 段落替换与追加、重复应用不产生重复内容 | ✅ 2026-10-23（16 个用例；ruff / ruff format / mypy 通过；双轴审查问题已整改，见 §10.11） |
| N2 | preferences 四个字段的读写 | `uv run pytest tests/unit -k preferences` 通过；PATCH 后 GET 能取回 | ✅ 2026-10-23（infra 3 个用例 + API 2 个用例；ruff / format / mypy 通过） |
| N3 | 启动与重载链路接入 | 手工验证：新建 Agent 后 USER.md 名字已写入；修改偏好后 `POST /agents/{id}/reload`，下一轮对话能感知新名字 | ✅ 2026-10-23（`_apply_global_profile` 抽出；`_start_agent` / `_reload_agent` 建图谱前调用；3 个用例含端到端启动；ruff / format / mypy 通过） |
| N4 | 保存后批量重载 | 改偏好后，运行中的 Agent 在下一轮对话使用新内容；停止态的 Agent 不报错 | ✅ 2026-10-23（`apply_profile_to_all` 只挑 `running`；PATCH 保存后触发，异常只记日志；单测 + 集成各 1 条） |
| N5 | 前端面板 | `npx tsc -b` 零错误；三张卡片读写正确；自定义指令保存后 AGENTS.md 段落正确更新 | ✅ 2026-10-23（`ProfilePanel` + 3 个组件测试：空态、卡片保存、自定义指令保存；AGENTS.md 段落更新由 N1 覆盖，实机在 N6 复核） |
| N6 | 回归与实机 | `npx vitest run` 相关文件通过；构建后同步两处便携包；重启客户端按 §10.9 验收 | 构建与同步 ✅ 2026-10-23（前端产物 + 四个 `.py` 已同步两处便携包，旧 pyc 清除）；实机验收待重启客户端 |

### 10.9 验收口径

1. 个性化页首个 tab 为「个人资料」，进入即可见三张卡片与自定义指令区
2. 设置「AI 对自己的称呼」与「AI 的名字」后，所有 Agent 的 `USER.md` 对应字段被更新，Agent 原有内容（如沟通偏好、雷区）保留
3. 内置专家的 `SOUL.md` 内容不因设置人设描述而改变
4. 自建 Agent 在设置人设描述后出现 `SOUL.md`，内容为人设全文
5. 自定义指令保存后，`AGENTS.md` 末尾出现 `## 自定义指令` 段落，原有正文不变；清空指令后该段落消失
6. 新建 Agent 自动带上四项设定，无需再设置一次
7. 修改设定后，运行中的 Agent 在下一轮对话按新设定回应
8. 未完成引导的 Agent 不报错，设定在其完成引导后生效

### 10.10 风险与边界

| 项 | 说明 |
|---|---|
| 与 Agent 自写内容冲突 | USER.md 只改名字字段，Agent 自行维护的其他行不受影响；但若 Agent 改写了「名字」行，下次启动会被全局设定覆盖，这是设计预期 |
| 远程后端 | 写入走 `BackendWorkspace`，对象存储类后端（COS / S3）正常生效；**OpenSandbox 沙箱 Agent 例外**：启动前解析工作区会降级为本地目录，沙箱内文件不会更新。这类 Agent 需另行处理，本轮不覆盖。写入失败只记日志，不影响启动 |
| 重载开销 | 保存设定会重启所有运行中的 Agent，正在进行的回合使用旧实例跑完，下一轮生效 |
| 团队 Host | 团队 Agent 拥有独立模板与工作区语义，本轮不注入，避免覆盖团队设定 |
| 长度限制 | 人设 4000 字、指令 1500 字；超限在接口层拒绝，前端同步提示 |
| 模板语言 | `USER.md` 初始化模板当前只有中文；英文界面使用者首次写入名字时会得到中文档案模板。未解决，需按 agent 语言选择模板，留待后续 |

## 10.11 N1 双轴审查记录（2026-10-23）

**Standards 轴**

| 发现 | 处理 |
|---|---|
| `GlobalProfile.is_empty()` 无调用、无测试，属死代码 | 删除 |
| `_write_name` 与 `apply_custom_instructions` 的「追加标题 + 空行 + 正文」逐行重复 | 抽 `_append_section` 共用 |
| `_write_name` 命名不表意 | 改名 `_set_section_name` |
| 中文段落常量与模板硬编码在 `infra/` | 接受：`USER.md` 本身是中文档案模板，语言切换留给 N3（见 §10.10） |
| `apply_user_md` 只是串联两次 `_set_section_name` | 接受：接口层可读性取舍，不为消除一层转发引入新类型 |

**Spec 轴**

| 发现 | 处理 |
|---|---|
| 段落替换、删除后与下一段落之间丢失空行 | 修复，补两条用例 |
| persona 未 strip，纯空白会写出空 `SOUL.md` | 修复，strip 后写入 |
| 名字含换行会破坏列表结构 | 修复，`_one_line` 压成单行，补用例 |
| 缺「AGENTS.md 不存在时创建」用例 | 补用例 |
| 幂等只在「内容不变」路径验证，未覆盖「补写区块之后」 | 补用例 |
| USER.md 不存在且两个名字都为空时不创建模板 | 接受：无内容可写时不产生空文件 |

## 10.12 N2 双轴审查记录（2026-10-23）

**Standards 轴**

| 发现 | 处理 |
|---|---|
| 字段长度上限写在路由层，与 infra 层 `MAX_REMOTE_BROWSER_BOOKMARKS` 的口径不一致 | 上限常量移入 `infra/users/profile.py`，路由改为引用 |
| `_PROFILE_FIELD_MAP` 与 `PROFILE_KEYS` 两套映射存在漂移风险 | 保留：API 字段名与领域字段名分开更易读；新增字段时两处必改是显式成本，不做隐式派生 |
| PATCH 中 `user_repo.get` 被调用多次 | 保留：沿用 timezone / sidebar_nav 的既有写法，本次不顺手重构 |
| `apply_global_profile` 尚无调用方 | 属 N3 范围，不计 |

**Spec 轴**

| 发现 | 处理 |
|---|---|
| 四个长度上限只有代码、没有用例 | 补「超限返回 422」「先 trim 再校验」两条用例 |
| `max_length` 作用在未 trim 的原文，含尾空格的合法值会被误拒 | 加 `field_validator(mode="before")` 先 trim 再校验 |
| 空白串视为清除，规格只写了 `null` | 保留：清空输入框即提交空串，属正常交互；§10.4 补充说明 |
| `merge_profile_json` 遇未知字段抛 `KeyError`，不是 `OctopError` | 保留：唯一调用点使用受控映射，未知字段不可能出现 |
| 读取侧把非字符串、空白值归一为 `None` | 保留：偏好 JSON 可能被手改，读侧容错优于抛错 |

## 10.13 N3~N5 双轴审查记录（2026-10-23）

**Standards 轴**

| 发现 | 处理 |
|---|---|
| 私有方法 `_apply_global_profile` 与公共方法 `apply_profile_to_all` 近名不同义 | 私有方法改名 `_project_profile_into_workspace` |
| `apply_profile_to_all` 返回 `int` 但调用方不使用 | 改为返回 `None`，并改成同步排队（`_schedule_reload`），不再阻塞 PATCH 响应 |
| `ProfilePanel` 全用内联样式，同目录组件都配 CSS Modules | 保留：仅四处布局与间距，内联可避免与 antd 默认样式的优先级竞争 |
| 自定义指令卡片重复了卡片的「标题 + 提示 + 值」结构 | 保留：内容形态不同（可编辑文本域 vs 只读值），抽象反而绕 |
| 四个 `profile_*` 字段散落在类型、常量、映射、文案中 | 保留：字段固定为四，派生抽象的收益低于可读性成本 |

**Spec 轴**

| 发现 | 处理 |
|---|---|
| 团队 Host 未被排除，会被写入 USER.md / AGENTS.md 并触发重载 | 修复：注入与批量重载两处都跳过团队 Host，补用例 |
| 四项全空时提前返回，清空自定义指令后 `## 自定义指令` 段落残留 | 修复：去掉提前返回；AGENTS.md 段落改为每次启动都对齐（空值即删除），补用例 |
| `apply_profile_to_all` 规格写的是 `(agent_ids)`，实现是 `(user_id)` | 更新规格：调用方只知道用户，内部自查表更合理 |
| 卡片 3 的「超过 N 行折叠」未实现 | 修复：人设卡片改用 antd `ellipsis={{ rows: 4, expandable: true }}` |
| 模板语言未按 agent 语言选择 | 未解决，记入 §10.10 |
| 保存提示文案与规格草稿不同 | 保留现文案：实际是下一轮生效，不是立即同步完成 |

## 11. P5 · 跳过首轮引导（2026-10-23）

### 11.1 问题

新建专家的第一句话不认识用户、自称「小元」，要等到第二轮才加载档案。

原因在 `_build_harness_config`（`manager.py:3703-3707`）：未完成引导（工作区没有 `.bootstrapped`）时，`system_prompt` 被置空、`memory` 被强制设为 `()`，`AGENTS.md` / `MEMORY.md` / `USER.md` / `SOUL.md` 全部不加载。这是引导期的既有设计，防止空档案与引导流程互相干扰。

### 11.2 决策

| # | 决策点 | 结论 |
|---|---|---|
| D20 | 触发条件 | 全局档案中「AI 名字」或「对你的称呼」至少一项非空 |
| D21 | 行为 | 投影文件后写一个空的 `.bootstrapped`，让首次对话即加载全部记忆文件 |
| D22 | 未设名字 | 保持原引导流程，行为不变 |
| D23 | 接受代价 | 失去首轮开场介绍；引导不再询问名字（已由面板提供） |

只认名字、不认人设与自定义指令：名字决定「第一句话能不能叫对人」，只设人设而没名字的情况属少数，仍走引导更稳妥。

### 11.3 实现

`manager.py` 新增 `_skip_onboarding_for_profiled_agent(workspace, profile)`，在 `_project_profile_into_workspace` 里紧接投影之后调用；标记常量取自 harness 的 `BOOTSTRAPPED_MARKER`（`.bootstrapped`），写入内容为空。

时序成立的前提：`_project_profile_into_workspace` 在 `acreate_agent` 之前执行，而 `bootstrap_marker_exists(ws)` 在 `_build_harness_config` 内部调用，两者指向同一工作区。

### 11.4 测试

| 用例 | 断言 |
|---|---|
| `test_project_profile_marks_a_new_agent_as_bootstrapped` | 设了名字 → 工作区出现 `.bootstrapped` |
| `test_project_profile_keeps_onboarding_when_no_name_is_set` | 只设人设 → 不写标记，`SOUL.md` 仍创建 |

回归：`tests/unit/agents`、`tests/unit/users`、`tests/integration/test_preferences_api.py` 全绿；ruff / ruff format / mypy 通过。
