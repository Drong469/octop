# 001 · UI 修改与设计（v0.1b 汇总台账）

> 状态：骨架已建，待需求补充（2026-10-20）
> 定位：**v0.1b 期间 UI 相关的修改与设计决策的总台账**。零散小需求全部追加到本文件；成体系的单页重构单列为专题文档，在本文件 §0 索引登记。
> 前序：`plan/archive/v0.1a/007-ui-adjustments.md`（模型设置页重构）、`plan/archive/v0.1a/008-sidebar-slim.md`（侧边栏精简 + 设置中心）已完成，属上一版台账；本文件从本期新需求 `R1` 起编号。

## 0. 文档索引

| 文档 | 范围 | 状态 |
|---|---|---|
| `001-ui-changes.md`（本文件） | v0.1b 零散 UI 需求台账（R1~R11） | 持续追加 |
| [`003-settings-ui-revamp.md`](003-settings-ui-revamp.md) | 设置中心改版专题（R11）：账号 + 应用设置合并，新增网络代理 / 存储；附录 §12 为字号可调专题（R12） | R11 已出包待验收；R12 方案已定未开工（2026-10-22） |
| [`004-shortcuts.md`](004-shortcuts.md) | 快捷键专题（R13）：键位清单、设置页设计、分发与冲突处理 | 设计完成（2026-10-22，18 条决策） |
| [`004-shortcuts-prd.md`](004-shortcuts-prd.md) | R13 的 PRD（用户故事、实现决策、测试接缝、不在范围） | `ready-for-agent`（2026-10-22） |
| [`005-personal-section.md`](005-personal-section.md) | 设置中心「个人」分栏解耦专题（P1 起）：左侧栏与个性化页的入口重叠治理 | P1 方案已定待实施（2026-10-23） |
| [`006-reasoning-effort.md`](006-reasoning-effort.md) | 思考强度落地专题：根因、机制实证与注入方案 | E1 方案已定待实施（2026-10-26） |

## 1. 文档使用规则

| 项 | 规则 |
|---|---|
| 需求编号 | `R1, R2, …` 按反馈到达顺序，一条反馈一行，不合并语义 |
| 决策编号 | `D1, D2, …` 跨需求连续；已确认决策若被推翻，标注「修订 + 日期 + 原因」，不删除原文 |
| 步骤编号 | `S1, S2, …` 按依赖顺序；每步必须写验证口径，验证不过不进下一步 |
| 追加方式 | 需求 → 分诊 → 决策 → 方案 → 步骤 → 实施记录，随做随记，不回改历史 |
| 可逆性 | 沿用 007/008 约定：隐藏/移除类改动优先注释保留，恢复方式写在注释里 |
| 后端边界 | 纯 UI 需求默认后端零改动；一旦涉及后端 API/表结构，必须单列并标注风险 |

## 2. 需求清单

| # | 需求原文（转述） | 涉及页面 | 分诊（纯 UI / 需后端 / 需打包） | 状态 |
|---|---|---|---|---|
| R1 | 新装用户进入模型设置引导页，点「测试连通性」后拉模型列表并默认全选；此时只要改动模型勾选（如取消某个），就得**重新测一次连通性**才允许下一步 —— 不合理，连通性测一次即可，改模型不应再测 | 首启向导 · 模型设置步（`dashboard/src/pages/Setup/steps/ModelStep.tsx`） | 纯 UI（前端状态机，后端零改动） | ✅ 已验收（2026-10-20） |
| R2 | 客户端窗口不能自由拉伸（拖边框无效），只有最大化按钮可用；希望能拉宽/拉高窗口 | 桌面壳主窗口（`desktop/src/main.go` + `desktop/src/window_chrome.go`） | 纯壳（Wails 窗口层，前端仅光标反馈） | ✅ 已验收（2026-10-20） |
| R3 | 对话界面支持主动选择模型后，输入框左上角会出现一个模型名 chip；历史消息上方也有同款。希望**都不要出现** | 对话页 · 输入框预览条 + 用户消息标签（`ChatInputPreviewBar.tsx` / `UserMessageComposerTags.tsx`） | 纯 UI（前端渲染，后端零改动） | ✅ 已验收（2026-10-20） |
| R4 | Token 统计页整体改版：现状看不到日期、图不好看；目标态对齐小米 MIMO 用量面板（KPI + 大趋势图、按模型堆叠细柱 + 总计曲线、十字准线 tooltip） | Token 统计页（`pages/Control/TokenUsage/*`）+ 用量接口 | **跨端**：后端新增聚合粒度、导出加表，前端重构图表 | ✅ 已验收收官（2026-10-21），见 §7 |
| R5 | 侧边栏用户菜单里的「自定义导航」入口不再需要（大部分导航项已收进「设置」），要求隐藏不出现 | `components/AvatarDropdown.tsx` + `layouts/Sidebar.tsx` | 纯 UI（前端渲染，后端零改动） | ✅ 已验收（2026-10-21） |
| R6 | 单机单账号、密码安装时随机生成并自动登录，因此「修改密码」「退出登录」不应出现——误触退出后将无人知晓密码而无法登录 | `components/AvatarDropdown.tsx`（菜单 + 改密抽屉） | 纯 UI；后端 `POST /users/{id}/reset-password` 与 `octop user passwd` 保留为恢复通道 | ✅ 已验收（2026-10-21） |
| R7 | 万一仍停在登录页（token 丢失等），桌面端应能一键回到会话，而不是面对一个没人知道密码的表单 | `pages/Login/index.tsx` + `api/desktopAutoLogin.ts` | 纯 UI（复用壳注入的 secret）；不新增后端接口、不改密码策略 | ✅ 已验收（2026-10-21，成功/失败/非桌面三分支均手工验证） |
| R8 | 托盘设置里「最小化到托盘」默认是开的，用户按 X/最小化会被藏进托盘；要求**默认关闭**，只有用户主动打开才生效 | 桌面壳设置（`desktop/src/settings.go` + `main.go` 最小化钩子） | 纯壳（Go）；需重打包才对新装生效 | ✅ 已验收（b14，2026-10-21） |
| R9 | 客户端已运行时再点快捷方式会启动**第二个客户端**（两个窗口 + 两个托盘图标），要求单实例 | `desktop/src/main.go`（新增 Wails `SingleInstance`）+ `process.go`（端口探测） | 纯壳（Go）；需重打包才生效 | ✅ 已验收（b14，2026-10-21） |
| R10 | 暗色模式下插画四周有白色残留边（抠图未净），亮色模式看不出来；不紧急，之后顺手修 | 吉祥物插画资源（候选：`dashboard/public/octop-mascot-empty.png`、`octop-mascot-tasks.png`，待确认是哪一张） | 纯资源（重新抠图/换 PNG，前端零逻辑改动） | 待修（2026-10-21 记录，低优先级） |
| R11 | 设置中心大改：账号 + 应用设置合并为「应用设置」，5 个 tab 隐藏入口保留逻辑；新增网络代理 / 存储（含默认工作空间路径）；字体大小暂缓 | 设置中心（`pages/Settings/Account`、`settingsNav.ts`）+ `api/routers/settings.py` + Go 壳（目录对话框） | **跨端**：前端重构 + 后端新增 5 端点 + 壳改动；详见 `003-settings-ui-revamp.md` | 已出包 b15，待实机验收（2026-10-22） |
| R12 | 界面字号可调（五档）：仅缩放文字，图标/间距/边框不变 | 前端构建期注入（PostCSS 插件 + `--font-scale`）、设置页自定义五档滑块、主侧边栏改用 `fs()` | 纯前端；源码样式零改动，便于合并上游；详见 `003-settings-ui-revamp.md` §12 | 已完成并实机验收（2026-10-22）：五档 0.90/1.00/1.08/1.15/1.22，1.22 档回归通过；内联字号与 antd 内部文字按 §12.13 明确不处理 |
| R13 | 快捷键：可在设置中心查看 / 修改 / 恢复默认；先覆盖已有动作（设置、新建对话、侧栏、字号、发送、停止等） | 设置中心新增「快捷键」页 + 前端命令层与分发器；窗口级（全屏）与系统级（唤起主窗口）可能涉及 Go 壳 | 前端为主，部分需壳配合；详见 `004-shortcuts.md` | 已完成并实机验收（2026-10-23）：设置中心「快捷键」页、7 条动作、冲突检测与恢复默认全部上线；默认键见 `004-shortcuts.md` §5.6 |
| R14 | 设置中心「管理」分组里的「存储」用不上（领导要求移除）；只关入口，不删功能 | 设置中心左栏（`layouts/settingsNav.ts`）、主侧边栏（`layouts/sidebarNav.tsx`） | 纯 UI（前端渲染，后端零改动） | ✅ 已同步产物（2026-10-23），入口隐藏，`/admin/backend` 仍可直接访问 |
| R15 | 模型配置页的「生成模型」「搜索引擎」两个 tab 用不上，要求隐藏；只关入口，不删功能 | 模型配置页 tab 条（`pages/Settings/Models/index.tsx`） | 纯 UI（前端渲染，后端零改动） | ✅ 已同步产物（2026-10-23），tab 条只剩对话模型 / 语音模型 |
| R16 | 「选择提供商」下拉面板太窄，右侧大片空白；希望拉宽到接近满页宽 | 模型配置页 · 预设提供商面板（`components/preset/PresetProviderSelect.tsx` + `index.module.less`） | 纯 UI（样式与栅格，后端零改动） | ✅ 已同步产物（2026-10-23） |
| R17 | 模型「保存修改」只改本地草稿，必须再点抽屉底部保存才落库，与按钮语义不符 | 模型配置抽屉（`ModelListEditor.tsx` / `ProviderConfigModal.tsx`） | 纯 UI（提交时机，后端零改动） | ✅ 已同步产物（2026-10-26） |
| R18 | 「测试连接」两个入口判据不同：模型行按钮只看已保存标记，表单按钮看当前用途值，导致给向量模型发对话探测、报出误导性的网关错误 | 模型配置抽屉（`ModelListEditor.tsx`） | 纯 UI（探测判据，后端零改动） | ⏸ 产物已改，源码待提交（2026-10-27） |

## 3. 决策记录

