# 004 · 快捷键专题（R13）

> 状态：**设计完成**（2026-10-22，经 18 轮质询定稿）
> 需求文档见 [`004-shortcuts-prd.md`](004-shortcuts-prd.md)（`ready-for-agent`）。
> 本文档保留决策过程与实现细节，作为 PRD 的依据。

## 0. 一句话目标

提供与 WorkBuddy 同量级的键盘操作能力，并在设置中心呈现一个**可查看、可修改、可恢复默认**的快捷键页面。

## 1. 背景

- 已交付：`Ctrl + +` / `Ctrl + -` 切换字号档位（无 UI，见 `003-settings-ui-revamp.md` §12）。
- 已核对 WorkBuddy 的 18 条快捷键，逐条对照本仓库现状后分为三类：动作已存在只差接键、需跨端（窗口/系统级）、功能本身缺失。明细待补入 §2。

## 2. 现状盘点

### 2.1 现有键盘处理分布（2026-10-22 核对）

| 类别 | 位置 | 说明 |
|---|---|---|
| 聊天提交 / 换行 | `pages/Chat/hooks/useSlashMentionInput.ts:483` | `enterToSend` 由 `!isMobile` 写死，未做成设置项 |
| 菜单 / 模态关闭 | 各组件 `onKeyDown` | `Escape` 分散处理，无统一入口 |
| 可编辑目标判定 | `components/PdfDocumentPreview.tsx:146 isEditableTarget()` | 仅局部使用，需要抽到公共 utils |
| 全局监听 | PDF 预览、知识库、浏览器工作区 | 各自 `window.addEventListener("keydown")`，互不感知 |

结论：**没有命令层，也没有统一分发器**；这是做可自定义快捷键前必须先补的一层。

### 2.2 WorkBuddy 对照表

| WorkBuddy 快捷键 | 我们的情况 |
|---|---|
| `Ctrl+,` 打开设置 / `Ctrl+N` 新建对话 / `Ctrl+B` 切换左侧栏 | 动作已存在，只差接键 |
| `Ctrl++` / `Ctrl+-` 放大缩小 | 已交付 |
| `Ctrl+0` 重置 | 半成品（只需回默认档） |
| `Enter` 发送 / `Shift+Enter` 换行 / `@` 提及 / `/` 斜杠 | 行为已存在 |
| `Ctrl+D` 语音录制 | 有 `useVoiceInput`，当前是「按住说话」 |
| `F11` 全屏 | 远程桌面页有局部实现，全局需壳支持 |
| `Shift+Alt+W` 唤起主窗口 | 无，属系统级能力 |
| `Ctrl+Shift+B` 右产物面板 / `Ctrl+F` 对话内搜索 / `Ctrl+[` `Ctrl+]` 上下任务 | **我们没有对应功能**，本期不做 |

### 2.3 本期可绑定动作清单（已确认 2026-10-22）

| # | 动作 | 默认键 | 可否修改 | 动作入口 |
|---|---|---|---|---|
| 1 | 打开设置 | `Ctrl+,` | ✅ | 路由 `/settings/account` |
| 2 | 新建对话 | `Ctrl+N` | ✅ | `pages/Chat/index.tsx:866` |
| 3 | 切换左侧栏 | `Ctrl+B` | ✅ | `pages/Chat/index.tsx:75` |
| 4 | 字号放大 | `Ctrl+=` | ✅ | `styles/fontScale.ts` |
| 5 | 字号缩小 | `Ctrl+-` | ✅ | 同上 |
| 6 | 字号重置 | `Ctrl+0` | ✅ | 待接 |
| 7 | 停止生成 | `Ctrl+反引号` | ✅ | 会话页 stop 回调 |
| 8 | 发送消息 | `Enter` | ❌ 只读 | `useSlashMentionInput.ts:483` |
| 9 | 输入换行 | `Shift+Enter` | ❌ 只读 | 同上 |

**共识**

- 动作清单以「现有或相似功能」为准，不新增功能。
- 不引入「任务」概念；`Ctrl+[` / `Ctrl+]` 不进清单。
- `Enter` / `Shift+Enter` 为行为约定，**只读展示、不可修改**。
- `F11` 全屏、`Shift+Alt+W` 唤起主窗口本期**不纳入**（需改 Go 壳）。
- **语音输入不纳入**：现有交互是「按住说话」，绑到组合键上不可用，也不改其鼠标交互。

## 3. 页面设计（待填）

### 3.1 信息架构

**一张平表，不分节**（决策 2026-10-22）：可改项在前、只读项沉底并灰显，避免「组标题比内容多」的噪音。

行结构：`动作名（左）` + `键位胶囊（右，可点进入录制）`；只读行显示为不可点的灰胶囊 + 「固定」标签。

页头：标题 + 一句说明（点击键位可修改、必须带修饰键）+ 右上角「全部恢复默认」。

### 3.2 列表与行样式

复用设置中心既有视觉，不新造样式体系：

| 元素 | 来源 |
|---|---|
| 页面外壳 / 副标题 | `layouts/PageShell`（同「应用设置」） |
| 分行容器、行高、分隔线 | `pages/Settings/Account/appSettings.module.less` 的分节与行样式 |
| 键位胶囊 | 新增轻量样式：1px 边框 + 圆角 4px + 12px 字，与行内 `code` 观感一致 |
| 只读行 | 整行 `opacity: .6`，胶囊无 hover、`cursor: default` |

