# 001 · UI 修改与设计（v0.1b 汇总台账）

> 状态：骨架已建，待需求补充（2026-10-20）
> 定位：**v0.1b 期间所有 UI 相关的修改与设计决策的唯一入口**。领导反馈、设计稿、逐轮实现与验收记录全部追加到本文件，不再另开文档。
> 前序：`plan/v0.1a/007-ui-adjustments.md`（模型设置页重构）、`plan/v0.1a/008-sidebar-slim.md`（侧边栏精简 + 设置中心）已完成，属上一版台账；本文件从本期新需求 `R1` 起编号。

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

| # | 反馈原文（用户转述） | 涉及页面 | 分诊（纯 UI / 需后端 / 需打包） | 状态 |
|---|---|---|---|---|
| R1 | 新装用户进入模型设置引导页，点「测试连通性」后拉模型列表并默认全选；此时只要改动模型勾选（如取消某个），就得**重新测一次连通性**才允许下一步 —— 不合理，连通性测一次即可，改模型不应再测 | 首启向导 · 模型设置步（`dashboard/src/pages/Setup/steps/ModelStep.tsx`） | 纯 UI（前端状态机，后端零改动） | 已实现，待目验 |
| R2 | 客户端窗口不能自由拉伸（拖边框无效），只有最大化按钮可用；希望能拉宽/拉高窗口 | 桌面壳主窗口（`desktop/src/main.go` + `desktop/src/window_chrome.go`） | 纯壳（Wails 窗口层，前端仅光标反馈） | 方案待确认 |

## 3. 决策记录

| # | 决策点 | 结论 | 裁定日期 |
|---|---|---|---|
| D1 | 连通性结果的失效条件 | 只有**连接参数**变化才重置：切预置、切「预置/自定义」、改名称/API Key/Base URL；**模型列表的一切操作（勾选、全选、全不选、手动增删）不再重置** | 2026-10-20 用户确认 |
| D2 | 测试通过后把模型全取消勾选，还能点「继续」吗 | 保持可点，由现有草稿校验兜底报「请先添加模型」（`collectPresetDraft` :347）；不新增按钮禁用规则 | 2026-10-20 按建议默认执行（用户未单独提出异议；如需改为禁用再说） |
| D3 | R2 实现路径 | **A（推荐）**：注入 JS 监听窗口四边 6px 内的 mousedown → 走 Wails 既有 `wails:resize:<edge>` 消息；**B**：给主窗开 `Windows.WebView2CompositionHosting` 走 Wails 原生边缘命中；**C**：放弃无边框（不推荐） | 待用户选择 |
| D4 | 边缘感应宽度 / 最大化时行为 | 6 CSS px；最大化态由壳注入 `window.__octopMaximised` 标志，边缘不响应（与 Wails 自身命中逻辑一致） | 待用户确认 |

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

## 5. 步骤执行表

| 编号 | 事项 | 实施要点 | 验证口径 | 状态 |
|---|---|---|---|---|
| S1 | 移除模型列表相关的 `resetTest` | 按 §4 表格删 8 行；在 `resetTest` 定义处补注释说明「仅连接参数变更才重置」 | `grep resetTest` 只剩连接参数类调用点；`npx tsc -b` 零错误 | ✅ 2026-10-20（剩 5 处：applyPreset / handleTest 入口 / 两表单 onValuesChange / 模式切换；tsc EXIT=0） |
| S2 | 手工验收 | 需 setup 未完成的实例（新 `OCTOP_HOME` 或新装包）：测试连通 → 取消勾选/全不选/删模型/加模型 → 按钮仍可点、无需复测；改 API Key → 按钮回到禁用 | 逐项手工过一遍 | 待用户目验（需未完成 setup 的实例） |
| S3 | R2 壳侧边缘缩放 | `window_chrome.go` 注入脚本加边缘判定与 `wails:resize:*`；`main.go` 挂最大化/还原状态注入 | `go build ./...` + `go vet` 绿；`window_chrome_test.go` 既有断言不破 | ✅ 2026-10-20（build/vet 绿；window_chrome_test 3/3 绿） |
| S4 | R2 前端同款逻辑 | `desktopChrome.ts` 加边缘判定（与壳注入保持同阈值、同消息） | `npx tsc -b` 绿 | ✅ 2026-10-20（tsc EXIT=0；desktopChrome.test 14/14 绿） |
| S5 | R2 手工验收 | 起开发壳：拖四边/四角可缩放、光标形态正确、最大化后边缘不响应、标题栏拖拽与双击最大化不受影响 | 用户目验 | ✅ 2026-10-20 用户实测「可以拖动了」（壳 `元控智能-resize-test.exe`） |

## 6. 问题与改动记录（随做随记）

### 2026-10-20 · R2 验收通过 + 启动慢的归因复核

- 用户实测：窗口四边可拖动缩放，验收通过。
- 期间用户报「一直停在加载界面」，实为**冷启动慢**，非本次改动引入：壳进程 10:14:52 启动 → 后端 10:15:53 开始建目录/编工具图 → 10:16:30 agent 起来 → 约 110s 后进界面。该 exe 是首次冷启动（旧客户端已关闭，后端由新壳完全自起），与 005 记录的「全新首建 ~70s + 现场编译 ~59s、冷机更慢」一致；改动只涉及注入 JS 与窗口事件钩子，不参与 boot 链路。
- 后续启动应回落到 10~15s（热缓存）。compileall 首启加速仍按用户此前裁定「先记着」。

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
- 未做：未跑全量 vitest（该文件无既有测试，Setup 目录零测试文件）；未打包（按用户节奏，验收后统一打包）。

### 2026-10-20 · 立档

- `plan/v0.1b/` 原为空目录，本期起作为进行中版本的文档目录。
- 结构沿用 007（需求分诊 → 决策 → 方案 → 步骤 → 记录），因本文件横跨整个 v0.1b 周期，把「需求清单」提升为常驻章节而非一次性分诊。
- 与 v0.1a 的 007/008 无内容重叠：那两篇是已交付的历史，本文件只记本期新增项。