| # | 决策点 | 结论 | 裁定日期 |
|---|---|---|---|
| D1 | 连通性结果的失效条件 | 只有**连接参数**变化才重置：切预置、切「预置/自定义」、改名称/API Key/Base URL；**模型列表的一切操作（勾选、全选、全不选、手动增删）不再重置** | 2026-10-20 定稿 |
| D2 | 测试通过后把模型全取消勾选，还能点「继续」吗 | 保持可点，由现有草稿校验兜底报「请先添加模型」（`collectPresetDraft` :347）；不新增按钮禁用规则 | 2026-10-20 按建议默认执行（未提出异议；如需改为禁用另行评估） |
| D3 | R2 实现路径 | **A（推荐）**：注入 JS 监听窗口四边 6px 内的 mousedown → 走 Wails 既有 `wails:resize:<edge>` 消息；**B**：给主窗开 `Windows.WebView2CompositionHosting` 走 Wails 原生边缘命中；**C**：放弃无边框（不推荐） | 待定 |
| D4 | 边缘感应宽度 / 最大化时行为 | 6 CSS px；最大化态由壳注入 `window.__octopMaximised` 标志，边缘不响应（与 Wails 自身命中逻辑一致） | 待定 |
| D5 | R3 删除范围 | 输入框预览条的 chip 与历史消息上方的 chip **两处都删**；清空选择的能力由模型选择器里的「自动 / 使用智能体默认模型」承担（`ChatInputActionsRow.tsx:580-588` → `onModelChange(null)`），功能不丢 | 2026-10-20 定稿：两处都删 |
| D6 | R14 隐藏方式 | 注释掉两处导航项（`settingsNav.ts` 与 `sidebarNav.tsx`），**函数体与页面均不删**；`SIDEBAR_NAV_KEYS` 中的 `admin-storage` 保留（老布局仍合法），`SETTINGS_PATHS` 中的 `/admin/backend` 保留（页面仍在设置中心外壳内）；直接访问 URL 仍可用 | 2026-10-23 定稿 |
| D7 | R15 隐藏方式 | 注释 tab items 中 `generation` / `search` 两段与 `Images` / `Search` 图标 import；`resolveModelCategory` 顶部加一段「旧 `?tab=generation\|search` 回落对话模型」，避免历史链接停在被隐藏的 tab；`MediaGenerationSettingsPanel` / `SearchSettingsPanel` 渲染分支与既有 `?tab=` 处理逻辑全部保留 | 2026-10-23 定稿 |
| D8 | R16 加宽方式 | 宽度改为 `min(1000px, calc(100vw - 320px))`（减去侧栏与页面内边距），Popover 的 `overlayStyle.maxWidth` 同步由 720 提到 1000，否则外层会把面板压回原宽；栅格由固定 4 列改为 `auto-fill / minmax(148px, 1fr)`，宽屏列数自然增加 | 2026-10-23 定稿 |
| D9 | R17 落地方式 | 模型四个入口（启停 / 删除 / 新增 / 编辑保存）一律即时 `PATCH {models}`；`ModelListEditor` 新增可选 `onCommitModels`，新建 provider 流程不传、保持草稿；抽屉底部按钮改名「保存设置」，只负责名称 / Base URL / API Key | 2026-10-26 定稿 |

## 4. 技术方案

### R1 · 连通性一次即长期有效

**现状实证**（`dashboard/src/pages/Setup/steps/ModelStep.tsx`）：

| 事实 | 位置 |
|---|---|
| 连通性状态 `testPassed`；`resetTest()` = `setTestPassed(false)` | :178 / :182 |
| 「继续」按钮由 `disabled={!testPassed}` 门控 | :632 |
| `handleContinue` 未通过时弹「请先测试」 | :600 |

`resetTest()` 现有 10 个调用点，分为两类：

| 类别 | 调用点 | 是否应保留 |
|---|---|---|
| **连接参数变更**（应保留） | `applyPreset` :263（切预置）、模式切换 :1310、预设表单 `onValuesChange` :819、自定义表单 `onValuesChange` :1123（名称/Key/Base URL 改动）、`handleTest` 开头 :532 | 保留 |
| **模型列表变更**（应删除） | 全选 :282、全不选 :288、单项勾选 :294、手动加模型（预设）:664、手动加模型（自定义）:696、删除模型（预设）:1072、删除模型（自定义）:1204 | **删除** |
| 内部冗余 | `mergeRemoteModels` :483（只在 `handleTest` 内被调用，入口已重置、出口即置 true） | 一并删除 |

**方案**：删除上表 8 行 `resetTest()` 调用，其余不动。`testPassed` 的语义收敛为「当前连接参数已验证」，与勾选了哪些模型完全解耦。

**不做的事**：
- 不改后端 `/setup/test-provider`、`/setup/fetch-models`
- 不改「测试通过 → 拉列表 → 默认全选」的既有交互
- 不新增「模型变更后提示重新测试」之类的中间态（需求明确不要）
- 不引入 `lastTestedKey` 之类的参数指纹机制（表单 `onValuesChange` 已覆盖参数变更，够用）

**已知取舍**：连通性探测用的是「第一个选中模型」。测完删掉该模型、保留其余（或手填一个上游不存在的模型 id）后不再复测，保存后该模型调用会失败 —— 与「模型来自官方列表 / 手动添加由用户负责」的产品假设一致，接受。

**工作量**：删 8 行 + 1 条注释说明；前端 10 分钟，验证另计。

### R2 · 窗口自由拉伸

**现状实证**：

| 事实 | 位置 |
|---|---|
| 主窗 `Frameless: true`、1200×800，**未设 `DisableResize`**（语义上仍是可缩放窗口），无 min/max 限制 | `desktop/src/main.go:414-423` |
| Wails 的无边框窗口靠 `resizeBorderHitTest` 提供边缘缩放命中 | `wails v3 beta.13 / webview_window_windows_nonclient.go:206` |
| 但该命中只在 `Windows.WebView2CompositionHosting` 打开时才被路由（默认 **false**） | `webview_window_windows.go:1607`；选项默认值 `webview_window_options.go:391-397` |
| 默认（HWND 托管 WebView2）下网页是铺满客户区的子窗口，鼠标命中先落到子窗口 → 顶层窗口收不到 `WM_NCHITTEST` → 拖边框无反应 | 机制层面 |
| 窗口本身**保留了 `WS_THICKFRAME`**（`setResizable(true)` 设置），说明操作系统侧的缩放能力在 | `webview_window_windows.go:525` |
| Wails 提供 `wails:resize:<cursor>` 消息 → `startResize` → `PostMessage(WM_NCLBUTTONDOWN, HTxxx)`，可绕过命中测试直接进入系统缩放循环 | `webview_window.go:827`；Windows 实现同文件 |
| 现有壳已用同一通道实现无边框拖拽（注入 JS 调 `wails:drag`） | `desktop/src/window_chrome.go:9-48` |
| 前端另有一份等价拖拽实现，靠 `data-octop-drag-ready` 标志与壳注入互斥（先到先得） | `dashboard/src/utils/desktopChrome.ts:119-172` |

**方案 A（推荐）：JS 边缘感应 + Wails 既有 resize 消息**

- 在两份拖拽脚本里各加一段：`mousemove` 命中距窗口四边 ≤ 6px 的带 → 设对应 `*-resize` 光标；`mousedown` 命中该带 → `invoke("wails:resize:<dir>")`，`preventDefault` 并跳过拖拽 arm。
- 光标用 `document.documentElement.style.cursor`，离开边缘/移出窗口时清空，不改任何业务样式。
- 壳侧新增最大化状态注入：`main.go` 监听 `WindowMaximise` / `WindowRestore`，`ExecJS` 维护 `window.__octopMaximised`；边缘逻辑在该标志为真时不响应。
- 两处必须同时实现：壳注入脚本覆盖启动画面，前端脚本覆盖 React 挂载后的窗口，两者靠既有标志互斥——只做一处会变成竞态（谁先跑谁生效）。

**方案 B（备选）：`Windows.WebView2CompositionHosting: true`**
- 走 Wails 内建 `resizeBorderHitTest`，边缘缩放与光标全原生，代码量几乎为零。
- 代价：渲染路径整体切到 DirectComposition 视觉托管（鼠标输入改为 `routeCompositionMouseInput` 逐点转发），属 beta 能力；影响面涵盖输入、IME、DPI、拖拽、字体渲染，需全面回归。风险显著高于收益。

**方案 C（不推荐）**：放弃无边框、用系统标题栏——顶部会出现系统栏 + 现自定义标题栏双层，破坏现有视觉。

**不做的事**：不加 min/max 尺寸限制；不改窗口初始尺寸；不动最大化/最小化/关闭按钮逻辑；不引入自绘拖拽缩放循环（`SetSize` 逐帧）——方案 A 复用系统缩放循环，无性能与闪烁问题。

**已知限制**：页面内若出现铺满边缘的自绘层（如全屏遮罩抽屉），6px 带仍优先判定为缩放，符合桌面端惯例。

**工作量**：壳注入脚本 ~30 行 + 前端同款 ~25 行 + 壳侧 2 个事件钩子；`go build` / `tsc` 各一次。

### R3 · 移除模型名 chip（输入框 + 历史消息）

**现状实证**：

| 事实 | 位置 |
|---|---|
| 输入框上方 chip：只要「有选中模型」就渲染，与是否有附件无关 | `ChatInputPreviewBar.tsx:103-107`（条件）、`:259-266`（JSX） |
| 该 chip 还参与整条预览条的显隐（`hasContent` 含 `showModelChip`） | `ChatInputPreviewBar.tsx:109-116` |
| 历史消息上方 chip：`context.model` 存在就 push 一个 `variant="model"` 标签 | `UserMessageComposerTags.tsx:118-125` |
| 该函数还用于决定是否渲染标签行（`hasUserComposerTags` 含 `context.model`） | `UserMessageComposerTags.tsx:29-38`；调用点 `MessageBubble.tsx:674-675` |
| 清空模型选择的能力另有入口：选择器顶部「自动 / 使用智能体默认模型」→ `onModelChange(null)` | `ChatInputActionsRow.tsx:580-588` |
| 无单测断言这两个 chip | 全仓 grep `ChatInputPreviewBar` / `contextChipModel` 无测试引用 |

**方案**：两处芯片整体移除，顺带清掉随之失效的 props/import：