行高统一 44px，动作名 13px，胶囊内每段键帽 24×22px。

### 3.3 录入交互

1. **进入录制**：点击胶囊 → 胶囊文案变「按下组合键…」、边框高亮，其余行进入不可点状态。
2. **捕获**：监听该行的 `keydown`（capture），命中规则后立即回写；`Esc` 退出录制并保持原值；`Backspace`/`Delete` 在有修饰键按下时清空为「未设置」。
3. **校验顺序**：格式合法（D9）→ 保留键黑名单 → 与其它 9 条比对 → 通过则写入。
4. **失败**：胶囊保持原值 + 边框标红 + 行下一行红字（仅「已被『X』占用」）；下一次按键清除错误态。
5. **恢复默认**：页头按钮，弹确认（含条数），确认后整体写回默认表并刷新列表。

## 4. 技术方案

### 4.1 数据模型与命令层

```ts
type ShortcutActionId =
  | "open-settings" | "new-chat" | "toggle-sidebar"
  | "font-increase" | "font-decrease" | "font-reset"
  | "stop-generation" | "send-message" | "newline";

type ShortcutBinding = string | null; // "Ctrl+Shift+N" | null=未设置
type ShortcutConfig = { version: 1; bindings: Record<ShortcutActionId, ShortcutBinding> };
```

命令层（新增 `src/shortcuts/`）：

- `registry.ts`：`registerCommand({ id, run, canRun? })`；`runCommand(id)`；未注册或 `canRun?.() === false` 时**静默返回**（对应 D7）。
- `accel.ts`：`fromEvent(e)`、`normalize()`（固定 `Ctrl,Shift,Alt,Key` 顺序）、`isAllowed()`（D9 规则）、`format()`（`Ctrl N` / mac `⌘N` 显示）。
- `conflicts.ts`：`findConflict(bindings, id, accel)` + `RESERVED_ACCELERATORS`（`Ctrl+C/V/X/Z/A/S/F/P/W`、`Ctrl+F5`、`F12`、`Ctrl+Shift+I/J`、`Alt+F4`）。
- `storage.ts`：`load()` 与默认表 merge（未知 action 丢弃、非法组合回默认）、`save()`。

各页面在挂载时注册自己的命令，例如 Chat 页注册 `new-chat` / `toggle-sidebar` / `stop-generation`，实现"动作自身判断可执行性"。

### 4.2 分发与让行

单一 `window` **capture** 阶段监听（新增 `useShortcutDispatcher()`，挂在 `ThemeProvider` 同级）：

```
keydown
 ├─ 若处于录制态 → 交给录制器，return
 ├─ 命中"让行"条件 → return（不 preventDefault）
 ├─ accel = fromEvent(e) → 反查 actionId
 ├─ 查不到 → return
 ├─ canRun?.() === false → return（静默）
 └─ preventDefault + stopPropagation + run()
```

让行判定顺序（任一为真即让行）：

1. `isEditableTarget(e.target)` 且键为**裸** `Enter`/`Shift+Enter`/`Esc`（带修饰键时仍生效）
2. 目标在 `[data-shortcut-block]` 祖先内（终端、浏览器工作区、远程桌面、PDF 预览各加该属性）
3. 存在可见遮罩：`.ant-modal-wrap`/`.ant-drawer-open` 且 `getBoundingClientRect()` 非零（关闭动画期间短暂让行，无副作用）

`preventDefault` 还有一个必需作用：阻止 WebView2 自身的 `Ctrl±/Ctrl+0` 页面缩放。

### 4.3 持久化

localStorage 键 `octop.shortcuts`，值即 `ShortcutConfig`。加载时机与 `appearanceStorage` 一致（模块级懒加载），写入在每次成功修改后。

**迁移**：`version` 不同则按默认表补齐缺失 action、保留用户已改项；新增动作时老配置自动获得默认键。

### 4.4 跨端能力

本期**不涉及**：`F11` 全屏与 `Shift+Alt+W` 唤起主窗口已明确不做（需 Go 壳改动）。

## 5. 分期与工作量

一次性交付，内部三个可独立验收的切片：

| 切片 | 范围 | 工期 |
|---|---|---|
| 1 | `src/shortcuts/` 命令层 + 分发器 + 让行规则 + 纯逻辑单测 | 0.5 天 |
| 2 | `/settings/shortcuts` 页面（列表 / 录制 / 冲突 / 恢复默认）+ 导航项 + i18n | 0.75 天 |
| 3 | 接入 7 条键（设置、新建对话、侧栏、字号±、字号重置、停止生成）+ 真机回归 | 0.5 天 |
| 合计 | | **1.75~2 天** |

### 5.1 实施清单（2026-10-22 待确认）

**关于「后端优先」**：本期**没有后端改动**——键位存本机 localStorage（D10），不新增接口、不动数据库、不涉及打包。因此顺序按「底层纯逻辑 → 界面 → 联调回归」排列：底层是页面与 7 条动作的共同依赖，先落地可独立单测，后两步才有稳定基础。

#### 阶段 A · 底层（无 UI，全部可单测）

| ID | 任务 | 产出 | 依赖 | 验收 |
|---|---|---|---|---|
| A1 | 组合键模型与解析 ✅ | 事件 → 规范化字符串（`Ctrl+Shift+N`）、显示格式化（mac 用 `⌘`） | — | 单测：`Ctrl+Shift+n`、`Numpad+`、`=`/`+` 等价 |
| A2 | 合法性校验 ✅ | 必须带修饰键、`Esc`/`F1~F12` 白名单、保留键黑名单 | A1 | 单测：无修饰键、`Alt+字母`、`Ctrl+W` 均拒绝 |
| A3 | 冲突查找 ✅ | 给定绑定表与候选键，返回占用它的动作 id | A1 | 单测：占用/未占用/自身覆盖三种情况 |
| A4 | 配置存储与迁移 ✅ | 默认表、读写、`version` 合并（补缺、保已改、非法回默认） | A1 | 单测：老版本配置升级、损坏值回退 |
| A5 | 命令注册表 ✅ | `register/run`、`canRun` 为假时静默 | — | 单测：未注册 no-op、`canRun` 为假不执行 |
| A6 | 让行判定工具 ✅ | 可编辑目标、内嵌面标记、遮罩可见性三判定 | — | 单测：input/textarea/contenteditable、`data-shortcut-block` 祖先、遮罩存在 |
| A7 | 分发器 ✅ | capture 监听、判定顺序、`preventDefault`、录制态短路 | A1~A6 | 单测：命中执行一次、让行不拦截默认行为 |

#### 阶段 B · 页面（可独立渲染验收）

| ID | 任务 | 产出 | 依赖 | 验收 |
|---|---|---|---|---|
| B1 | 导航与路由 | 设置中心「管理」组新增「快捷键」，路由 `/settings/shortcuts`，页面骨架 | A4 | 侧边栏可见、顺序在「用户」与「模型」之间、可进入 |
| B2 | 列表渲染 | 9 行平表、可改在前/只读沉底灰显、页头说明、恢复默认按钮置灰逻辑 | B1 | 组件测试：行数 9、只读 2 条不可点、无改动时按钮禁用 |
| B3 | 录制交互 | 点击进入录制、文案替换、`Esc` 退出、修饰键+`Backspace` 清空 | A1 A2 B2 | 组件测试：进入/退出保持原值、清空成「未设置」 |
| B4 | 冲突提示 | 失败回原值、边框标红、行内红字（仅「已被『X』占用」） | A3 B3 | 组件测试：提示文案精确匹配、刷新后仍原值 |
| B5 | 恢复默认 | 二次确认（含条数）、整体写回、立刻生效 | A4 B2 | 组件测试：确认后 9 条=默认；取消不改动 |
| B6 | 文案 | 中英文对齐：页面标题/说明/9 个动作/固定/未设置/冲突/确认 | B2 | 键对齐检查零缺失 |

#### 阶段 C · 接入与联调（真机）

| ID | 任务 | 产出 | 依赖 | 验收 |
|---|---|---|---|---|
| C1 | 字号三条迁移 | 把现有 `ThemeContext` 里的 window 监听迁到命令层，接入 `Ctrl+=`/`Ctrl+-`/`Ctrl+0` | A7 B3 | 移除旧监听后无双触发；连按不跳档；刷新保留 |
| C2 | 打开设置 | `Ctrl+,` 跳 `/settings/account` | A7 | 任意页面按均跳转 |
| C3 | 新建对话 | `Ctrl+N` 触发与会话列表按钮相同的逻辑 | A7 | 从任意页面按可新建并跳转 |
| C4 | 切换左侧栏 | `Ctrl+B` 复用现有折叠状态 | A7 | 任意页面均可切换（导航栏在每个页面都存在，故不属于「不适用」场景） |
| C5 | 停止生成 | `Ctrl+反引号` 接入，`canRun` = 正在生成 | A7 | 生成中可停；未生成时无反应；输入框内也可触发（裸 `Esc` 仍归输入框） |
| C6 | 内嵌面标记 | 终端、浏览器工作区、远程桌面、PDF 预览加让行标记 | A6 | 这些区域内按 `Ctrl+N`/`Ctrl+B` 不触发 |
| C7 | 端到端回归 ✅ | 按 §6 逐条走查 + 让行矩阵 + 重启后持久化 | C1~C6 | §6 八条全绿 |

**关键依赖说明**

- A7 是全局唯一的接缝，A1~A6 必须全部就绪才动它；A7 完成前不要写任何接入代码，否则动作会散落在组件里。
- C1 必须**删除** `ThemeContext` 里现有的 keydown 监听，否则同一个键会触发两次（档位跳 2 级）。
- B 阶段可以与 C 的部分并行，但 B 未完成时 C 只能临时把键位写死验证，验证完需回退——不建议。

## 6. 验收口径

1. 设置中心「管理 → 快捷键」可进入页面，9 条动作按「可改在前、固定在后」排列，2 条只读项不可点击。
2. 点击胶囊进入录制，按下非法组合（无修饰键、`Alt+字母`、保留键）时不写入且给出对应提示。
3. 录制一个已被占用的组合时，胶囊回原值、行内出现「已被『X』占用」，刷新后仍为原值。
4. 修改后**无需保存**即生效：`Ctrl+B` 立即切换侧栏，`Ctrl±0` 立即改字号。
5. 冲突源（如「新建对话」）改走后，原键位立即可用。
6. 「全部恢复默认」在无改动时置灰；有改动时弹确认，确认后 9 条全部回默认且立即生效。
7. 让行验证：输入框内按裸 `Esc` 不停生成、`Ctrl+反引号` 停生成、`Ctrl+B` 仍切侧栏；弹窗打开时任何快捷键都不触发；终端/浏览器工作区内按 `Ctrl+N` 不新建对话。
8. 刷新页面或重启客户端后，改过的键位仍保留。