- `ChatInputPreviewBar.tsx`：删 `showModelChip` 与 chip JSX、`selectedModel` / `onModelChange` 两个 props、`Cpu` 与 `modelShortLabel` import；`hasContent` 去掉 model 项。
- `ChatInput.tsx:810-818`：不再向预览条传 `selectedModel` / `onModelChange`（`ChatInput` 内部其它逻辑照常用这两个值）。
- `UserMessageComposerTags.tsx`：删 model 标签块、`hasUserComposerTags` 里的 `context.model`、`Cpu` 与 `modelShortLabel` import。

**不做的事**：
- 不删 `ContextChip` 的 `model` 变体与 `.contextChipModel` 样式（其它位置可能复用，删了反而引入风险）。
- 不改模型选择器的交互与「自动」项。
- 不改 `composerContext` 里仍然记录 `model` 的字段（属于消息元数据，只是不再展示）。

**已知取舍**：聊天记录里将看不出「这条消息用了哪个模型」。如需追溯，可看轨迹/用量面板（`TrajectoryMetricsBar` 等），不依赖 chip。

**工作量**：3 个文件、约 20 行删除；`tsc -b` + 3 个相关测试文件。

### R14 · 存储入口隐藏（2026-10-23）

**现状实证**：

| 事实 | 位置 |
|---|---|
| 设置中心左栏「管理」分组含 `admin-storage`（`/admin/backend`） | `layouts/settingsNav.ts:155-160` |
| 主侧边栏同一项由 `navAllowed(user, "admin-storage")` 控制 | `layouts/sidebarNav.tsx:293-300` |
| 该 key 同时登记在 `SIDEBAR_NAV_KEYS` 与 `SIDEBAR_GROUPED_NAV_KEYS`，并同步于后端 `preferences.py` 白名单 | `layouts/sidebarNav.tsx:53-74`、`infra/users/preferences.py` |
| `/admin/backend` 在 `SETTINGS_PATHS` 内，页面渲染在设置中心外壳 | `layouts/settingsNav.ts:40-56` |

**改动**：

- `settingsNav.ts`：导航项整段注释，注明「路由与页面均未删除」。
- `sidebarNav.tsx`：`adminItems.push` 整段注释；`HardDrive` 图标 import 一并注释（否则 `tsc` 报未使用）。
- 不动 `SIDEBAR_NAV_KEYS` / `SIDEBAR_GROUPED_NAV_KEYS` / 后端白名单：老布局里带 `admin-storage` 仍然合法。
- 不动路由、页面、后端接口：直接访问 `/admin/backend` 功能完整。

**测试**：`sidebarNav.test.ts` 原「covers every catalog key」断言长期失败（catalog 比渲染多出隐藏项）。本次改为「渲染项 = catalog 减去显式隐藏项」，把隐藏清单写成 `["admin-advanced", "admin-storage", "bridge"]`——这条既存失败随之转绿，以后再加隐藏入口只需往数组里添一项。`settingsNav.test.ts` 补两条断言：`paths` 不含 `/admin/backend`、`isSettingsPath("/admin/backend")` 为真。

**验证**：`npx tsc -b` 零错误；`settingsNav` / `sidebarNav` / `sidebarNavLayout` / `controlAdminPath` 四个测试文件全通过。

### R15 · 模型配置隐藏「生成模型」「搜索引擎」（2026-10-23）

**现状实证**：

| 事实 | 位置 |
|---|---|
| tab 条由四段 `...(canX ? [{...}] : [])` 拼成：`chat` / `generation` / `voice` / `search` | `pages/Settings/Models/index.tsx:217-270` |
| 当前 tab 由 `?tab=` 决定，非法值走 `resolveModelCategory` 回落 | 同上 `:51-69`、`:128-134` |
| 两个 tab 的内容分别是独立面板组件 | `:272-277` |

**改动**：

- tab items 中 `generation` 与 `search` 两段整段注释，注明恢复方式。
- `Images` / `Search` 图标 import 一并注释（否则 `tsc` 报未使用）。
- `resolveModelCategory` 顶部新增回落：旧链接带 `?tab=generation` 或 `?tab=search` 时直接返回对话模型（或语音模型），不再进入被隐藏的分支。
- 不动 `MediaGenerationSettingsPanel` / `SearchSettingsPanel` 的渲染分支，不动 `setModelCategory` 的 `?tab=` 写入逻辑，不动后端接口。

**测试**：`dashboard/src` 下没有任何测试引用这两个 tab 或两个面板组件，无需改写。

**验证**：`npx tsc -b` 零错误；`npm run build` 通过，产物已同步两处便携包。

**恢复方式**：取消 tab items 两段注释、取消 `Images` / `Search` import 注释、删除 `resolveModelCategory` 顶部的回落段落。

### R16 · 「选择提供商」面板加宽（2026-10-23）

**成因**：宽度被两处同时限制——`index.module.less` 的 `.presetPanel { width: 640px; max-width: 78vw }`，以及 `PresetProviderSelect.tsx` 的 `overlayStyle={{ maxWidth: 720 }}`。只改前者，后者仍会把面板压回去。

**改动**：

| 位置 | 改动 |
|---|---|
| `index.module.less` `.presetPanel` | `width: min(1000px, calc(100vw - 320px))`，删除 `max-width: 78vw` |
| `index.module.less` `.presetPanelGrid` | `repeat(4, minmax(0, 1fr))` → `repeat(auto-fill, minmax(148px, 1fr))`，列数随宽度增加 |
| `PresetProviderSelect.tsx` | `overlayStyle.maxWidth` 720 → 1000 |

**为什么用 `calc(100vw - 320px)`**：面板挂在页面流内（`getPopupContainer` 取 `trigger.parentElement`），按视口减掉左栏与内边距才是真实可用宽度；`min(..., 1000px)` 防止超宽屏把卡片拉成一条。

**验证**：`npx tsc -b` 零错误；`npm run build` 通过，产物已同步两处便携包。窄屏下 `auto-fill` 会自然回落到两列，无需额外断点。

### R17 · 模型改动即时落库（2026-10-26）

**现状**：`ModelListEditor` 的四个入口（启停、删除、新增、编辑保存）都只调 `onModelsChange`，落库靠抽屉底部的 `handleSubmit`。

**改动**：

| 位置 | 内容 |
|---|---|
| `ModelListEditor.tsx` | 新增可选 `onCommitModels`；四个入口统一走 `applyModels()`，先更新草稿再调 `onCommitModels` |
| `ProviderConfigModal.tsx` | 传入 `handleCommitModels`：直接 `PATCH ${apiPrefix}/{id} { models }`，成功后 `onSaved()` 刷新 |
| 同上 | `handleModelsChange` 不再置 `formDirty`，模型改动不再点亮底部按钮；PATCH 失败时置 `formDirty(true)`，保留通过底部按钮重试的路径 |
| 同上 | 底部按钮文案 `common.save` → `models.saveProviderConfig`（保存设置），只负责名称 / Base URL / API Key |
| `ProviderFormPanel.tsx` | 不传 `onCommitModels`，新建 provider 仍是草稿模式（此时还没有 id） |

**未改**：`enableModelAfterDownload`（下载后启用）本就即时 PATCH，未动。

### R18 · 测试连接统一判据（2026-10-26）

**现状**：两个入口各算各的——模型行按钮用 `isEmbeddingModel(已保存的模型)`，表单底部用 `purposeValue === "embedding"`。给向量模型点行内按钮时若还没保存用途，就会走对话探测，网关返回 `Field required: input.contents`，看起来像 Key 或模型有问题。

**改动**：抽 `resolveIsEmbedding(modelId)` 一处判定，规则为「ONNX 恒为嵌入 → 编辑态用表单里的用途 → 否则用已保存标记」，`runTest` 不再接收 `embedding` 参数。

**未改**：错误文案映射（用户要求不动）。`ProviderFormPanel` 的草稿测试走自己的 `isEmbeddingModel`，行为已正确，未动。

**验证**：`npx tsc -b` 零错误，`npm run build` 通过并同步两处便携包。前端单测在本机无法取到输出（vitest 进程被环境判定为 watch 后终止），本次靠类型检查与实机验证。

**状态**：产物已更新并进入 b16 安装包。~~源码尚未提交~~ —— **已于 `1f08a2ac` 提交（2026-10-29）**，从仓库重新构建不会再丢。

**2026-10-30 更正（可用模型池的报错与本节无关）**

在「可用模型池」点测试时报 `Field required: input.contents`，不是判据问题，本节不需要再改。

原因在后端：`is_chat_eligible_model` 会排除 embedding 模型（`embedding: true` / `task: "embedding"` / ONNX 本地），
所以池里只会出现「被当作对话模型」的模型。若某模型实际是向量模型却出现在池里，说明它**没被标记**——
模型中 `embedding` 字段为空，对应模型配置里「用途」选的是「对话」。

处理办法：在模型配置里把该模型的用途改为「向量」。改完它会被排除出池，测试也会自动改走 `/embeddings`，无需改代码。

`ActiveModelPool` 只面对 chat-eligible 模型，**不需要**传 `embedding` 参数。

## 5. 步骤执行表