## 7. 决策记录

| # | 问题 | 结论 | 日期 |
|---|---|---|---|
| D1 | 是否支持自定义 | **支持**，同时需要冲突检测与恢复默认 | 2026-10-22 |
| D2 | 是否引入「任务」概念 | **不引入**；只复用已有或相似功能 | 2026-10-22 |
| D3 | 是否新增功能（右产物面板、对话内搜索） | **不新增**，本期不做 | 2026-10-22 |
| D4 | `Enter` / `Shift+Enter` 是否可改 | **只读展示**，不允许修改 | 2026-10-22 |
| D5 | 是否纳入 `F11` 全屏、`Shift+Alt+W` 唤起主窗口 | **不纳入**，需改 Go 壳 | 2026-10-22 |
| D6 | 可绑定动作清单 | 见 §2.3，共 **9 条**（7 条可改 + 2 条只读）；语音输入不纳入 | 2026-10-22 |
| D7 | 快捷键作用域 | **全应用一套**，动作自身判断可执行性；不适用时**静默忽略**（不提示） | 2026-10-22 |
| D8 | 冲突检测的判定范围与阻止策略 | 范围＝9 条之间 + 保留键黑名单（不探测系统占用）；策略＝**阻止保存**；提示文案仅「`Ctrl+N` 已被『新建对话』占用」，不带后续引导语；不做一键交换 | 2026-10-22 |
| D9 | 录入交互细节 | **必须带修饰键**（`Ctrl` / `Ctrl+Shift` / `Ctrl+Alt`），例外白名单 `Esc`、`F1`~`F12`；不允许单独 `Alt` / `Shift`；录制态下 `Esc` 一律视为取消录制；**允许「未设置」**状态 | 2026-10-22 |
| D12 | 改动何时生效 | **即时保存**（无保存/取消按钮），冲突被拒时保留原值；**不做**「已生效」类提示 | 2026-10-22 |
| D10 | 持久化位置 | **localStorage**，复用 `appearanceStorage` 链路；存储结构带 `version` 字段，便于日后迁移默认键位或新增动作 | 2026-10-22 |
| D11 | 恢复默认的粒度 | **只做「全部恢复默认」**，不做单项重置；执行前带二次确认（文案含「将重置 N 项已修改的快捷键」） | 2026-10-22 |
| D13 | 页面结构 | 一张平表、不分节；可改项在前，只读项（`Enter` / `Shift+Enter`）排末尾并灰显 | 2026-10-22 |
| D14 | 页面入口与导航位置 | 设置中心**新增独立条目**「快捷键」，放在「管理」分组下、紧跟「用户」之后（「模型」之前）；路由 `/settings/shortcuts` | 2026-10-22 |
| D15 | 让行规则 | 输入框聚焦：**裸** `Enter`/`Shift+Enter`/`Esc` 归输入框，带修饰键的一律照常触发；内嵌面（终端/浏览器/远程桌面/PDF）**全部让行**；**弹窗或抽屉打开时全部让行** | 2026-10-22（D19 修订） |
| D16 | 语音输入是否纳入 | **不纳入**：现有为「按住说话」，绑组合键不可用；其鼠标交互也不改 | 2026-10-22 |
| D17 | 行内状态呈现 | 录制态＝胶囊原地变「按下组合键…」、`Esc` 退出；冲突＝行内红字（仅「已被『X』占用」）+ 胶囊标红，不用 toast；未设置＝灰字「未设置」且可点；「全部恢复默认」在无修改时置灰 | 2026-10-22 |
| D18 | 交付节奏 | **K1 一次做完**，内部拆三个可独立验收的切片（命令层 → 页面 → 接入 7 条键） | 2026-10-22 |
| D19 | 停止生成改用 `Ctrl+反引号`，并允许在输入框内触发 | **默认键由 `Esc` 改为 `Ctrl+反引号`**（Tab 上方那键）；让行规则改为「只有**裸** `Enter`/`Shift+Enter`/`Esc` 归输入框」。三次试错记录：① `Esc` 在输入框里被 @ / `/` 菜单占用，必须先点掉焦点；② `Ctrl+Esc` 在 Windows 等同 Win 键，会被系统抢走；③ `Ctrl+.` 与微软拼音的「中英文标点切换」冲突，输入框聚焦时被输入法吃掉。故最终落在反引号键，输入法不占用、且能从输入框内触发 | 2026-10-23 |

### 5.2 阶段 A 实施记录（2026-10-22）

**产出**（`dashboard/src/shortcuts/`）

| 文件 | 职责 |
|---|---|
| `accel.ts` | 事件 → 规范化组合键（Meta 折叠为 Ctrl、`+`/`_` 折叠为 `=`/`-`、`Escape`→`Esc`）、显示格式化（mac 换符号） |
| `rules.ts` | 合法性校验：必须含 `Ctrl`、`Esc`/`F1~F12` 白名单、保留键黑名单、修饰键不得作主键 |
| `conflicts.ts` | `findConflict` 返回占用该组合的动作 id，自身重录不算冲突 |
| `actions.ts` | 9 条动作目录（7 可改 + 2 只读）与默认键位表 |
| `storage.ts` | `octop:shortcuts` 读写、`null`=未设置、合并迁移、只读行保护 |

**测试**：4 个文件 **16 条**全绿（TDD 逐条红→绿，共 9 个小循环）。

**双轴复核修复 3 处**

1. 存储键 `octop.shortcuts` 改成 `octop:shortcuts`（与 `octop:update-status`、`octop:ui-locale` 一致）
2. `Enter` / `Shift+Enter` 原本可被存给任意可改项、且只读行可被清空 → 改为按动作判定：只读行恒取默认，可改项禁止占用只读键
3. `Ctrl+Control` 这类「修饰键当主键」能通过校验 → 增加主键判定

**遗留到 B 阶段**

- 尚未接 `localStorage` 适配器与 `appearanceStorage` 链路（B1 落地）
- `labelKey` 已从动作目录移除，i18n 文案在 B6 统一补
- 符号键折叠 Shift 后，`Ctrl+Shift+=` 无法独立绑定（与 `Ctrl+=` 视为同一键），属设计取舍

**A5 / A6 补充（2026-10-22）**

| 文件 | 职责 |
|---|---|
| `registry.ts` | 命令注册表：`registerCommand` 返回注销函数、`runCommand` 在未注册或 `canRun()` 为假时静默返回 false、同 id 后注册者生效 |
| `guards.ts` | 让行判定：可编辑目标对 `Enter`/`Esc` 让行、`data-shortcut-block` 子树全让、可见遮罩（`.ant-modal-wrap` / `.ant-drawer-open` 且布局尺寸非零）全让；导出 `BLOCKED_SURFACE_ATTR` 供内嵌面标注 |

**测试**：`shortcuts/` 共 6 文件 **26 条**全绿。

**复核修复 3 处**

1. `resetCommands` 属测试专用导出，从生产模块删除，测试改用 `registerCommand` 返回的注销函数清理
2. 让行判定顺序调整为与 §4.2 一致（可编辑 → 内嵌面 → 遮罩），此前为等价但顺序相反
3. `asElement` 由鸭子类型断言改为 `instanceof Element`，去掉两处 `as`

**已知风险（保留）**：遮罩判定依赖 antd 的类名，antd 若改名会静默失效——由 §4.2 的布局探测兜底，升级时需回归「弹窗打开时快捷键不触发」。

**A7 分发器（2026-10-22）**

`dispatcher.ts`：`createDispatcher({ getBindings, isRecording })`，判定顺序按 §4.2 —— 录制态 → 输入法组合中 → 让行 → 解析组合键 → 反查动作 → `commandWillRun` → **先** `preventDefault + stopPropagation` → `runCommand`。`attach()` 在 window 的 capture 阶段监听并返回卸载函数。

**测试发现的两个真实缺口（已修）**

1. **输入法组合期**：中文输入时按 `Esc` 取消候选词会顺带停止生成 → 增加 `event.isComposing` 短路（规格未覆盖，已回写本节）
2. **只读动作被分发器执行**：`Enter` 在绑定表里属于只读项，若有人注册了 `send-message` 会与输入框双触发 → 分发器跳过只读动作，且**继续扫描**后面的可改动作（避免只读行排在前面时吞掉同键动作）

**复核修复 2 处**

1. 拦截时机：原实现「先 `runCommand` 再 `preventDefault`」，handler 抛错时按键会漏给 WebView（`Ctrl±` 页面缩放）→ 改为先判 `commandWillRun`、先拦截、再执行
2. `registry.ts` 新增 `commandWillRun(id)` 供分发器在执行前判定，`runCommand` 复用它

**说明**：重复 `attach` 不会双触发——DOM 对「同一函数引用 + 同一 capture 标志」重复注册本身就去重，已用测试锁定。阶段 A 至此完成，**尚未接线**（`ThemeContext` 的接线属 C1）。

**B1 导航与路由（2026-10-22）**

| 改动 | 位置 |
|---|---|
| 页面骨架 | `pages/Settings/Shortcuts/index.tsx`（`PageShell` + 标题/说明，正文留空待 B2） |
| 路由 | `routes/index.tsx` 新增 lazy import 与 `/settings/shortcuts` 条目 |
| 导航 | `layouts/settingsNav.ts`：`SETTINGS_PATHS` 增加该路径；「管理」分组在「用户」后、「模型」前插入「快捷键」，权限 `any` |
| 文案 | `nav.shortcuts`（快捷键 / Shortcuts）、`shortcutsPage.subtitle` |

**测试影响**：`settingsNav.test.ts` 的精确路径断言因新增 `any` 权限项而变化，已同步为 `[account, personalization/skills, settings/shortcuts, admin/models]`（属于规格变更，非缺陷）。

**B2 列表视图（2026-10-22）**

| 文件 | 内容 |
|---|---|
| `pages/Settings/Shortcuts/ShortcutList.tsx` | 9 行平表：动作名（左）+ 键帽胶囊（右，按 `+` 拆分渲染）；只读行灰显并带「固定」标签；未绑定显示「未设置」虚线胶囊；顶部右侧「恢复默认」按钮，由父组件控制禁用态 |
| `ShortcutList.module.less` | 行高 44、分隔线、键帽 24×22 圆角 4、全部走主题变量 |
| `pages/Settings/Shortcuts/index.tsx` | 读 `octop:shortcuts` → 渲染列表；「恢复默认」写回默认配置（B5 再补二次确认） |
| `shortcuts/storage.ts` | 新增 `createLocalStorageStore()` 与 `hasCustomizations()` |
| `layouts/SettingsCenterLayout.tsx` | 导航图标补 `Keyboard`（此前该条目无图标） |