| 编号 | 事项 | 实施要点 | 验证口径 | 状态 |
|---|---|---|---|---|
| S1 | 移除模型列表相关的 `resetTest` | 按 §4 表格删 8 行；在 `resetTest` 定义处补注释说明「仅连接参数变更才重置」 | `grep resetTest` 只剩连接参数类调用点；`npx tsc -b` 零错误 | ✅ 2026-10-20（剩 5 处：applyPreset / handleTest 入口 / 两表单 onValuesChange / 模式切换；tsc EXIT=0） |
| S2 | 手工验收 | 需 setup 未完成的实例（新 `OCTOP_HOME` 或新装包）：测试连通 → 取消勾选/全不选/删模型/加模型 → 按钮仍可点、无需复测；改 API Key → 按钮回到禁用 | 逐项手工过一遍 | ✅ 2026-10-20 核验通过（b13 全新首启白板实例已测） |
| S3 | R2 壳侧边缘缩放 | `window_chrome.go` 注入脚本加边缘判定与 `wails:resize:*`；`main.go` 挂最大化/还原状态注入 | `go build ./...` + `go vet` 绿；`window_chrome_test.go` 既有断言不破 | ✅ 2026-10-20（build/vet 绿；window_chrome_test 3/3 绿） |
| S4 | R2 前端同款逻辑 | `desktopChrome.ts` 加边缘判定（与壳注入保持同阈值、同消息） | `npx tsc -b` 绿 | ✅ 2026-10-20（tsc EXIT=0；desktopChrome.test 14/14 绿） |
| S5 | R2 手工验收 | 起开发壳：拖四边/四角可缩放、光标形态正确、最大化后边缘不响应、标题栏拖拽与双击最大化不受影响 | 人工目视核验 | ✅ 2026-10-20 实测通过：四边/四角可拖动（壳 `元控智能-resize-test.exe`） |
| S6 | R3 移除两处模型 chip | 按 §4 R3 删预览条与历史标签的 model 分支，清理失效 props/import | `npx tsc -b` 绿；`ChatInput.prefill` / `MessageBubble.userAvatar` / `ChatInputActionsRow` 三文件全绿 | ✅ 2026-10-20（tsc EXIT=0；3 文件 20 用例全绿） |
| S7 | R3 手工验收 | 选一个模型 → 输入框上方不再出现 chip；发一条消息 → 历史里也不出现；选择器「自动」仍能清空 | 人工目视核验 | ✅ 2026-10-20 实测通过（前端已构建并同步进本机绿包） |
| S8 | R5 移除「自定义导航」入口 | 删 `AvatarDropdown` 的 `onCustomizeNav` prop/菜单项；`Sidebar` 去掉 customizer 挂载与状态；删除 `SidebarNavCustomizer.tsx` + `.module.less`；清理 19 个失效 i18n 键 | `tsc` / `eslint` 绿；`sidebarNavLayout.test.ts` 7/7；前端已构建并同步 | ✅ 2026-10-21（管理员按用户下发的 `sidebar_nav` 布局仍生效；**已目视核验通过**） |
| S9 | R6 移除「修改密码 / 退出登录」 | 删两个菜单项 + 整个改密 Drawer + `handleLogout`；清理 15 个失效 import、2 个失效 hook；单测改为断言两入口不存在 | `tsc` / `eslint` 绿；`AvatarDropdown.displayName.test.tsx` 3/3 | ✅ 2026-10-21（**已目视核验通过**） |
| S10 | R7 登录页「使用本机账户登录」 | 按钮 + 失败提示；`desktopAutoLogin` 成功后保留 secret | 三分支手工验证：成功 / 失败 / 非桌面环境 | ✅ 2026-10-21（**已目视核验通过**，验完已删除临时退出入口并重建前端） |

## 6. 问题与改动记录（随做随记）

### 2026-10-21 · 打包 b14（含 R5~R9）

按 `002 §8.2` 流程出包（**没有**重跑 `package.sh`，只同步源码 + 7z + wails）：

| 步骤 | 结果 |
|---|---|
| 前端构建 | 10:21:34 |
| 源码同步（`robocopy src\octop → staging\packages\octop /MIR /XD __pycache__`） | 验证 `by_day_model` 已在 staging |
| VERSION | `1.0.2b13` → **`1.0.2b14`** |
| 启动路径预编译 | `boot modules precompiled=3753 failed=0`（110s） |
| 7z 绿包 | 32s，**44,859 条目**，229MiB |
| wails3 安装器 | 2.5 分钟，`Total size 234,280,757` |
| 交付 | `desktop\src\bin\new\v0.1b\元控智能-desktop-windows-amd64-0.1.0-b14.exe` |
| 收尾 | `git checkout -- desktop/src/go.mod`；清理 `D:\temp\pc-b14` |

**b14 相对 b13 的内容**：后端 `by_day_model` 交叉聚合 + 导出「按天×模型」表 + 本地时区日期桶；前端 R5（删自定义导航）、R6（删改密/退出）、R7（登录页本机登录）；壳 R8（最小化到托盘默认关）、R9（单实例 + Windows 端口探测修复）。

**装完要验的三件事**：①设置面板里「最小化到托盘」默认关闭；②双击快捷方式两次只出现一个窗口、一个托盘图标；③托盘菜单/窗口关闭仍能保活（回归）。

**验收结果（2026-10-21，b14 实测）**：三项全部通过 —— 开关默认关闭、二次启动只剩一个窗口一个托盘图标、关窗保活行为未变。

### 2026-10-21 · R9 单实例 + 顺带修掉一个 Windows 端口探测 bug

**症状**：客户端已在运行时，再点快捷方式会开出第二个窗口（截图里两个客户端叠在一起）。

**根因 1（主因）**：壳里**完全没有单实例逻辑**——全仓没有任何 `SingleInstance` / 互斥锁。Wails v3 原生支持，只是没启用。

**根因 2（顺带发现，影响更大）**：`listenProbe()` 在 Windows 上永远返回"端口空闲"。

```
实际 bind 错误 errno = 10048 (WSAEADDRINUSE)
syscall.EADDRINUSE     = 536870914
errors.Is(err, syscall.EADDRINUSE) = false
```

于是 `chooseFreePort(8088)` 每次都返回 8088，第二个实例会去抢同一个端口。这个 bug 一直存在（`process.go` 未改动过），只是被"没有单实例"掩盖了。

**修法**：
- `main.go`：`application.Options` 增加 `SingleInstance{UniqueID: "com.yuankong.octop.desktop", OnSecondInstanceLaunch: restoreMainAfterDockClick(...), ExitCode: 0}`。第二次启动只唤醒已运行窗口（复用 macOS 点 Dock 的恢复逻辑），然后自身退出。
- 新增 `errno_windows.go` / `errno_other.go`：`isAddrInUse()` 在 Windows 比较 `windows.WSAEADDRINUSE`（10048），其他平台返回 false；`process.go` 的判定改为 `errors.Is(err, syscall.EADDRINUSE) || isAddrInUse(err)`。

**测试**：`go build` / `go vet` / `go test .` 全绿——注意其中 `TestListenProbeSeesOpenListener` **在我改之前就是红的**（就是这个 bug 的证据），修完后转绿。

**验证方式**：单实例属于壳行为，无法热更/前端验证，必须重打包后：双击快捷方式两次 → 只有一个窗口、一个托盘图标；第二个进程立即退出。

### 2026-10-21 · R8「最小化到托盘」默认关闭

**需求**：托盘设置里的「最小化到托盘」默认应为关闭，只有用户主动打开才隐藏窗口。

**实现**（`desktop/src/settings.go`）：
- `defaultSettings()` 里 `MinimizeToTray: true` → `false`。
- **新增 `schemaVersion`（=2）并做一次性迁移**：老配置文件里明确写着 `"minimizeToTray": true`，只改默认值对已装用户无效。`loadSettings()` 读取**文件里的** schemaVersion（注意：不能读合并后的结构体，那份已经被默认值标成 2 了），小于 2 时强制置为 false。
- `save()` 统一写入当前 schemaVersion，避免 UI 保存时把旧值带回来。

**测试**（`desktop/src/settings_test.go`，新增 3 例）：老文件迁移为 false、v2 文件保留用户显式开启、默认值为 false。`go build` / `go vet` / `go test` 全绿。

**本机立即验证**：直接把 `~/.octop/desktop-settings.json` 的 `minimizeToTray` 改成 `false` 并加 `schemaVersion: 2`，重启客户端即生效（不改代码也能验，因为壳启动时读文件）。

**待确认（未改动）**：点窗口右上角 **X** 仍然会隐藏到托盘（`main.go:474-483` 是无条件 `hideToTray()`，与「关窗保活」的设计一致）。本次只改了"最小化"的默认，**没有动关闭按钮**——如果希望「开关关闭时点 X 直接退出」，需要单独确认，因为这会放弃关窗保活（冷启动成本会回来）。

### 2026-10-21 · R5 / R6 验收通过（补记）

- 验收（重建后的客户端）：侧边栏头像菜单只剩「外观 / 设置」，「自定义导航」「修改密码」「退出登录」三项均已消失，无功能异常。
- 文档内所有「待目视核验」标记已清除（含 R2 的历史遗留状态）。

### 2026-10-21 · R7 登录页「使用本机账户登录」

**背景**：密码安装时随机生成、从不对用户展示，所以登录页一旦出现就是死路。R6 删掉了退出入口，但 token 丢失（清缓存、异常）仍可能落到登录页。

**为什么不用"固定密码 123456 + 页面显示密码"**：
- `validate_password_policy`（`infra/users/password.py:48-70`）要求 ≥8 位、字母+数字、且不在弱口令 denylist（`12345678` 已在列）——`123456` 三条都违反，要改就得**削弱全产品共用的策略**；
- 产品支持 `OCTOP_BIND_HOST=0.0.0.0`（手机/远程）。一旦开启，固定弱口令 = 局域网内任何人可登录，而登录后即可调用 `terminal` / `filesystem`；
- 在登录页明文展示密码，等于把口令公开写在墙上。

**做法**（复用已有机制，零新接口）：
- 现状：壳把一次性 secret 写进 `localStorage["octop:desktop-secret"]`，前端用它换 JWT（`api/desktopAutoLogin.ts`）。
- `api/desktopAutoLogin.ts`：成功后**不再删除** secret（原来第 57 行会删）。理由：登录页的按钮要能重新换一次；壳每次启动都会重写 secret，生命周期本来就短。
- `pages/Login/index.tsx`：`isDesktopShell()` 为真时，在登录按钮上方渲染「使用本机账户登录」+ 一行说明；点击调用 `tryDesktopAutoLogin(8000)`，成功 `navigate("/chat")`，失败提示「本机凭据不可用，请重启客户端后重试」。浏览器访问时该按钮不渲染（没有 secret，也不会成为后门）。
- i18n：`login.desktopLogin / desktopLoginHint / desktopLoginFailed`（中英）。

**验证**：
- `api/desktopAutoLogin.test.ts` 7/7（两条既有断言由"secret 被删除"改为"secret 保留"，附注释说明原因）；
- 新增 `pages/Login/Login.desktopLogin.test.tsx` 2/2（桌面壳内按钮存在且点击后跳转；浏览器模式不渲染）；
- `npx tsc -b` / `eslint` 绿；前端已构建并同步进本机绿包（09:44）。

**手工验收（2026-10-21，全部通过）**：

| 分支 | 怎么造场景 | 结果 |
|---|---|---|
| 失败分支 | 把 `~/.octop/desktop-secret` 改名、原位建**同名文件夹**（壳写不进）→ 启动 → 登录页出现，点按钮提示「本机凭据不可用」 | ✅ |
| 成功分支 | 前端临时加一个「退出登录（临时验证）」菜单项（只 `clearAuthToken()` + 跳 `/login`）→ 登录 → 点它 → 登录页 → 点「使用本机账户登录」→ **直接进对话页** | ✅（入口已删除，前端已重建还原） |
| 非桌面环境 | 浏览器访问 `127.0.0.1:8088` | ✅ 登录页正常，按钮不渲染 |