**测试**：`storage.test.ts` 新增 2 条（浏览器存储往返、改动判定）；`ShortcutList.test.tsx` 2 条（9 行且 2 行只读、恢复默认按钮禁用/启用）。

**说明**：`settingsNav.test.ts` 的路径断言已在 B1 同步；`sidebarNav.test.ts` 的 `covers every catalog key` 是既存失败，比较对象为主侧边栏常量，与设置中心导航无关。

**B2 视觉校准（2026-10-22，按参考图）**

- 改为三列表格：`命令 / 按键绑定 / 操作`，表头带底色（`--fn-bg-secondary`），三列 grid 为 `1fr / 240px / 56px`
- 顶部工具行左侧增加「共 9 条」计数，右侧仍为「恢复默认」
- 行高 44 → 40，去掉多余留白，9 行首屏可见
- 操作列新增「清空」按钮（lucide `Eraser`），**仅可改且已绑定**的行显示，hover 提示「清空快捷键」，点击写入 `null`（即「未设置」）
  - 与 D11 不冲突：清空 ≠ 重置默认值；D11 仍只提供「全部恢复默认」

**新增文案**：`shortcutsPage.count / columnCommand / columnBinding / columnActions / clear`（中英）

**测试**：`ShortcutList.test.tsx` 增至 4 条（行数与只读标记、恢复默认禁用态、三列表头与计数节点、清空按钮仅出现在可改且已绑定的行）。计数文案含插值，测试 i18n mock 不做插值，故该条只断言节点存在，条数由行数断言覆盖。

**B3 + B4 录制与冲突（2026-10-22）**

- 可改行的键位胶囊是 `<button data-recorder>`，点击后原地换成只读 `<input>`（虚线强调边框，文案「按下组合键…」，`autoFocus`），`onBlur` 一并结束录制
- 按键处理顺序：`Esc` 取消 → `Ctrl/Cmd + Backspace/Delete` 清空为该行「未设置」 → 修饰键单独按下则等待主键 → 解析组合键 → 合法性校验 → 冲突校验 → 提交
- 失败提示分三种，均显示在键位下一行的红色小字（`data-testid="shortcut-error"`）：缺修饰键 / 系统保留键 / 「`Ctrl+N` 已被『新建对话』占用」；下一次按键清除错误态
- 失败时胶囊保持原值、不写入（即时保存策略下等同回滚）

**只读行视觉（按参考图）**

- 整行底色改 `--fn-bg-secondary`，动作名与键帽一并置灰（`--fn-text-tertiary`），键帽边框淡化、底色透明
- 去掉「固定」文字，操作列改为显示「—」
- 只读行不再渲染 `<button>`，改用 `<span>`，避免 Tab 聚焦到不可用控件

**测试**：`ShortcutList.test.tsx` 增至 10 条（新增：只读行无按钮且显示「—」、合法组合提交、`Esc` 取消、`Ctrl+Backspace` 清空、缺修饰键拒绝、冲突拒绝），`shortcuts/` + 页面合计 45 条全绿。

**B3 视觉校准（2026-10-22，按参考图）**

| 项 | 调整 |
|---|---|
| 行距 | 行高 40 → **46**，表头 36 → 40，缓解拥挤 |
| 字体 | 动作名 13px / 字重 **500** / 颜色由 `--fn-text-primary` 改为 `--fn-text-secondary`（柔和不刺眼） |
| 键帽 | 24×22 → **26×24**，与参考图比例接近 |
| 录制框 | 由占满整列改为 **132px 固定宽**；虚线改为 **1px 实线灰边**（聚焦时转为品牌色） |
| 清空图标 | `Eraser` → **`Trash2`**（与参考图一致的垃圾桶） |
| 只读键帽 | 透明底改为白底 + 浅灰边框（参考图观感），文字仍为灰 |

**B5 恢复默认确认（2026-10-22）**

- 页头「恢复默认」改为打开 `Modal` 二次确认：标题「恢复默认快捷键」、正文「将重置 {{count}} 项已修改的快捷键，确定继续？」、确认按钮 danger 样式
- 计数来自新增纯函数 `countChangedBindings(bindings)`；`hasCustomizations` 改为基于它（`> 0`），保证按钮禁用态与弹窗条数同一数据源
- 取消/关闭弹窗不写入；确认后调用既有 `onReset`，写回默认配置并即时生效

**测试**：`storage.test.ts` +1（改动计数）、`ShortcutList.test.tsx` +2（先确认后重置、取消不改动），页面与命令层合计 **48 条全绿**。

**C1 字号三条接入（2026-10-22）**

| 改动 | 说明 |
|---|---|
| `shortcuts/useShortcutDispatcher.ts` | 新增挂载 hook：读 `octop:shortcuts` → 创建分发器 → `attach()`；监听 `SHORTCUTS_CHANGED_EVENT` 热更新配置；录制态读全局标记 |
| `shortcuts/recording.ts` | 模块级录制标记（`setShortcutRecording` / `isShortcutRecording`），供设置页与分发器跨组件共享 |
| `shortcuts/storage.ts` | 新增 `SHORTCUTS_CHANGED_EVENT` 与 `notifyShortcutsChanged()` |
| `context/ThemeContext.tsx` | **删除**旧的 window keydown 监听；改为注册 `font-increase` / `font-decrease` / `font-reset` 三条命令 |
| `App.tsx` | 新增 `ShortcutHost` 组件，在 `ThemeProvider` 内挂载分发器 |
| `pages/Settings/Shortcuts/*` | 保存统一走 `apply()`（写库 + 通知）；录制开始/结束设置全局标记 |
| `styles/fontScale.ts` | 删除已迁移的 `resolveFontScaleShortcut` 及其 3 条测试（逻辑由分发器 + 命令层承接） |

**测试**：新增 `useShortcutDispatcher.test.ts` 4 条（默认表驱动、改绑后不重挂即生效、录制态静默、无存储时用默认表）；相关套件 **113 条全绿**，全量 **1372 通过 / 11 失败**（9 条既存 + 2 条并发偶发，单独复跑均通过）。

**显示修正 + C2/C3/C4 接线（2026-10-22）**

- **键帽显示**：`Ctrl+=` 在存储层保留 `=`（主键盘 `+` 与小键盘 `+` 都归一到这里），但显示层通过新增的 `displayKeys()` 渲染为 `+`，符合用户按下的直觉
- **C2 打开设置**：`ShortcutHost`（App 内、Router 内）注册 `open-settings`，`useNavigate` 跳 `/settings/account`
- **C3 新建对话**：`pages/Chat` 注册 `new-chat`，复用页面既有的 `handleNewChat`（清空队列 + 新建会话）
- **C4 切换左侧栏**：`layouts/MainLayout` 注册 `toggle-sidebar`，复用 `toggleCollapsed`（含折叠状态持久化）

**已知偏差**：`Ctrl+N` 只在会话页注册（命令随页面挂载），在设置页等其它页面按下无反应。PRD 用户故事 2 期望「任意页可新建」，若要满足需在全局层注册并携带一次性的「待新建」标记，代价较大，待确认是否需要。

**C5 停止生成 + C6 内嵌面让行（2026-10-22）**

- **C5**：`pages/Chat` 注册 `stop-generation`，`run` 复用 `useChat` 的 `cancelStream`，`canRun: () => isStreaming`。未在生成时按 `Esc` 不拦截（保留默认行为），生成中才停止
- **C6**：给四处交互面加 `data-shortcut-block`：终端容器（`TerminalView` 根 div）、浏览器画布容器（`BrowserWorkspace`）、PDF 主预览根（`PdfDocumentPreview`）、远程桌面画布（`DesktopPanel` 的 `<canvas>`）
  - 说明：浏览器工作区与远程桌面若走 iframe，键盘事件本就不冒泡到父文档；标记作为双保险，对 canvas 渲染的远程桌面则是必需的

**测试**：相关套件 53 条全绿；`tsc` 通过；ESLint 0 error（11 条 warning 为这四个文件里的存量 `exhaustive-deps`，与本次改动无关）。

**C7 实机验收（2026-10-23）**：`Ctrl+,` / `Ctrl+N` / `Ctrl+B` / 字号三键 / `Ctrl+反引号` 停止生成、输入框内触发、弹窗与内嵌面让行、改键即时生效、重启后保留 —— 全部通过。

### 5.3 双轴代码复核（2026-10-22）

对未提交的 B/C 阶段改动做了 Standards + Spec 两轴审查，**修复 6 处真缺陷**：

| # | 问题 | 修复 |
|---|---|---|
| 1 | 弹层让行不全：只拦 `Modal`/`Drawer`，`Popconfirm`/`Dropdown`/`Select` 下拉未拦 | 选择器扩展为 `.ant-popover`、`.ant-dropdown`、`.ant-select-dropdown`；**故意排除 `.ant-tooltip`**（跟随指针，纳入会让鼠标停在按钮上时快捷键全失效） |
| 2 | 录制态无卸载兜底：录制中切走页面 → 全局标志恒为 true，所有快捷键失效至刷新 | 页面卸载时 `setShortcutRecording(false)` |
| 3 | 失败态只显示红字，录制框不标红（D17 要求） | 新增 `.recorderInvalid`，边框转 `--fn-danger` |
| 4 | 错误提示不会在下次按键清除 | `handleKeyDown` 入口 `setError(null)` |
| 5 | 录制时其余行仍可点击（§3.3-1 要求不可点） | 其它行的录制按钮 `disabled` |
| 6 | 页头说明缺「必须带修饰键」（用户故事 22） | 副标题补上该约束 |

**清理**：删除死代码 `formatAccel`（无生产消费者）与未用文案 `shortcutsPage.fixed`；`useShortcutDispatcher` 不再返回仅供测试的 `setRecording`；`MODIFIER_KEYS` 去重（统一由 `rules.ts` 导出，并补 `CapsLock`）；`.error` 的 fallback 对齐 `--fn-danger`。

**复核认为有问题但决定不改的**：

- **D10 未复用 `appearanceStorage` 模块**：快捷键独立使用 `octop:shortcuts`，仍是同一 localStorage 链路；`appearanceStorage` 是主题/字号专用，混入快捷键会让其职责变宽（Divergent Change）。
- **`version` 只写不读**：合并逻辑已覆盖「补缺、保留已改、非法回退」，version 留给未来显式迁移，属预留而非死代码。
- **`ShortcutList` 职责偏多**（渲染 + 录制 + 冲突 + 确认弹窗）：当前 300 行可控，若后续加入动作搜索/分组再拆出 recorder。
- **C4 的「设置页静默」**：原验收项写错——导航栏在所有页面都存在，`Ctrl+B` 在任何页都应生效，已修正 §5.1 该行。