**踩到的坑（给以后验证的人）**：只让自动登录失败还不够——WebView 的 `localStorage` 里若还留着上一个 `auth_token`，`AuthGuard` 会直接放行，根本到不了登录页。彻底制造"无 token"状态要清 `%APPDATA%\元控智能.exe\EBWebView\Default\Local Storage\leveldb`（改名即可，验完改回）。同理，secret 若只是删掉，壳下次启动会重新生成，必须用**同名文件夹占位**才能让它写失败。

**明确不做（控制范围，避免过度加工）**：`POST /api/desktop/repair`、启动静默预检、壳层"重置运行环境"。若将来确实出现"壳没注入 secret"的场景再排期。

### 2026-10-21 · R6 移除「修改密码 / 退出登录」

**需求**：单机单账号（账号名取电脑用户名、密码安装时随机生成、自动登录），改密无意义，退出登录会导致无人知晓密码而无法进入。

**实现**：
- `components/AvatarDropdown.tsx`：删除「修改密码」菜单项与整个改密 `Drawer`（含 `pwForm`、`handleChangePw`、`passwordPolicyMessage`、`PASSWORD_FIELD_ICON_PROPS`）、删除「退出登录」菜单项与 `handleLogout`；随之清理 `Drawer/Form/Input/Button/message/authApi/clearAuthToken/applyGuestLocale/apiErrorMessage/passwordPolicy` 等 15 个失效导入与 `useCallback/useIsMobile` 两个失效 hook。
- 菜单现在只剩：身份头 → 外观（主题切换）→ 设置。
- `AvatarDropdown.displayName.test.tsx`：原「改密抽屉有底部按钮」用例改为「两个入口都不存在」，并去掉不再需要的 auth / useIsMobile mock。3/3 通过。

**恢复通道现状（已核实，不需要新增任何东西）**：

| 通道 | 位置 | 是否**不依赖旧密码** | 能否救「登录失效」 |
|---|---|---|---|
| 「用户管理」重置密码按钮 | `UsersListPanel.tsx:1142` / `:1825` → `POST /users/{id}/reset-password` | ✅（`manager.py:589` 注释 `no old-password check`） | ❌ 调它需要已登录 token，锁死时点不到 |
| 离线 CLI 改密 | `octop user passwd <username> --password …`（`cli/commands/user.py:94`） | ✅ | ✅ 唯一可行的救急通道 |

**结论修正（此前我在汇报里写错过）**：
- 「单账号下的『管理员可见』」是错误措辞——唯一用户就是管理员，两者无区别。
- 「建议在用户管理页新增重置按钮」不需要——该按钮**本来就有**，且它在锁死场景下用不上（要求已登录）。
- 真正要做的只有一件事：**把离线 CLI 改密命令写进运维文档**，这是唯一能救「自动登录失效」的口子。

**风险评估**：删掉 UI 退出入口后，登录失效只剩自动登录一条链路（v0.1a D20 已修「JWT 过期不回退自动登录」）。该链路若回归，用离线 CLI 设新密码即可恢复，不会真锁死。

**已知未做**：`AvatarDropdown.module.less` 里 `.settingsDrawer*` / `.sso*` 等样式在 008 迁入设置中心后已无引用，本次未做 CSS 清理（与本需求无关，单独排期）。

### 2026-10-21 · R5 移除侧边栏「自定义导航」

- `dashboard/src/components/AvatarDropdown.tsx`：删除 `onCustomizeNav` prop、`openCustomizeNav()` 处理函数、菜单项 JSX，以及 `SlidersHorizontal` 图标导入。
- `dashboard/src/layouts/Sidebar.tsx`：删除 `customizerOpen` 状态、`customizer` 元素及其两处挂载（移动端底栏 + 桌面底栏）、`SidebarNavCustomizer` 导入。
- 删除文件：`layouts/SidebarNavCustomizer.tsx`、`layouts/SidebarNavCustomizer.module.less`（唯一引用点已移除，无测试引用）。
- **保留**：`layouts/sidebarNavLayout.ts` 与 `sectionsFromLayout()` —— 管理员在「用户管理」里给单个用户下发的导航布局（`preferences.sidebar_nav`）仍需要它生效；`Sidebar` 依旧读取并应用该布局，只是用户自己不再能编辑。
- 清理 i18n：`nav.customize / customizeTitle / ungrouped / ungroupedHint / hiddenItems / hiddenEmpty / newGroup / newGroupDefault / deleteGroup / deleteGroupConfirm / resetLayout / resetLayoutConfirm / dropHere / showInNav / hideFromNav / groupNamePlaceholder / groupNameRequired / saveFailed / dragToReorder`（中英各 19 条，全仓已无引用）。
- 验证：`npx tsc -b` EXIT=0；`eslint src/layouts src/components/AvatarDropdown.tsx` EXIT=0；`sidebarNavLayout.test.ts` 7/7；locale JSON 解析通过；前端已构建并同步进本机绿包（2026-10-21 09:08）。

### 2026-10-21 · R4 收官

- 验收通过，token 页完成。
- 最终形态：汇总页 = KPI 行 + **两张固定 300px 的图**（Token 消耗含双视图切换 / 请求次数），页面滚动；「按专家 / 按模型」保留环图 + 柱图 + 明细表；导出多一张「按天×模型」表。
- 交付口径：解压、日期口径（当月整月、本地日）、Top3+其他、双视图、十字准线 tooltip、31 天上限、颜色统一，全部有测试或人工核验兜底。
- 测试资产：`api.test.ts` 3、`trendData.test.ts` 8、`TrendChart.test.tsx` 2、`UsageStats.test.tsx` 5；后端 `test_usage_by_day_model.py` 4 + 集成 1。
- 遗留（非阻塞）：**未打包**（后端改动只在源码与本机绿包）、**未提交 git**。

### 2026-10-21 · R4 / S13c 「本月」仍失效 + 两视图配色不统一

- **「本月」失效**：`disabledDate` 里还留着「禁止选择未来日期」。当今天是 10-21 时，「本月 = 10-01~10-31」含未来日期 → 整个 preset 被判非法并静默丢弃。修法：**移除未来日期限制**，只保留 31 天跨度上限（与"按月 = 当月整月"的定义一致）。
- **配色不统一**：总消耗按 `TREND_PALETTE[i]` 取色，单模型却写死了三段色（且顺序错位）。修法：单模型的三个分段也改用 `TREND_PALETTE[0..2]`，两个视图共用同一调色板与顺序——颜色含义统一为「第 N 个系列」，与参考产品一致。
- 验证：`tsc`/`eslint` 绿；前端重建同步（2026-10-21 08:51）。

### 2026-10-20 · R4 / S13b 快捷项失效（我自己引入的回归）

- 现象：点「今天 / 昨天 / 近 7 天 / 本月 / 上月」无任何反应，日历输入框数值不变。
- 根因：`disabledDate` 用**已提交区间的起点** `dateRange[0]` 当上界锚点。当前选中 09-01~09-30 时上界被算成 10-01，antd 在应用 presets 时会用 `disabledDate` 校验新值，于是「本月 10-01~10-31」被判为不可选并**静默丢弃**。
- 修法：改用 antd 回调参数 `info.from`（正在选的起点）作锚点；无 `from` 时只禁未来日期。这样快捷项与手动选择的校验口径一致，也不会出现"旧起点锁死新选择"。
- 验证：`tsc`/`eslint` 绿，前端重建同步（18:00）。教训：**受控组件里用自身状态参与"候选值"的校验，会把后续选择一起锁死**。

### 2026-10-20 · R4 / S13 区间上限（TDD）

- 测试缝：`rangeDayCount` / `withinMaxRange` / `clampRange`（`api.ts`，纯函数）。
- 先红后绿：①整月（10-01..10-31）判定通过、多一天（10-01..11-01）不通过；②超限区间收窄为「起始日 + 30 天」。
- 交互落地：`RangePicker.onChange` 超限时 `message.warning` 并 `clampRange`；`disabledDate` 在选完起始日后把「起始 + 31 天」之后的日期置灰，让上限**可见**而不只是被拦截。
- i18n：`tokenUsage.rangeTooLong`（中英）。
- 验证：`api.test` 3/3、`trendData` 8/8、`TrendChart` 2/2、`UsageStats` 5/5；`tsc`/`eslint` 绿；已重建前端并同步（17:54）。

### 2026-10-20 · R4 / S12c 图表锁定高度（非最大化窗口被压扁）

- 现象：`fill` + `flex: 1 1 0` 在非最大化窗口把两张图各压到 ~150px，坐标轴挤成一团。
- 结论：**与 MIMO 一致——图表固定高度、页面整体滚动**，不做弹性伸缩。
- 改动：两张图 `height={300}`（去掉 `fill`）；`.summaryCharts` 改为 `flex: 0 0 auto`；`fill` 能力保留在组件里（`trendFillCard`），供将来需要撑满的场景使用。

### 2026-10-20 · R4 / S12b 双图布局（Token 消耗 + 请求次数）

- 问题：删掉环图后汇总页只剩一张固定高度的图，下方大片空白（见截图红框）。
- 事实：`by_day_model` 每个桶本来就带 `model_calls`，无需新接口即可画「请求次数」。
- 改动：
  - `trendData.ts` 增加 `TrendMetric = "tokens" | "calls"`，`buildTrendSeries(..., metric)` 按指标取值；新增单测「calls 按 model_calls 汇总」。
  - `TrendChart` 增加 `metric` / `title` / `allowSingleView` / `fill` 四个 props：请求次数图不显示"单模型"切换（该分解只对 token 有意义），并用 `fill` 撑满剩余高度。
  - 汇总页改为上下两张：`Token 消耗`（含视图切换）+ `请求次数`（按模型堆叠）。
  - 新增样式 `.summaryCharts` / `.trendFillCard` / `.trendTitle` / `.trendControls`；新增 i18n `trendTokensPanel` / `trendCallsPanel`。
- 验证：`trendData` 8/8、`TrendChart` 2/2；`tsc` / `eslint` 绿；已重建前端并同步（17:43）。

### 2026-10-20 · R4 / S12 布局调整（删按天、环图下沉）

- `ViewMode` 收敛为 `summary | by_agent | by_model`，删除「按天」tab 与 `DailyTrendCharts`（约 92 行）、`dayBars` 相关分支。
- 汇总页只留「KPI + 趋势图」：删掉三个环图（I/O 占比、专家分布、模型分布）与旧的每日柱图卡片；`SummaryView` 的 props 从 7 个减到 4 个。
- 专家/模型分布环图**本就在** `DimensionView` 里（`by_agent`/`by_model` 页各有一个环图 + 柱图 + 明细表），因此无需新建，只删掉 `granularity === "by_day"` 的分支条件。
- 汇总页取数简化为 `total` + `by_day_model` 两次并发请求（原先 4 次：by_agent / by_model / by_day / by_day_model），少两次往返。
- 清理失效导入：`useTheme`、`brandPrimary`、`formatDayTick`；`bucketColumnTitle` 去掉 `by_day` 分支。
- 验证：`tsc` EXIT=0、`eslint` EXIT=0；`api.test` 1 + `trendData` 7 + `TrendChart` 2 + `UsageStats` 5 = **15 例全绿**；已重建前端并同步进本机绿包（17:36）。

### 2026-10-20 · R4 / S11 趋势图（TDD，含原 S14）

**测试缝（动手前声明，取自 §7.6 A1~A5）**：①`buildTrendSeries`（连续日期 + Top3/其他 + 总计）；②`buildSingleModelSeries`（命中/未命中/输出三段）；③`daysFromWindow`（窗口 → 完整日期序列）；④`TrendChart` 组件（视图切换、默认模型、空态）。

**红绿循环（每步先写失败测试）**：

| 循环 | 测试 | 实现 |
|---|---|---|
| 1 | 日期轴连续、缺失日补 0 | `buildTrendSeries` 最小实现 |
| 2 | Top3 + 「其他」聚合 | 按模型总量排序取前 3，其余折叠 |
| 3 | 单模型三段 + 总计 | `buildSingleModelSeries` |
| 4 | 单模型下拉按消耗排序 | `listModelOptions` |
| 5 | 窗口 → 完整日期（range/month/day/回退） | `daysFromWindow` |
| 6 | 组件：默认总消耗视图、切单模型、默认选最高消耗模型、空态 | `TrendChart.tsx` + i18n 键 + 两个 less 类 |

**落地细节**：
- 新增 `trendData.ts`（纯函数，无 recharts 依赖）、`components/TrendChart.tsx`（`ComposedChart`：`Bar` 细柱 `maxBarSize=10` + `Line type="monotone"` + 虚线 `cursor`）。
- `index.tsx`：汇总视图并行多拉一次 `by_day_model`，`SummaryView` 接收 `crossBuckets` + `windowKey`，在 KPI 下方渲染趋势图（S12 会再调整布局、删环图）。
- i18n：`tokenUsage.trendTotal / trendSingleModel / trendCachedInput / trendUncachedInput / trendTotalLine`（中英各 5 条）。
- 样式：`.trendHeader`、`.trendModelPicker`。

**验证**：`trendData.test.ts` 7/7、`TrendChart.test.tsx` 2/2、`UsageStats.test.tsx` 5/5（合计 14 绿）；`npx tsc -b` EXIT=0；`eslint src/pages/Control/TokenUsage` EXIT=0。

**同步到本机绿包**（便于人工核验）：前端 `npm run build` 后 robocopy 到 `~/.octop/portable/packages/octop/dashboard`；后端源码同步到 `packages/octop` 并清掉该包下 68 个 `__pycache__`（哈希校验 pyc 在源码被就地替换时不会自动失效，必须手动清）。

**视觉返工（同日，首版观感未达预期）**：
- 默认区间改为**当月整月**（`defaultCurrentMonthRange()`，含 1 号到月末；测试 `api.test.ts` 锁定），`thisMonth` 快捷项同步改为整月。
- 图表视觉对齐参考图：顶部水平图例（圆点 + 12px）、总计改为**面积曲线**（`Area` + 垂直渐变，蓝 #4f6ef7）、堆叠柱收窄到 9px 且带 2px 圆角、Y 轴改成紧凑格式（`formatCompact`：1.4万 / 12.3k）、X 轴按天数自动隔一天一个刻度、网格只留横向虚线。
- 自定义 tooltip：日期标题 + 按值倒序的系列明细 + 分隔线下的总计行。
- 验证：`api.test.ts` 1/1、`trendData.test.ts` 7/7、`TrendChart.test.tsx` 2/2、`UsageStats.test.tsx` 5/5；`tsc` / `eslint` 绿；已重建前端并同步进本机绿包。

**第二轮视觉返工（同日：总计与模型同色、图例冗余、柱子过细、曲线偏硬）**：
- 总计曲线从图例移除（`legendType="none"`），描边改中性灰 `#94a3b8`（不再占用任何模型色），渐变填充同步改灰。
- 曲线类型 `monotone` → **`basis`**（更松的样条，包络更柔）。
- 堆叠柱 9px → **14px**、圆角 3px、透明度 0.9。
- 新增 `TREND_PALETTE` 粉彩配色（`#a5b4fc / #c4b5fd / #86efac / #fdba74`），单模型三段同步改粉彩（`#86efac / #a5b4fc / #c4b5fd`）。
- 结论留档：观感受限不在语言/框架，而在**饱和度、曲线类型、以及"总计"这种冗余系列抢视觉**。

**第三轮修正（同日）**：
- 曲线峰顶低于柱子：`basis` 是不穿点样条，峰值被抹平 → 改回 `monotone`（穿点、不过冲，峰值必然等于柱顶），描边加粗到 1.8。
- 拉伸窗口时曲线与柱子错位：recharts 入场动画在容器尺寸变化时按各自节奏补间 → Bar/Area 统一 `isAnimationActive={false}`。

**第四轮：窄窗口下曲线"穿过柱体"**：
- 现象：窗口缩窄后单日尖峰只占几像素，"0 → 峰值"的上升几乎垂直，看起来像曲线穿过柱子。
- 结论（写进文档以免反复讨论）：**"峰值贴顶"与"陡峭度"在窄宽度下互斥**——`basis` 柔但峰值低于柱顶，`monotone` 贴顶但窄时必然陡。
- 取舍：图表加**最小宽度 24px/天 + 横向滚动**，窄窗口改为滚动而不是压缩，曲线在任何宽度下保持可读、峰值仍贴顶。

**未做**：`composer` 级细节（图例可点击隐藏某个模型）留到 S12。

### 2026-10-20 · R4 / S10 前端拆文件（行为不变）

- 新增 `pages/Control/TokenUsage/api.ts`：`UsageUserOption` / `UsageBucket`（`model` 改为可选）/ `UsageSummary` / `UsageGranularity`、`fetchSummary`、`usageExportPath`、`usageExportFilename`、`rangeToWindowKey`、`defaultLast30dRange`。
- 新增 `pages/Control/TokenUsage/constants.ts`：`CHART_COLORS`、`IO_COLORS`、`CHART_TOOLTIP_STYLE`、`AXIS_TICK/AXIS_LINE`、`BAR_MARGIN(_WITH_LEGEND)`、`CHART_HEIGHT`（新增 `trend: 320` 供 S11 用）、`formatNumber`、`formatDayTick`。
- 新增 `pages/Control/TokenUsage/components/DonutCard.tsx`：原页面内的环图卡片组件。
- `index.tsx` 只保留页面骨架与图表格子：**1,067 → 872 行**；未改动任何渲染结果。
- 验证：`npx tsc -b` EXIT=0；`eslint src/pages/Control/TokenUsage` EXIT=0；`UsageStats.test.tsx` 5/5 通过。
- 备注：`TrendChart.tsx` 没有在 S10 建空壳——空文件会误导读者以为已有实现，留到 S11 与真实逻辑一起落。

### 2026-10-20 · R4 / S9 导出加「按天×模型」+ 统一本地日口径

- `src/octop/api/common/usage_xlsx.py`：`build_usage_xlsx()` 新增可选参数 `by_day_model`，追加一张纯表格 sheet（日期 / 模型 / 输入 / 命中缓存 / 未命中缓存 / 输出 / 总计 / 轮数），带合计行与自动筛选，不画图（目标态：让趋势图的数字可核对）。
- `src/octop/api/routers/usage.py`：导出前多取一次 `by_day_model` 并传入 builder。
- `src/octop/i18n/{zh,en}.json`：新增 `usage_export.sheet_by_day_model`（按天×模型 / By day × model）。
- **口径统一（决策）**：`by_day` 的日期桶也改为按查看者本地时区截断（原为 UTC），避免与新的 `by_day_model` 差一天；`day_expr` 上移到分支外统一计算。新增 `test_by_day_buckets_use_local_day` 锁定行为。
- 测试：`tests/integration/test_usage_api.py::test_user_export_xlsx` 增断言（表名「按天×模型」、列头、单行、合计 22）；`pytest tests/integration/test_usage_api.py` 22/22；`pytest tests/unit/db/*usage*` 16/16；ruff / mypy 均通过。

### 2026-10-20 · R4 / S8 后端 `by_day_model` 完成

- `src/octop/infra/db/repos/usage.py`：`summary()` 新增 `elif granularity == "by_day_model"`——`GROUP BY bucket, model`，bucket 额外带 `model`，`ORDER BY bucket ASC, total_tokens DESC`，`LIMIT 3000`。
- `src/octop/infra/db/repos/_base.py`：`sql_unix_day_bucket()` 新增 `offset_minutes` 参数（默认 0，保持既有 `by_day` 行为不变）。
- 跨天桶按**查看者本地时区**截断：窗口边界本来就是本地时间，若按 UTC 截断，晚上 8 点后的消耗会被记到前一天。已由 `test_by_day_model_buckets_use_local_day` 锁定。
- `src/octop/api/routers/usage.py`：模块文档串补枚举与 `by_day_model` 说明（路由本身是透传，无白名单）。
- 测试：`tests/unit/db/test_usage_by_day_model.py` 4 例（多行合并 / 本地日切分 / 空区间 / `(unknown)` 桶）+ `tests/integration/test_usage_api.py::test_api_summary_by_day_model`。
- 验证：`pytest tests/unit/db/test_usage_by_day_model.py` 4/4；`pytest tests/integration/test_usage_api.py` 22/22；`ruff check` 与 `mypy` 均通过。
- **已知口径差异（待定）**：老 `by_day`（旧「按天」tab 与 Excel 的「按天」表）仍按 UTC 截断，新 `by_day_model` 按本地。旧 tab 本期会删除，但 Excel 的「按天」表仍在——是否一并改成本地日，需在 S9 决定。