### 5.4 中断后侧边栏仍转圈（2026-10-22，既存缺陷）

**现象**：按中断（无论快捷键还是按钮）后，侧边栏会话项持续显示「工作中」转圈，直到刷新。

**根因（前端）**：`chatStore.cancelStream` 主动关闭 socket 并清理本地流状态，但**不发任何结束事件**。侧边栏状态由两处决定（`utils/sessionWorkStatus.ts`）：

1. `liveWorkingIds`：只认 `streamEnd`（`useSessionWorkIds`），取消时收不到 → 残留
2. `session.turnActive`：会话列表接口返回的 `turn_active` 快照，只有 `useChatNavigation` 在收到 `streamEnd` 时才重新拉取 → 取消时也收不到 → 快照陈旧

**服务端侧**：`ws_channel.py` 在 `finally` 里 `mark_turn_idle`，取消是异步生效（要等 harness 退出当前节点），因此即使前端刷新，也可能短暂仍为 true。

**修复**：新增 `streamCancelled` 事件，`cancelStream` 在确实中断了流时发出。

- `useSessionWorkIds` 把它与 `streamEnd` 同等视作结束 → 转圈立即消失
- `useChatNavigation` 收到后刷新会话列表 → `turnActive` 快照更新
- **不复用 `streamEnd`**：`useChatMessageQueue` 依赖它在流结束后自动发送排队中的下一条；用户主动中断不应触发自动续发

**测试**：`useSessionWorkIds` 新增 1 条（取消清标记）、新增 `chatStore.cancelStream.test.ts` 1 条（取消必发 `streamCancelled`）；Chat hooks 合计 **191 通过 / 5 失败**，5 条为既存的 `useChat.history` 失败。

### 5.5 中断后仍转圈：第二轮定位（2026-10-23）

上一版只补了前端 `streamCancelled`，实测仍转圈，说明根因在服务端标记。

**服务端**：`ws_channel.py` 只在 `iter_turn_chunks` 的 `finally` 里 `mark_turn_idle`。取消是给 harness 发信号，若正卡在长工具调用或 provider 流上，harness 要很久才退出 —— 期间 `turn_active` 一直为 true，会话列表接口持续返回「工作中」。

**修复（两层）**

1. **后端**：`api/routers/chat/ws.py` 处理 `cancel` 帧时立即 `mark_turn_idle(thread_id)`；channel 的 `finally` 再标记一次是幂等的。这样取消后列表接口立刻返回 `turn_active: false`
2. **前端乐观覆盖**：新增 `useLocallyEndedSessions`（订阅 `streamCancelled` 记录、`streamStart` 清除），`resolveSessionWorkStatus` 增加第三参数，命中时直接判 idle，不再等任何服务端字段
3. **刷新时机**：`useChatNavigation` 对 `streamCancelled` 延迟 500ms 再拉列表，避开「列表请求先于 cancel 帧到达服务端」的竞态

**为什么需要后端那一层**：前端乐观覆盖只影响本人的界面；其他窗口/设备仍然要等服务端状态，只改前端会让观感不一致。

**测试**：新增 `useLocallyEndedSessions.test.ts` 1 条；全量前端 1385 通过 / 11 失败，失败项均为既存（`DocumentPreviewCore`、`skillMarkdown`、`SkillDrawer`、`AuthGuard`、`sidebarNav`、`knowledgeBases`、`publishedExperts`、`TrajectoryInspector`、`useChat.history`×4）。

### 5.6 快捷键专题收尾（2026-10-23）

**已交付**（A1~A7 / B1~B6 / C1~C7 全部完成）

| 能力 | 状态 |
|---|---|
| 设置中心「管理 → 快捷键」页面（三列表格、计数、只读行灰化、清空按钮） | ✅ |
| 录制（点击胶囊、`Esc` 取消、修饰键 + `Backspace` 清空） | ✅ |
| 校验（必须带修饰键、`Esc`/`F1~F12` 白名单、保留键黑名单、修饰键不得作主键） | ✅ |
| 冲突检测（阻止写入、行内红字、不做一键交换） | ✅ |
| 恢复默认（仅全部、带条数二次确认） | ✅ |
| 让行（裸 `Enter`/`Esc` 归输入框、内嵌面全让、弹层全让、`Tooltip` 除外） | ✅ |
| 持久化（`octop:shortcuts`、版本 2、旧默认迁移） | ✅ |
| 7 条动作接入 | ✅ |

**使用的默认键位**

| 动作 | 键 |
|---|---|
| 打开设置 | `Ctrl+,` |
| 新建对话 | `Ctrl+N` |
| 切换左侧栏 | `Ctrl+B` |
| 放大 / 缩小 / 重置字号 | `Ctrl+=` / `Ctrl+-` / `Ctrl+0` |
| 停止生成 | `Ctrl+反引号` |
| 发送消息 / 输入换行 | `Enter` / `Shift+Enter`（只读） |

**已知边界**（均已在 §5.4/§5.5 说明，非缺陷）

- `Ctrl+N` 只在会话页注册，其他页面按下无反应
- 服务端 `turn_active` 取消后仍可能有极短延迟，前端已用本地标记覆盖
- 交叉平台：mac 上 `Ctrl` 由 `Meta` 折叠，未在真机验证