### 2026-10-20 · R4 需求对齐（grill 11 轮）

- 目标态：小米 MIMO 用量面板（KPI 一行 + 大趋势图；总消耗按模型堆叠 + 总计曲线；单模型按缓存命中/未命中/输出堆叠）。
- 关键事实核查：用量接口只有单维度聚合（`by_day`/`by_agent`/`by_model`），缺「天 × 模型」交叉 → 需新增 `by_day_model`（`infra/db/repos/usage.py:266-380` 加一个 `elif`）。
- 计量语义确认：`total = input + output`（写入时算好，`:188`）；`input` 含缓存命中部分；命中率 = `cache_read / input`（`:382-386`）。
- 产出：§7.3 需求规格（R4-1~R4-10）、§7.4 决策 D-R4-1~11、§7.5 技术方案（含接口 JSON 样例、计量语义表、前端实现要点、文件结构）、§7.6 验收标准 A1~A9、§7.7 步骤 S8~S14。
- 纠错：把第 7 张 KPI 卡片误判为「总费用」，实为「平均每轮」，已记入 §7.8。

### 2026-10-20 · R1 验收通过（补记）

- 验证（b13 全新首启白板实例）：连通性测试一次后，取消勾选/改动模型不再要求重测，「继续」保持可点。
- 说明：此前 S2 一直标「待目视核验」，实际已在首启向导中验过，现补记为通过。

### 2026-10-20 · R3 实施（S6 完成）

- `ChatInputPreviewBar.tsx`：移除 model chip 渲染与 `selectedModel` / `onModelChange` props，`hasContent` 不再含 model；顺便去掉 `Cpu`、`modelShortLabel` 两个 import。
- `ChatInput.tsx`：预览条调用处不再传上述两个 props。
- `UserMessageComposerTags.tsx`：移除历史消息的 model 标签、`hasUserComposerTags` 中的 `context.model` 判据，以及失效 import。
- 验证：`npx tsc -b` EXIT=0；`ChatInput.prefill.test.tsx` + `MessageBubble.userAvatar.test.tsx` + `ChatInputActionsRow.test.tsx` 共 **3 文件 / 20 用例全绿**。
- 未做：未构建前端产物、未打包（按「攒着」的节奏）。

### 2026-10-20 · R2 验收通过 + 启动慢的归因复核

- 实测结果：窗口四边可拖动缩放，验收通过。
- 期间反馈「一直停在加载界面」，实为**冷启动慢**，非本次改动引入：壳进程 10:14:52 启动 → 后端 10:15:53 开始建目录/编工具图 → 10:16:30 agent 起来 → 约 110s 后进界面。该 exe 是首次冷启动（旧客户端已关闭，后端由新壳完全自起），与 005 记录的「全新首建 ~70s + 现场编译 ~59s、冷机更慢」一致；改动只涉及注入 JS 与窗口事件钩子，不参与 boot 链路。
- 后续启动应回落到 10~15s（热缓存）。compileall 首启加速仍按此前结论「先记着」。

### 2026-10-20 · R2 实施（S3/S4 完成）

- `desktop/src/window_chrome.go`：注入脚本新增 `edgeDir()`——四边 6px 带映射 8 向缩放光标；`mousedown` 命中边缘带时 `preventDefault` + `stopImmediatePropagation` + `invoke('wails:resize:<cursor>')`，并跳过拖拽 arm；`mousemove` 空闲时维护光标；`document mouseleave` 复位。
- `desktop/src/main.go`：主窗挂 `events.Windows.WindowMaximise` / `WindowRestore`，`ExecJS` 维护 `window.__octopMaximised`（最大化时边缘不响应）。
- `dashboard/src/utils/desktopChrome.ts`：新增 `DESKTOP_RESIZE_EDGE_PX=6`、`desktopResizeCursorAt()`、`isDesktopWindowMaximised()`、`installDesktopWindowResize()`；`installDesktopWindowDrag` 的 mousedown 增加边缘跳过。
- `dashboard/src/hooks/useDesktopChrome.ts`：挂载时同时安装 drag 与 resize。
- 测试：`window_chrome_test.go` 断言补 `wails:resize:` / `__octopMaximised` 两条 needle；`desktopChrome.test.ts` 新增 3 例（边缘光标映射 / 边缘按下发起 `wails:resize:e-resize` / 最大化时边缘不响应），并把既有拖拽用例的 mousedown 补上 `clientX: 400`（原先默认 0，正好落在左边缘带）。
- 验证：`go build ./...` / `go vet ./...` 绿；`go test -run "TestDragOverlayJS|TestDesktopDragRegionClass|TestSplashHTML"` 3/3 绿；`npx tsc -b` EXIT=0；`desktopChrome.test.ts` 14/14 绿。
- 说明（与初版计划的偏差）：原计划「先只改壳、验通再做前端」，实操改为壳与前端同一轮落地——两边靠 `octopDragReady` 标志互斥，只改一边会变成谁先注册谁生效的竞态，单独测壳可能测出假阴性。
- 验收壳：`desktop/src/元控智能-resize-test.exe`（17.3MB，10:13 构建，未打包、未动安装包）。注意旧前端产物没有边缘跳过逻辑，若新版前端未同步，建议先拖**下边/右边**（避开顶部 32px 拖拽带）验证机制。

### 2026-10-20 · R1 实施（S1 完成）

- `dashboard/src/pages/Setup/steps/ModelStep.tsx`：删除 8 处 `resetTest()`（全选 / 全不选 / 单项勾选 / 手动加模型 ×2 / 删模型 ×2 / `mergeRemoteModels` 内部冗余）；`resetTest` 定义处补注释写明「连通性只与连接参数有关，模型列表变更不失效」。
- 剩余 5 处调用点均为连接参数类：`applyPreset` / `handleTest` 入口 / 预设表单 `onValuesChange` / 自定义表单 `onValuesChange` / 模式切换。
- 验证：Node 24 下 `npx tsc -b` **EXIT=0**。
- 未做：未跑全量 vitest（该文件无既有测试，Setup 目录零测试文件）；未打包（按既定节奏，验收后统一打包）。

### 2026-10-20 · 立档

- `plan/v0.1b/` 原为空目录，本期起作为进行中版本的文档目录。
- 结构沿用 007（需求分诊 → 决策 → 方案 → 步骤 → 记录），因本文件横跨整个 v0.1b 周期，把「需求清单」提升为常驻章节而非一次性分诊。
- 与 v0.1a 的 007/008 无内容重叠：那两篇是已交付的历史，本文件只记本期新增项。

## 7. 专题：Token 统计页改版（R4）

> 定位：**不是小修小补**——涉及信息架构、图表形态、统计口径与导出，单独立节。流程：先对齐需求 → 再出方案 → 分批交付。

### 7.1 现状实证

| 事实 | 位置 |
|---|---|
| 页面主体是**单文件 1,067 行**（筛选 + 顶部指标 + 四个维度视图 + 导出） | `dashboard/src/pages/Control/TokenUsage/index.tsx` |
| 顶部指标卡片由 `UsageStats` 渲染，列数按容器宽度自适应 | `UsageStats.tsx:54`；`visibleStatCount` :18 |
| 图表库 = **recharts**；柱图统一封装为 `UsageBarChart`（自带轴/图例边距处理） | `index.tsx:23-35`、`:156` |
| 汇总页三个环形图：输入/输出、专家分布、模型分布；分布超 8 项折叠为「…」 | `toPieData` :391-412 |
| 「按天」视图 = 两张并排柱图（Token 堆叠 + 对话轮数） | `DailyTrendCharts` :300-389 |
| 数据来源 `/usage/*`（封装在页面内的 `fetchSummary` 等函数） | :414 起 |
| 顶部口径提示：部分消耗（记忆总结、召回等）尚未纳入 | `tokenUsage` 文案段 |

### 7.2 已确认的渲染缺陷（对应截图）

| 现象 | 根因 | 位置 |
|---|---|---|
| 「每日消耗趋势」变成一整块蓝色矩形 | Token 堆叠柱**没设 `maxBarSize`**，只有一天数据时柱子撑满绘图区（对照轮数图设了 36） | `index.tsx:340-354` vs `:381` |
| 三个环形图几乎为空：满环 + 单个图例 | 只有一天/一个专家/一个模型时，`toPieData` 只产出单个分片，环图失去意义 | `:391-412` |
| 卡片高度不齐、图例占位过大、右侧大片留白 | `chartCard` 固定高度 + `PieChart` 尺寸写死 | `index.module.less` |

### 7.3 需求规格（已对齐，2026-10-20）

目标态：对齐小米 MIMO 用量面板——**KPI 一行 + 一张大趋势图**，图上看得见日期、看得见每个模型的消耗。

| # | 需求 | 具体形态 |
|---|---|---|
| R4-1 | 趋势图数据 | 新增后端粒度「天 × 模型」，返回每日每模型的各分量；前端一次拉取后 pivot |
| R4-2 | 总消耗视图 | X 轴日期；每天一根**细堆叠柱**，按模型分色；其上叠一条**总计平滑曲线**；十字准线 + 分层 tooltip（日期 → 总计 → 各模型明细） |
| R4-3 | 单模型视图 | 顶部切「单模型 Token 消耗」后：选一个模型，柱按「命中缓存输入 / 未命中缓存输入 / 输出」堆叠，曲线为该模型当日总计 |
| R4-4 | 模型分色 | **Top 3 + 「其他」**（灰色），不是 Top 8 |
| R4-5 | 时间轴 | 连续日期轴，**刻度隔一天一个**（10-01、10-03…）；无数据的日期补 0 占位，有消耗就在该日出柱 |
| R4-6 | 区间 | 上限 **1 个月**；保留日期区间选择器（`range:` 契约不变）+「今天 / 近 7 天 / 本月」快捷项 |
| R4-7 | 布局 | KPI 行 → 新趋势图（占满原三环图区域，不留空白）；删「按天」tab、删「输入/输出占比」环图；专家/模型分布环图下沉到各自 tab |
| R4-8 | KPI | 7 项原样保留，仅视觉微调 |
| R4-9 | 导出 | Excel 增加「按天×模型」明细工作表（纯表格，放最后） |
| R4-10 | 范围 | 本次只重做汇总页；另两个 tab 仅做环图下沉与卡片对齐，不改其柱图/表格逻辑 |

**本期不做（非目标）**：按专家/按模型 tab 的图形重做、图表下钻（点专家看其趋势）、费用/单价体系、「记忆总结/召回」埋点补齐（顶部提示文案保留原样）。

### 7.4 决策记录

| # | 决策点 | 结论 | 日期 |
|---|---|---|---|
| D-R4-1 | 图表数据形态 | 新增后端粒度 `by_day_model`，一次返回全量，前端 pivot 出两个视图；不改表结构、不改现有契约 | 2026-10-20 |
| D-R4-2 | 图表交互 | 两个视图都要（总消耗 / 单模型），都要十字准线 + 分层 tooltip | 2026-10-20 |
| D-R4-3 | 模型分色数量 | Top 3 + 「其他」 | 2026-10-20 |
| D-R4-4 | 单模型下拉 | 列全部有消耗模型；默认消耗最高者；「其他」不可选；从总消耗切换时带过去已点选模型 | 2026-10-20 |
| D-R4-5 | 时间轴 | 连续日期轴，刻度隔一天；缺数据补 0 | 2026-10-20 |
| D-R4-6 | 区间与筛选器 | 上限 1 个月；保留 RangePicker + 快捷项；不做年/月选择器 | 2026-10-20 |
| D-R4-6b | **「按月」的口径** | 指的是**当月整月**（10-01 → 10-31），不是"近 30 天"或"月至今"；默认区间改为当月整月，`thisMonth` 快捷项同步改为整月 | 2026-10-20（修正） |
| D-R4-7 | 汇总页布局 | KPI → 趋势图（占满环图区域）；删按天 tab、删 I/O 环图；分布环图下沉 | 2026-10-20 |
| D-R4-8 | KPI 卡片 | 7 项保留，仅视觉微调 | 2026-10-20 |
| D-R4-9 | 导出 | 加「按天×模型」明细工作表 | 2026-10-20 |
| D-R4-10 | 改动边界 | 本轮只重做汇总页，另两 tab 仅轻量对齐 | 2026-10-20 |
| D-R4-11 | 文件结构 | 拆分 `index.tsx`（页面/筛选/状态）、`components/TrendChart.tsx`、`components/DonutCard.tsx`、`api.ts`（取数/导出） | 2026-10-20 |

### 7.5 技术方案

#### 7.5.1 接口契约

`GET /admin/usage/summary?window=range:2026-09-21:2026-10-20&granularity=by_day_model[&agent_id=…][&user_id=…]`

```jsonc
{
  "granularity": "by_day_model",
  "range_start": 1758384000, "range_end": 1760975999,
  "total_tokens": 13480, "input_tokens": 13318, /* …同现有 totals… */
  "buckets": [
    { "key": "2026-10-01", "label": "2026-10-01", "model": "mimo-v2.6-flash",
      "input_tokens": 7158816, "uncached_input_tokens": 900000,
      "cache_read_tokens": 6258816, "cache_write_tokens": 0,
      "output_tokens": 98069, "reasoning_tokens": 0,
      "total_tokens": 7256885, "model_calls": 12, "turns": 12 }
  ]
}
```

实现：`infra/db/repos/usage.py::summary()` 增加 `elif granularity == "by_day_model"`，`GROUP BY bucket, model`，`LIMIT 2000`；bucket dict 多一个 `model` 字段。导出侧复用同一次调用。

#### 7.5.2 计量语义（写代码前必须对齐，来自 `usage.py:145-192/381-386`）

| 字段 | 含义 | 用途 |
|---|---|---|
| `input_tokens` | prompt 总 token（**含**缓存命中部分） | KPI「输入」、命中率分母 |
| `uncached_input_tokens` | 未命中缓存的输入 | 单模型视图第二段 |
| `cache_read_tokens` | 命中缓存读入 | 单模型视图第一段、命中率分子 |
| `cache_write_tokens` | 写入缓存 | **本期不画**（MIMO 也没这一段） |
| `output_tokens` | 输出 | 单模型视图第三段 |
| `total_tokens` | 写入时即 `input + output` | 曲线与堆叠高度 |

单模型三段之和 ≈ `total_tokens`（不含 cache_write），这一点要在 tooltip 合计行标注口径。

#### 7.5.3 前端实现要点

| 点 | 做法 |
|---|---|
| 补齐日期 | 用 `dayjs` 遍历 `range_start..range_end` 生成完整日期序列，缺失日补 0 |
| Top3 + 其他 | 按区间总量排序取前 3，其余在**前端**聚合为 `其他`（后端不做，避免口径再分叉） |
| 双视图 pivot | 一次 `by_day_model` 数据 → 总消耗：按 model 分组求和 `total_tokens`；单模型：筛出该 model，堆叠 `cache_read / uncached / output` |
| 组件 | recharts `ComposedChart`：`Bar`（stackId，`maxBarSize≈10`）+ `Line`（`type="monotone"`，`dot` 仅 hover 显示）+ 自定义 `Tooltip` + `cursor` 虚线 |
| 刻度 | `XAxis interval={1}`（隔一天），`tickFormatter` 输出 `MM-DD`，首尾必显示 |
| 空态 | 区间内无任何消耗 → 卡片内 `Empty`；有日期但某天为 0 → 该天柱高 0，不留空位 |
| 币种/单位 | 统一 `formatNumber`，tooltip 与 KPI 保持同一格式 |

#### 7.5.4 放在哪里

```
pages/Control/TokenUsage/
  index.tsx            // 页面骨架、筛选、tab 状态、取数
  api.ts               // summary / export 请求与 window key 组装
  components/
    TrendChart.tsx     // 新趋势图（双视图 + tooltip + 十字准线）
    DonutCard.tsx      // 下沉后的分布环图
  index.module.less
```

### 7.6 验收标准

| # | 验点 | 通过口径 |
|---|---|---|
| A1 | 日期可见 | 选 1 个月区间后，X 轴连续显示日期刻度（隔一天一个），最左最右都有标注 |
| A2 | 每天有柱 | 中间某天有消耗即在该日出柱；无消耗的日期留空位但轴不断 |
| A3 | 总消耗视图 | 柱按模型分色，Top 3 + 其他；曲线压在柱顶；tooltip 分层显示日期/总计/各模型 |
| A4 | 单模型视图 | 切换后可选模型，柱变为「命中缓存/未命中缓存/输出」三段，曲线为该模型总计；「其他」不可选 |
| A5 | 模型 > 3 | 第 4 名及以后合并进「其他」，颜色为灰，tooltip 里可展开看「其他」构成（可选） |
| A6 | 区间上限 | 选超过 1 个月时给提示并收窄，不发起超范围请求 |
| A7 | 布局 | 汇总页 KPI 下方即趋势图，原环图区域无空白；「按天」tab 已移除 |
| A8 | 导出 | Excel 多一张「按天×模型」表，行数与页面口径一致 |
| A9 | 回归 | 按专家/按模型两 tab 仍正常，环图下沉后位置正确 |

### 7.7 步骤执行表

| # | 事项 | 实施要点 | 验证口径 | 状态 |
|---|---|---|---|---|
| S8 | 后端 `by_day_model` | `usage.py` 加分支（`GROUP BY bucket, model`，`LIMIT 3000`）；`sql_unix_day_bucket` 增 `offset_minutes`；router 文档串补枚举；单测 4 例 + 集成 1 例 | 单测覆盖：多行合并 / 本地日切分 / 空区间 / 无 model；集成覆盖接口可达与 `model` 字段 | ✅ 2026-10-20（ruff+mypy 绿；unit 4/4、integration 22/22） |
| S9 | 导出多一张表 | `usage_xlsx.py` 增「按天×模型」纯表格 sheet（无图，含合计行与筛选）；router 传新 buckets；`by_day` 一并改本地日口径 | 集成测试断言表名/列头/行数/合计 | ✅ 2026-10-20（集成 22/22；ruff+mypy 绿） |
| S10 | 前端拆文件 | 拆出 `api.ts`（类型 + 取数/导出 + 窗口键）、`constants.ts`（配色/边距/格式化）、`components/DonutCard.tsx`；`TrendChart.tsx` 留到 S11 与实现一起落 | `tsc` 绿 + `eslint` 绿 + `UsageStats.test.tsx` 通过 | ✅ 2026-10-20（tsc EXIT=0、eslint EXIT=0、5/5 绿；`index.tsx` 1,067 → 872 行） |
| S11 | 趋势图实现（TDD） | `trendData.ts`（纯函数）+ `components/TrendChart.tsx`（ComposedChart：细堆叠柱 + 总计曲线 + 十字准线）；接入 SummaryView 并新增 `by_day_model` 取数 | A1~A5 逐条 | ✅ 2026-10-20（先红后绿：7 纯函数用例 + 2 组件用例；tsc/eslint 绿） |
| S12 | 布局调整 | 删按天 tab、删 I/O 环图、环图下沉、新图占位 | A7、A9 | ✅ 2026-10-20（tsc/eslint 绿；4 个测试文件 15 例全绿） |
| S13 | 筛选器与上限 | 1 个月上限（31 天）+ 日历禁用超限日期 + 超限自动收窄并提示；快捷项沿用现有（今天/昨天/近7天/近30天/本月=整月/上月） | A6 | ✅ 2026-10-20（TDD：3 例区间用例；tsc/eslint 绿） |
| S14 | 前端单测 | 并入 S11 按 TDD 先行（不再单列） | vitest 全绿 | ✅ 2026-10-20（见 S11） |

### 7.8 勘误记录（我的错误）

| 我此前的说法 | 事实 | 依据 |
|---|---|---|
| 「顶部第 7 项是『总费用』，数值等于总 Token 数（13,480），没有真实计价」 | **错**。第 7 项是「平均每轮」tokens（`tokenUsage.avgPerTurn`），页面从未有过费用卡片 | `dashboard/src/pages/Control/TokenUsage/index.tsx:272-276`；实机截图确认 |

教训：截图里被截断的卡片标签不能靠猜，应当直接查 `usageStatItems()` 的字段来源再下结论。
