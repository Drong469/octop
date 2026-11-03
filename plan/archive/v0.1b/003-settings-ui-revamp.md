# 003 · 设置中心整体改版（UI 大改）

> 状态：方案已成型，待评审通过后进入实施（2026-10-21；Q1~Q11 已结）
> 定位：把设置中心的「账号」与「应用设置」合并为一个「应用设置」分类，页面结构对齐 WorkBuddy（分区卡片），并补字体大小 / 网络代理 / 存储三项能力；本文档沉淀需求、决策与技术方案。
> 关联：`plan/archive/v0.1b/001-ui-changes.md`（UI 总台账，本文件已在其 §0 索引登记）、`plan/archive/v0.1a/008-sidebar-slim.md`（设置中心外壳初版，本文件在其之上重构）

## 1. 需求原文

| 提出方 | 表述 | 涉及 |
|---|---|---|
| 业务方 | 红框内的 5 个 tab（环境变量 / 可观测 / 备份与恢复 / HTTPS / 登录验证码）普通非技术用户用不上也不会用，**全部删除** | `/admin/advanced` 整页 |
| 技术方 | 不真删：**入口隐藏、逻辑与后端全保留**，将来要用不必重复造轮子 | 同上；遵循注释保留、可逆原则 |
| 业务方 | 目标态参考 WorkBuddy 的设置中心（左侧分类 + 右侧内容面板） | 整个设置域 |

## 2. 现状事实（代码实证）

| 项 | 事实 |
|---|---|
| 应用设置页 | `dashboard/src/pages/Settings/AdvancedSettings/index.tsx:25-104`，单文件内联 5 个 tab（`TABS` 常量 + `renderTab()` switch），URL 参数 `?tab=` |
| 路由 | `routes/index.tsx:239` `/admin/advanced`；旧路径 `/advanced-settings`、`/environments`、`/updates` 重定向过来（L273-281） |
| 入口 | 主侧边栏该项已于 008 S3 注释隐藏（`sidebarNav.tsx:308-319`，key `admin-advanced` 保留在 `SIDEBAR_NAV_KEYS`）；设置中心导航「系统」组里仍有一项（`settingsNav.ts:162-169`），且 `/admin/advanced` **在** `SETTINGS_PATHS` 内（`settingsNav.ts:51`），即点进去会留在设置中心外壳中 |
| 5 个 tab 的后端 | env：`GET/PUT/DELETE /api/envs`；observability：`/api/admin/observability/langfuse`（仅 Langfuse 配置，无日志/指标查询）；backup：`/api/admin/backup/*`（含自动备份 `auto_enabled/schedule/retention_count`）；tls：`/api/admin/tls/status|preflight|issue`（Let's Encrypt 签发，无自有证书上传）；captcha：`GET/PUT /api/settings/captcha`（选验证码提供商 + key，非开关） |
| 设置外壳 | `layouts/SettingsCenterLayout.tsx` 只提供左侧 rail（`variant: rail\|bar`），**不含内容容器/tab 契约**；内容页各自建 `PageShell.Tabbed` + 自己的 TabBar |
| 现有设置域页面 | 账号 `/settings/account`；个性化 `/personalization/*`（技能/工具/插件/子智能体/MBTI/记忆/渠道 7 tab）；连接器 `/connectors`；技能包 `/skill-packages`；知识库 `/knowledge-bases`；ACP `/acp`；用户 `/admin/users`；模型 `/admin/models`；存储 `/admin/backend`；插件 `/admin/plugins`；安全中心 `/admin/security`（6 tab）；应用设置 `/admin/advanced` |
| 现状缺失 | 无「外观」独立页（主题在头像菜单内联 `AvatarDropdown.tsx:109-113`，存 `appearanceStorage`）；无「关于」页（更新 tab 已注释隐藏）；`pages/Settings/Language/index.tsx` 存在但无人引用（语言走 `components/LanguageSwitcher.tsx`） |
| i18n | 单命名空间 `translation`，`locales/zh.json` / `en.json` 两个大文件；设置相关顶层 key：`settingsCenter`、`nav`、`advancedSettings`、`pageShell`、`backup`、`observability`、`tls` |

## 3. 目标态（WorkBuddy 参考）

左侧分类（截图可见，未截全，待补）：

1. 系统设置
2. 账号管理
3. 外观
4. 智能体设置
5. 个性化
6. 记忆
7. 模型
8. 助理设置
9. 数据管理
10. 快捷键
11. 安全中心
12. 关于我们

「系统设置」面板可见条目：显示语言、字体大小（滑块 小/默认/大）、技能自动更新、套件自动更新、非高风险技能自动安装、锁屏远程、开机自启、网络代理（代理模式：直连/…）。

> 注意：其中「技能自动更新 / 套件自动更新 / 锁屏远程 / 开机自启 / 网络代理 / 字体大小」在本仓库**均无实现**（grep 0 命中），属新增功能而非重排。

## 4. 实施范围（红框圈定）

> 原则：**不整套照抄 WorkBuddy**，只实现业务方圈定的几项；其余条目本期不做、也不放空占位。

| 功能 | 参考位置 | Octop 现状 | 改动层次 | 本期 |
|---|---|---|---|---|
| 显示语言 | 系统设置 | **已有**：账号页内语言切换（`LanguageSwitcher`） | 纯前端，沿用 | ✅ |
| 字体大小 | 系统设置 | 无 | 纯前端：根节点 `zoom` 5 档，并入 `theme` 键 | ✅ |
| 网络代理 | 系统设置 | 无 | 后端：DB `settings` KV + 启动/保存时注入 env；Go 壳零改动（目录对话框的壳改动另见 §8.5） | ✅ |
| 存储 | 第二张图「存储」 | 部分：工作空间路径已有（`infra/agents/workspace/dir.py`）；目录占用统计无 | 后端聚合接口（异步 + 缓存）+ 前端 | ✅ |

本期**不做**：技能自动更新、套件自动更新、非高风险技能自动安装、锁屏远程、开机自启、体验优化计划、通知、快捷键、关于我们。

## 5. 议题与结论

| # | 问题 | 建议 | 结论 |
|---|---|---|---|
| Q1 | 本期边界：纯信息架构重排，还是同时新增功能？ | 先纯重排，功能按红框子集补 | 2026-10-21：A + 红框功能子集（见 §4） |
| Q2 | 「账号设置 + 应用设置合二为一」的口径 | 合并成左侧一个分类，并置于第一位 | 2026-10-21：A（只合并这两个分类）+ 第一位 |
| Q3 | 左侧导航其余条目/分类/顺序是否照 WorkBuddy 重排？ | 不动 | 2026-10-21：侧边栏功能与分类暂不动，本期只动「应用设置」与「账号」 |
| Q4 | 合并后的导航位置与命名 | 分组标题改「系统」、条目名「应用设置」、仍第一、路由沿用 | 2026-10-21：采用 A |
| Q5 | 页面分区与顺序、配色是否留在本页 | 账号信息 → 界面偏好 → 网络 → 存储；配色留本页 | 2026-10-21：按此排序；去掉「显示名称」（另作安排）；配色留本页 |
| Q6 | 字体大小的实现口径（范围 / 档位 / 存储） | 根节点 zoom + 5 档滑块 + 并入 `theme` 键 | 2026-10-21：A（根节点 zoom，先看效果，不理想再换）；样式见下 |
| Q7 | 网络代理口径 | 三档（直连/跟随系统/手动）、仅 http(s)、DB settings KV、保存即写 env、直连需清空、跟随系统读注册表、旁路不修 | 2026-10-21：按该设计执行（见 §7.1） |
| Q8 | 存储卡片展示什么、路径能否改 | 只统计 `OCTOP_HOME`；三段条（应用占用 / 磁盘其他 / 可用）；路径可改（仅新建生效） | 2026-10-21：只统计应用目录、不列外部根；路径可改（见 §7.2） |
| Q9 | 视觉对齐到什么程度 | 结构复刻、视觉用现有 token | 2026-10-21：结构复刻 + 现有 token；不要标题上方的说明行 |
| Q10 | 「打开文件夹」是否要做 | 后端调起资源管理器，仅桌面模式显示 | 2026-10-21：做（后端实现，壳零改动） |
| Q11 | 选目录用系统对话框还是手输 | 手输 + 校验（壳零改动） | 2026-10-21：手输体验不达标已排除，采用 B（改壳接系统目录对话框）；浏览器环境回落手输 |

字体大小样式标准：

```
小 ——●—— 默认 ———— ———— 大        （共 5 个刻度，当前值停在第 2 个）
```

即：不是分段控件，而是 **5 档滑块**，档位间距均匀；`默认` = 第 2 档（偏低端），右端为最大。zoom 档位拟取 `0.90 / 1.00 / 1.10 / 1.20 / 1.30`，其中 1.30 需实机验证是否触发横向滚动，不理想则压到 1.25 或 1.20。

## 6. 决策记录

| # | 决策点 | 结论 | 日期 |
|---|---|---|---|
| D1 | 5 个 tab（环境变量 / 可观测 / 备份与恢复 / HTTPS / 登录验证码） | **入口隐藏、页面与后端逻辑全保留**（可逆，将来复用）；不做真实删除 | 2026-10-21 |
| D2 | 本期范围 | 纯重排 + 红框 4 项功能（显示语言 / 字体大小 / 网络代理 / 存储），其余 WorkBuddy 功能不做 | 2026-10-21 |
| D3 | 账号页与应用设置页合并 | 合并为一个分类「应用设置」，左侧第一位；内容 = 头像 / 显示语言 / 配色 / 字体大小 / 网络代理 / 存储（**不含显示名称**，见 Q5） | 2026-10-21 |
| D4 | 实现节奏 | **UI 先行，后端逻辑后接**；页面数据出口唯一为 `api/modules/appSettings.ts`（UI 不直接 fetch）；接口未就绪时显示加载/空态，不做假数据；`fontScale` 属纯前端，直接走 `appearanceStorage` | 2026-10-21 |
| D5 | 改动边界 | 左侧导航其余分类/条目/顺序**零改动**；本期只动「账号」与「应用设置」两处。原 §7 的 11 项重排提案作废 | 2026-10-21 |
| D6 | 合并后的导航位置 | 删除「系统 → 应用设置」项（注释保留，`/admin/advanced` 仍可 URL 直达）；「账号」分组标题改名「系统」，其下条目改名「应用设置」，仍在第一位；路由沿用 `/settings/account`（不动 `SETTINGS_PATHS` / 权限映射 / `SIDEBAR_NAV_KEYS`） | 2026-10-21 |
| D7 | 网络代理实现 | 见 §7.1：三档、仅 http(s)、KV 存储、保存即写 env、直连清空、跟随系统读注册表、旁路不修；**不引入独立权限码**（系统单账号，登录态即最高权限） | 2026-10-21 |
| D8 | 存储卡片 | 只统计 `~/.octop`；`shutil.disk_usage` 算磁盘已用/可用；三段条；默认工作空间路径**可改**（仅新建智能体生效，老智能体 config_json 已有旧路径不受影响） | 2026-10-21 |
| D9（修订 2026-10-21） | 视觉口径 | **原「卡片流」作废**：账号部分必须保持 008 的原样式（身份块 + 分节标题 + 分隔线，`AvatarDropdown.module.less`），新功能以**追加分节**的方式加在下方，不重排、不改字号层级；沿用现有主题 token | 2026-10-21 |
| D10 | 打开文件夹 | 后端调起资源管理器（仅桌面单用户模式显示），Go 壳零改动 | 2026-10-21 |
| D11 | 目录选择 | **B 方案**：改 Go 壳接 Wails 系统目录对话框，经现有事件桥回传路径；浏览器环境回落手输；先做 spike 验证 | 2026-10-21 |

### 6.1 S0 验证记录：Wails 目录对话框（2026-10-21）

**问题**：无边框主窗口、页面来自 http origin（生产 dashboard）、经 `_wails.invoke` 事件桥往返，能否弹出系统目录对话框并回传所选路径，取消时回传空串？

**答案：可行**，但有三个必须遵守的前提（原型 `desktop/src/prototype_pickdir` 实测，验完已删除）：

| 项 | 实测结论 |
|---|---|
| 桥接是否可用 | **可用，但窗口必须先有 assets 源**。窗口创建时若 `URL` 直接指向 http origin，`_wails` 永远不出现（v1 原型即此情形）；复刻生产顺序（`URL:"/"` + `Assets` handler，再 `win.SetURL(http)`）后桥接正常 |
| 注入时机 | 导航完成后约 **400ms** 才注入。页面 load 瞬间 `_wails` 为 `undefined`，前端必须轮询/延迟，不能假设立刻可用 |
| 取消语义 | `PromptForSingleSelection()` 返回 **`error: cancelled by user`**，不是 `("", nil)`。实现时必须把 error 映射为取消，再回传空串 |
| 成功回传 | `ExecJS("window.__PICK_RESULT(%q,%q)", token, path)` 正常执行，路径为 Windows 绝对路径（实测 `E:\DEMO`），反斜杠转义正确 |
| 事件接收 | 页面 → Go 只能走 `appendWailsEventListener` 的反射注入（`desktop/src/openurl.go:69` 已有同类实现），`app.Event.On` 收不到远程页面的 `wails:event:emit` |
| 窗口行为 | 无边框窗口下对话框正常弹出并获得焦点，未见弹在窗口背后的情况 |

**对 §8.5 的修订**：回传通道定为 `win.ExecJS` 调用页面预先注册的回调（`window.__octopPickDir(token, path)`），不使用 Go→JS 事件；前端在桥接就绪前禁用「更改」按钮。

## 7. 目标页结构

合并后的「应用设置」= 现账号页（头像 / 语言 / 配色）**+** 字体大小 **+** 网络代理 **+** 存储，单列卡片流。**不含「显示名称」**（Q5：另有安排）。

> 事实修正：账号页 `pages/Settings/Account/index.tsx` 已经有「语言（中文 / English）」和「配色」，所以「显示语言」不是新增功能，只是沿用。

| # | 分区标题 | 条目 | 数据来源 | 改动 |
|---|---|---|---|---|
| 1 | 账号（原样式不动） | 身份块、头像、语言、配色、登录方式 | 008 原实现 | 沿用 |
| 2 | 字体大小（追加分节） | 5 档滑块：小 / 默认 / … / 大 | 新增：`fontScale` + `theme` 键（**缩放方案待重定**，见 §11） | 新增 |
| 4 | 网络 | 网络代理（模式 + 地址） | 新增：DB `settings` KV + 启动注入 env（Q7） | 新增 |
| 5 | 存储 | 占用空间（`~/.octop` + 三段条 + 占磁盘比）、默认工作空间存储路径（可改，仅新建生效）、打开文件夹 | 新增：后端聚合 + 磁盘信息 | 新增 |

> Q9 视觉口径：**不做卡片上方的说明行**；结构照 WorkBuddy，颜色/圆角/边框全部走现有主题 token。

### 7.1 网络代理研究结论（2026-10-21）

**WorkBuddy / CodeBuddy 的做法**（官方文档 + Electron 机制）：

- UI 三档：`直连（不使用代理）` / `跟随系统` / `手动配置`（手动时填 `http://host:port`，示例 `http://proxy.corp.com:8080`）。
- 腾讯云文档《网络代理配置》说明：CodeBuddy IDE 在头像 → 系统设置里选择「使用系统网络代理」或「手动配置代理」，手动时填写代理地址；VS Code / JetBrains 插件同义。
- 底层是 Electron `session.setProxy()` 的三种语义：`direct` / `system` / `fixed_servers(proxyRules)`，运行时调用、对新建连接立即生效——这就是「修改后立即生效，无需重启」的来源。
- CLI 侧另有 `HTTP_PROXY / HTTPS_PROXY / NO_PROXY` 环境变量（官方 env 文档），说明**子进程仍靠环境变量**，运行时切换靠重新注入 env。

**对 Octop 的映射**：Octop 的界面与后端同源于 Python 进程，等价于「子进程」那一侧；因此只能用「写入 `os.environ` + 新请求生效」的方式实现，Electron 那套 `setProxy` 不适用（Wails/WebView2 无同等 API）。

**代价与诚实边界**：

| 项 | 事实 |
|---|---|
| 立即生效 | 写 `os.environ` 只对**新建** client 生效，因此保存后还需两件事才能真正切换：①清 LangChain 默认 httpx client 的进程级 `lru_cache`（`langchain_openai.chat_models._client_utils._cached_sync/async_httpx_client`、`langchain_anthropic._client_utils._get_default_*`）；②调 `on_provider_changed()` 重建 harness 共享模型工厂与智能体。实测三步往返（手动→直连→手动）均在同一进程内立即生效 |
| 跟随系统 | Windows 上 httpx **不读**系统代理（只读 env）；urllib 会读注册表。要真「跟随系统」需在启动时用 `winreg` 读 `Internet Settings` 并注入 env |
| SOCKS | urllib 链路（技能市场 / 检查更新 / Codex OAuth）不支持 `socks5://`；选 SOCKS 会得到「部分链路不通」 |
| 旁路 | `connectors/probe.py:47`、`connectors/qcc.py:88` 显式 `trust_env=False`；`utils/ssrf_guard.py:219` 显式 `transport=` → 这三条不吃 env 代理 |
| 桌面壳 | `desktop/src/process.go:44` 以 `os.Environ()` 为基底透传，系统级 `HTTP_PROXY` 会进入 Python；「直连」必须主动清理而不是「不设置」 |

### 7.2 工作空间默认路径研究结论（2026-10-21）

WorkBuddy 的口径是「修改后只影响新建任务/工作空间，不移动已有数据」。Octop 的现状**天然支持这个语义**：

| 事实 | 位置 |
|---|---|
| 每个智能体在创建时就把 `workspace_dir` 写进 `config_json`（`seed_workspace_dir_on_create`） | `infra/agents/workspace/dir.py:254-274` |
| 已有显式 `workspace_dir` 时优先使用，否则回落到 `~/.octop/agents/<id>` | 同上 `:261-267`；`default_agent_workspace_dir` `:226-251` |
| 解析收敛在一个函数：`workspace_for_agent_row` / `workspace_dir_from_config_json` | `dir.py:493-505` |
| 删除智能体时按 cfg 的 `workspace_dir` 清理，不只看默认目录 | `dir.py:128-170` `agent_host_data_dirs` |
| 支持 Windows 绝对路径（`_is_windows_style_host_path`） | `dir.py:298-321` |

结论：新增「默认工作空间存储路径」只需要**在创建智能体时用全局默认值替换内置默认**，老智能体的 `config_json` 里已有旧路径，不受影响。改动量为「settings KV + 创建时注入」，无需数据迁移。

**实现修正（2026-10-21，联调后）**：最初把默认根直接写成 `workspace_dir = <root>/<agent_id>`，而智能体的 `backend.root_dir` 仍是 `C:/`，路径落在 jail 之外，对话里任何文件操作都报「文件路径超出当前专家的存储根目录」。改为：

1. 创建时只把本地后端的 `root_dir` 指向默认根，**工作区仍用 scoped 默认** `/.octop/workspaces/<id>`（物理位置 `<root>/.octop/workspaces/<id>`）；表单已显式填过 `root_dir` 时不覆盖。
2. 新建专家表单的「存储根目录」默认值改由 `/api/filesystem/defaults` 读取该设置，避免每次手填。
3. 沙箱语义：智能体视角看到的 `/` 是 `root_dir`，其工作区显示为 `/.octop/workspaces/<id>`，物理路径需要拼上根目录 —— 这是设计行为，不是路径错误。

已知连带影响：工作空间放到 `OCTOP_HOME` 之外后，**备份（`backups/`）不再包含这些目录**；存储卡按 D8 只统计 `OCTOP_HOME`，不统计外部根（与 WorkBuddy 口径一致）。

## 8. 技术方案

### 8.1 数据模型

**后端 `settings` KV**（`SettingsRepo`，纯 KV，`001_initial.sql:198`）

| key | 值 | 说明 |
|---|---|---|
| `network.proxy` | `{"mode":"direct"\|"system"\|"manual","url":"http://host:port"}` | 缺省 = direct；解析失败回落 direct |
| `workspace.default_root` | `"D:\\OctopWorkspaces"` 绝对路径字符串 | 缺省 = 空（走原 `~/.octop/agents/<id>`） |

**前端 localStorage `theme`**（`appearanceStorage.ts`，沿用现有 key，只加字段）

```ts
{ preference, palette, customColor, fontScale: 0|1|2|3|4 }   // 默认 1
```

### 8.2 API 设计（全部挂在 `/api/settings/*`）

系统为单账号开箱即用（登录态即最高权限），**不新增权限码**，端点只要求已登录；不引入 admin / 普通用户之分。

| 方法 | 路径 | 请求/响应 |
|---|---|---|
| GET | `/api/settings/network` | `{mode, url, env:{http_proxy,https_proxy,all_proxy,no_proxy}, is_desktop}` |
| PUT | `/api/settings/network` | body `{mode,url}` → 校验 → 写 KV → **立即 apply 到 `os.environ`** → 返回同 GET |
| GET | `/api/settings/storage` | `{total_bytes, buckets:[{key,bytes}], disk_total_bytes, disk_used_bytes, disk_free_bytes, default_root, effective_default_root, is_desktop}` |
| PUT | `/api/settings/storage` | body `{default_root:string\|null}` → 绝对路径 + 存在 + 可写校验（`validate_workspace_root_path`）→ 写 KV |
| POST | `/api/settings/storage/open` | body `{target:"app"\|"workspace_root"}` → 仅桌面模式；`os.startfile` 打开；非 Windows/非桌面返回 400 |

响应字段保持扁平（不做 `app/disk` 嵌套），避免为一次性结构再造中间层。五个端点都带 `Depends(current_user)`，未登录由 JWT 中间件与依赖双重兜底。`effective_default_root` 返回「新智能体实际会用的根」——已配置则回显配置值，否则回显内置 `~/.octop/agents`。

### 8.3 后端模块（保持扁平，不新建包）

| 文件 | 内容 |
|---|---|
| `src/octop/infra/network_proxy.py`（新） | 三个入口：`read_config(repo)` / `apply_to_env(cfg)` / `effective_env()`；另有组合入口 `apply_from_settings(repo)` = 读配置 + `apply_to_env`（供启动与 PUT 复用）。三档语义见 §7.1；`direct` 清空 `HTTP(S)_PROXY/ALL_PROXY` 并置 `NO_PROXY=*`；`system` 在 Windows 读 `winreg` 的 `Internet Settings`（`ProxyEnable/ProxyServer`，支持 `host:port` 与 `http=…;https=…` 两种格式），非 Windows 直接沿用现有 env；`manual` 设置 `HTTP_PROXY/HTTPS_PROXY` 并保留 loopback 到 `NO_PROXY`（**不得覆盖** `install_httpx_cidr_no_proxy` 的既有 loopback 约定） |
| `src/octop/infra/storage_usage.py`（新） | `app_usage(home)`：`os.walk(followlinks=False)` 汇总，按顶层区域分桶（`agents/`、`backups/`、`skill-packages/`、`knowledge/`、`plugins/`、`logs/`、`octop.db*`、其它），进程内 5 分钟 TTL 缓存；`disk_usage` 直接 `shutil.disk_usage(home)` |
| `src/octop/api/routers/settings.py`（改） | 追加上述 5 个端点，沿用现有 `require_permission` / `settings_repo` 注入方式 |
| `src/octop/infra/server.py`（改） | `start()` 早期（httpx client 构造之前）调用 `network_proxy.apply_from_settings()` |
| `src/octop/infra/agents/manager.py`（改） | `:736` 调用 `seed_workspace_dir_on_create` 之前：若 `config` 无 `workspace_dir` 且 `workspace.default_root` 存在 → `config["workspace_dir"] = str(root / agent_id)` |
| `src/octop/infra/agents/workspace/dir.py`（改） | 新增三个纯函数：`agent_workspace_from_root(root, agent_id)`、`builtin_workspace_root(paths)`、`validate_workspace_root_path(raw)`；路径规则留在领域层，路由只做 HTTP 映射 |

不改：`OctopConfig`（frozen，且代理走 KV 不走配置）、Go 壳（除 §8.5 的目录对话框）。

### 8.4 前端结构

| 文件 | 内容 |
|---|---|
| `pages/Settings/Account/index.tsx` | **就地重写**为应用设置页（沿用目录名与路由，避免改 import / 路由表）；下方拆 `components/` 卡片：`AvatarCard` / `InterfaceCard`（语言 + 配色 + 字体大小）/ `ProxyCard` / `StorageCard` |
| `styles/appearanceStorage.ts` | `StoredAppearance` 增加 `fontScale`，读写做边界归一到 `0..4`；旧数据无该字段 → `1` |
| `hooks/useFontScale.ts`（新） | 监听 `fontScale` → `document.documentElement.style.zoom = SCALE[i]`（`0.90/1.00/1.10/1.20/1.30`）；启动时应用一次 |
| `api/modules/appSettings.ts`（新） | 5 个端点的 typed wrapper |
| `layouts/settingsNav.ts` + `locales/zh.json`/`en.json` | 分组「账号」→「系统」，条目「账号」→「应用设置」；删除「系统 → 应用设置」条目（注释保留）；新增卡片文案 |

**字体大小控件**：5 刻度滑块（`input[type=range]` min=0 max=4 step=1 + 刻度点），左端标签「小」（第 0 档）、第 1 档标签「默认」、右端「大」；改动即时生效、即时持久化（无保存按钮）。

**代理控件**：模式下拉（直连 / 跟随系统 / 手动配置）+ 手动时地址输入框 + 「保存」按钮；保存后提示「新请求已生效，进行中的会话需重开」。

**存储控件**：`已用 X GB` + `占磁盘总空间 Y%` + 三段条（应用占用 / 磁盘其他已用 / 磁盘可用）+ 图例；下方「默认工作空间存储路径」只读文本 + 「更改」+「打开文件夹」；「更改」走 §8.5 的原生目录选择。

### 8.5 目录选择（B 方案，需改壳；机制已由 §6.1 实测确认）

- 页面 → Go：`window._wails.invoke("wails:event:emit:desktop:pick-dir:<token>")`，Go 侧通过 `appendWailsEventListener`（`desktop/src/openurl.go:69` 同款反射注入）接收，`app.Event.On` 收不到。
- Go → 页面：`win.ExecJS("window.__octopPickDir('<token>','<path>')")`，路径用 `%q` 做 JS 字符串转义；**不要**用事件回传（远程页面没有 runtime.js 的事件通道）。
- 取消：`PromptForSingleSelection()` 返回 `error: cancelled by user`，映射为空串回传。
- 前端：`utils/desktopPickDir.ts` 预注册 `window.__octopPickDir`，15 秒超时视为取消；桥接就绪前（导航后约 400ms）禁用「更改」按钮；非桌面环境回落文本输入。

### 8.6 风险清单

| 风险 | 影响 | 处置 |
|---|---|---|
| 覆盖 `NO_PROXY` 破坏 loopback | 应用整体不可用 | 代理写入函数固定拼接 loopback；单测 + 手工验证 `127.0.0.1` 请求 |
| `zoom` 在 1.30 档触发横向滚动 | 布局错乱 | 实机三档验证；超阈值就压到 1.25 |
| Wails dialog 无先例 | 可能弹在窗口后 / 无响应 | spike 先行；失败回落 tkinter（备选 C）或手输 |
| 目录统计耗时 | 首次打开卡顿 | 异步 + 5 分钟缓存 + 前端 loading |
| 代理「立即生效」被误解 | 用户以为旧会话也切了 | UI 明示 + 保存后 toast |

## 9. 执行步骤

| 步骤 | 内容 | 验证口径 |
|---|---|---|
| S0 | Wails 目录选择 spike（临时代码，验完已删除） | ✅ 2026-10-21 通过：对话框正常弹出，选中 `E:\DEMO` 回传成功，取消回传空串；结论见 §6.1 |
| S1 | 页面骨架：路由元素替换、导航改名/删除、4 张卡片（覆盖 5 个分区）静态结构 + i18n | 代码完成 2026-10-21：`tsc -b` 通过、ESLint 干净、`settingsNav.test.ts` 5/5 绿、前端构建成功并同步 `src/octop/dashboard`。待实机确认：首项显示「应用设置」、5 分区齐全、`/admin/advanced` 直连可用 |
| S2 | 账号信息卡（头像）+ 界面卡（语言 / 配色）迁移 | 旧账号页功能不丢；切换语言/配色即时生效 |
| S3 | 字体大小：`fontScale` + 5 档滑块 + `zoom` | 5 档逐档切换生效、刷新后保持；1.30 档记录实测结论 |
| S4 | 后端：`network_proxy.py` + `storage_usage.py` + 5 个端点 + 启动注入 + 创建时注入默认根 | 完成 2026-10-21：新增 30 条单测全绿（network 11 / storage 4 / router 9 / 默认根 6），`mypy --strict` 573 文件无问题，`ruff check` 通过；双轴自检发现并修复 4 处：`effective_default_root` 忽略已配置根、system 档在 Windows 清理残留代理、`NO_PROXY=*` 污染手动档、目录大小统计阻塞事件循环。全量 `pytest -m "not live and not slow"`：3644 passed / 31 failed，其中 30 条为改动前既存失败（db 迁移、fnos 清单、vendor wheels，已用 stash 对比确认），1 条因新增依赖导致、已修 |
| S5 | 存储卡：占用/三段条/路径选择（壳）+ 打开文件夹 | 代码完成 2026-10-21：前端存储卡（占用 + 占磁盘比 + 三段条 + 图例 + 路径 + 更改 + 打开文件夹）、`api/modules/appSettings.ts`、`utils/desktopPickDir.ts`（15s 超时/取消回落）、壳侧 `desktop/src/pickdir.go`（事件进、`ExecJS` 回，含单测）；tsc/ESLint 通过，前端 18 测试全绿（含桥接 4 条），Go `go test ./...` 通过。**待联调**：数字与手工统计一致、改路径后新智能体落新目录、打开文件夹与目录对话框真机可用 |
| S6 | 代理卡：三档 + 保存 + 即时 apply | 完成 2026-10-22：`components/ProxySection.tsx`（胶囊下拉、手动地址、仅手动档显示保存按钮；直连/跟随系统选中即生效）、`appSettingsApi.getNetwork/putNetwork`；tsc/ESLint 通过。**联调实测通过（免重启）**：本机日志探针 `127.0.0.1:8899` 记录到「手动档→有 CONNECT、切直连→无新增、再切手动→又有新增」的完整往返，全程未重启客户端。关键实现：保存后 `apply_to_env` + 清 LangChain 默认 client 的 `lru_cache` + `on_provider_changed()` 重建共享模型工厂与智能体（`reload_all()` 只重建智能体、不重建工厂，因此无效） |
| S7 | i18n 补齐、双轴自检、打包验收 | 完成 2026-10-22：i18n 键对齐（zh/en 各 6141、零缺失）；双轴自检发现并修复 5 处（图例「磁盘已用」取值含应用占用导致与色段不符、后端中文硬编码文案改为错误码 + 前端映射、`storage/open` 补 `response_model`、行内色值改主题变量、页面副标题去兜底）；`ruff`/`mypy --strict`/`tsc`/ESLint 全绿；后端快测 3657 passed / 30 failed（30 条均为改动前既存：db 迁移 / fnos 清单 / vendor wheels）；已按 b13 流程出包 b15（绿包 233 MB、安装包 226.9 MB，归档 `desktop/src/bin/new/v0.1b/…-b15.exe`）。**待实机验收** |

## 10. 遗留事项

| 项 | 说明 |
|---|---|
| 备份盲区 | 工作空间移到 `OCTOP_HOME` 外后不在自动备份范围；备份页已隐藏，本期不做提示以外的处理 |
| 三处代理旁路 | `probe.py:47`、`qcc.py:88`、`ssrf_guard.py:219` 不吃 env 代理，本期不动 |
| 目录名 | 页面仍放在 `pages/Settings/Account/` 目录下（内容已改为应用设置），改名留到后续重构 |
| 抠图白边 | 已登记 `001` R10，不属本期 |

## 11. 待决：字体大小方案（2026-10-21）

实机反馈：`documentElement.style.zoom` 拖动时整页像放大镜（侧边栏、设置页一起变大，且每拖一格触发整页重排），不可接受。原「根节点 zoom」方案作废。

| 方案 | 做法 | 观感 | 代价 |
|---|---|---|---|
| **A（推荐）** | 只放大对话内容：消息正文、输入框、代码块字号由 CSS 变量驱动，5 档 13→17px | 聊天更易读；导航与设置页不变；拖动不抖动 | 小 |
| B | 改「界面密度」：只调行高与内边距 + 正文字号微调（紧凑 / 标准 / 宽松） | 呼吸感变化，不放大 | 中，需定义密度 token |
| C | 保留整体缩放，但改为松手才应用（拖动不重排） | 仍是「所有东西一起变大」 | 小，本质问题未解 |
| D | 去掉该设置项 | — | 零 |

倾向 A；若坚持整体缩放，则 A + C 组合（默认 A，另给「界面缩放」开关）。方案确定前，页面上的滑块先保留但不接线。

**2026-10-21 更新**：确认 WorkBuddy 的效果是「只放大文字、图标不变、布局不崩」，即排版字号而非缩放。代码定位：字号声明 1228 处（113 个 less）+ 内联 `fontSize` 243 处，antd 走默认 token，无根字号。实现需「less 字号机械转 rem + 内联字号收敛 + antd `fontSize` token + 滑块改根字号」，约 1~1.5 人日，主要风险是固定 px 高度在 1.2 档截字。**本期决定暂缓**，滑块继续隐藏；若要重启，按上述四步分两阶段做（阶段一先到 1.12 档看效果）。

> 本节结论已被 `§12` 取代；保留原文用于记录方案演进过程。

## 12. 字体大小专题（后续立项，2026-10-22）

### 12.1 目标

界面文字可按档放大/缩小，**图标、间距、边框不随之变化**（对齐 WorkBuddy 的排版字号，而非整页缩放）。五档：`0.90 / 1.00 / 1.08 / 1.15 / 1.22`，默认 `1.00`（第 2 档）。全界面统一生效。

### 12.2 方案选型

**结论：构建期注入缩放系数（PostCSS 插件 + CSS 变量）**。

| 方案 | 改动面 | 效果 | 上游合并 |
|---|---|---|---|
| A：源码 `px` 全量改 `rem` | 1242 处样式 + 249 处内联，几乎每个文件 | 标准做法 | **不可接受**：上游每次改样式都冲突 |
| **B：PostCSS 构建期改写** | `vite.config.ts` + 1 个插件文件 + 1 个 helper | 只缩放文字，其余不动 | 冲突面≈0，样式源零改动 |
| C：仅放大对话正文 | 1 个样式文件 | 与 WorkBuddy 差距大 | 无 |
| D：`zoom` 整体缩放 | 1 行 | 整页放大，已实测否决 | 无 |

选 B 的决定性理由不是「更省事」，而是**覆盖率与可合并性**：它能一次覆盖全部 1242 处样式（漏改一处就是一处字号不动，比截字更难发现），同时源码不产生改动，合并上游时只有 2~3 个文件可能冲突。

### 12.3 代码事实（2026-10-22 复核）

| 项 | 数值 | 说明 |
|---|---|---|
| `font-size` 声明 | **1242** 处（`.css`/`.less`） | 集中在 12px（398）、13px（355）、14px（136）、11px（133） |
| 内联 `fontSize` | **249** 处（非测试文件） | 集中在 10/11/12px，含硬绑 `lineHeight` 的小容器 |
| `font-size: @less变量` | **0** | 插件无需处理变量解析 |
| `font:` 简写 | **0** | 插件无需展开简写 |
| `font-size: Nem` | **5** 处 | `Markdown/index.module.less` ×4、`chatWelcome.partial.less` ×1，会与父级复合放大 |
| `line-height: Npx` | **43** 处 | 文字挤压高危区，回归重点 |
| `height: Npx` | **464** 处 | 绝大多数是图标/头像/控件，不做批量处理 |
| 引用 `@ant-design/icons` | 3 个文件 | `.anticon` 尺寸为 `1em`，会随 antd 字号 token 一起变大 |
| 内联字号的实际构成 | React `style` **111** 处、图表/Mermaid 配置 **134** 处 | 只有前者需要 helper 化；图表文字走 canvas/SVG，列为已知边界 |
| JS 依赖计算后字号 | **0** 处 | 全仓无 `getComputedStyle(...).fontSize` 之类读取，改字号不会打断逻辑 |
| `@media print` | **0** 处 | 无打印样式需要同步处理 |

### 12.3.1 构建期实测（2026-10-22，临时插件跑真实生产构建后回滚）

| 观测 | 结果 |
|---|---|
| 插件是否作用于 Less 产物 | ✅ 生效，`.module.less` 同样覆盖（modules 只是追加 scoped 类名） |
| 产物中被改写的 `font-size` | **1139** 处带有 `var(--font-scale, 1)`（源 1242 处，差额来自压缩合并与未被引用的样式） |
| 未被改写的字号 | 仅 PDF.js 等第三方 CSS 的 `em`（135 处），以及 `--browser-chrome-tab-font-size` 这类**自定义属性定义**；均为应保留项 |
| 插件调用次数 | 同一次构建中被调用两次（第二次见到的是已改写值）→ **插件必须幂等**，正则只匹配纯 `px` 即天然幂等 |
| 自有 `em` 规则 | 确认进入产物（`1.5em / 1.3em / 1.17em / 1.02em`），会与父级复合放大，必须单独处理 |
| 回滚后产物 | `var(--font-scale` 出现 **0** 次，构建干净 |

### 12.4 实现要点

1. **CSS 变量单一来源**：`document.documentElement.style.setProperty("--font-scale", String(scale))`。
2. **PostCSS 插件**：把 `font-size: <数字>px` 改写为 `font-size: calc(<数字>px * var(--font-scale, 1))`；支持 `/* fs:fixed */` 注释豁免；同时输出一份改写条数，便于核对覆盖率。
3. **内联字号**：新增 `fs(n)` helper（返回 `calc(npx * var(--font-scale, 1))`），把 249 处 `fontSize` 逐批替换；图标类（`size={n}`）不动。
4. **antd 同步**：`App.tsx` 的 `themeConfig.token` 中 `fontSize / fontSizeSM / fontSizeLG / fontSizeXL` 四个字号 token 按**当前档位生效值 × 系数**计算；`controlHeight` **不缩放**（缩放会让按钮整体变高，违背「只缩文字」的目标；1.15 档下 16.1px 文字在 32px 控件内仍有余量，若实测截字再单独处理）。桌面端当前走 antd 默认（14 / 12 / 16 / 20），移动端分支为 15 / 13 / 17 / 22，两套基准分别处理，不能硬编码。
   **2026-10-22 实机确认后调整**：antd 组件内部文字（按钮、输入框、下拉、弹窗、表格）**本期不跟随档位**。实测三档观感可接受，antd 文字保持原样不会造成阅读落差；接 token 反而会让控件整体变高、行高错位。此条降级为「后续可选」，若将来要做，按上述基准值实现。
5. **首帧不闪**：在 `index.html:39` 的 `octop-boot-theme` 内联脚本里同步设置 `--font-scale`，避免先按 1.0 渲染再跳变。
6. **登录与向导兜底**：`LoginPage` / `SetupPage` 是 `App.tsx:135-137` 的路由，与主界面同处 `#root`（**不是**独立挂载点），因此不能靠「挂在 `#root`」来排除。做法是变量挂 `html`，并在登录/向导路由容器内重置 `--font-scale: 1`，保证出问题时永远有安全入口。
7. **拖动与提交分离**：拖动只更新本地预览值，松手（`onChangeComplete`）才写 CSS 变量并重算 antd token，避免逐格重排抖动。
8. **`em` 收敛**：上述 5 处 `Nem` 改为 `calc(Npx * var(--font-scale, 1))` 的固定比例，避免父级放大后子级再乘一次。

### 12.5 例外与风险

| 风险 | 表现 | 处置 |
|---|---|---|
| 固定行高容器 | 1.15 档文字挤出 Tag/单行省略 | 回归清单按 `line-height: Npx` 43 处 + 省略号 + 徽标三类筛；必要时加 `/* fs:fixed */` |
| 大档位塞小容器 | 如 `MemoryTree.tsx` 的 `fontSize: 10` + `lineHeight: 16px` | 该类直接豁免缩放 |
| 虚拟列表重测 | `pages/Chat/components/MessageList.tsx` 用 react-virtuoso 且无 `itemHeight`，变量变化会重测已渲染项，滚动位置可能跳动 | 松手才写变量；必要时保留滚动锚点 |
| antd 样式重算 | token 变化触发 cssinjs 重新生成 | 与「拖动/提交分离」共用一条路径，只在提交时更新 token |
| 表格横向滚动 | 1.15 档下宽表可能溢出 | 回归覆盖表格页；必要时仅对表体字号设上限 |
| 画布文字不缩放 | Mermaid 图、统计图（canvas/SVG 内文本）不受 CSS 变量影响；内联字号中约 **134** 处属此类配置 | 明确列为已知边界，不承诺覆盖；如后续需要，按图表逐个接缩放系数 |
| 插件重复执行 | 同一次构建中 PostCSS 会跑两遍 | 正则只匹配纯 `px`，已实测两次结果一致；实现时不得改写 `calc(...)` 形式 |
| 误伤自定义属性 | `--browser-chrome-tab-font-size: 12px` 这类定义含 `font-size` 子串 | 插件按 `decl.prop === "font-size"` 精确匹配，已实测不会误伤 |
| `controlHeight` 连带 | 若一并缩放会让按钮变高、违背目标 | 明确不缩放，实测截字后再议 |

### 12.6 工作量

| 项 | 工期 |
|---|---|
| PostCSS 插件（含豁免机制 + 单测） | 0.5 天 |
| 内联 **111** 处 helper 化（另 134 处图表配置不动） | 0.3 天 |
| 自有 5 处 `em` 转 `calc` | 0.1 天 |
| antd 四个字号 token 接入（桌面/移动两套基准） | 0.2 天 |
| 逐档回归（43 处固定行高 + 表格 + 对话 + 设置页 + 登录页） | 1~1.5 天 |
| 合计 | **2~2.5 天** |

### 12.7 验收口径

1. 三档切换后，图标、间距、边框尺寸不变，仅文字大小变化；
2. 刷新页面后档位保持（沿用 `appearanceStorage` 的 `fontScale`）；
3. 登录页与首次安装向导在任意档位下排版正常；
4. `@ant-design/icons` 相关装饰图标变化不导致控件错位；
5. 对话区在 1.15 档滚动位置稳定，长消息不跳；
6. 表格页、设置页在 1.15 档无截字、无横向溢出（超出则收窄档位或加豁免）。

### 12.8 落地顺序

1. PostCSS 插件 + CSS 变量 + 首屏脚本（此时滑块可临时接线验证整体效果）✅ 2026-10-22 完成，见 §12.9
2. 内联 `fontSize` helper 化　⏸ 仅收敛主侧边栏（§12.11）；其余按 2026-10-22 决定**暂不做**，待明确要求扩大范围时再处理（涉及界面清单见 §12.13）
3. antd token 接入　⏸ 实机确认后暂缓（见 §12.4 第 4 条）
4. 逐档回归与豁免标记
5. 扩档至五档（0.90 / 1.00 / 1.08 / 1.15 / 1.22；130% 需单独验证后再定）✅ 2026-10-22 完成，见 §12.12

### 12.9 第 1 步实施记录（2026-10-22）

**落地内容**

| 文件 | 作用 |
|---|---|
| `dashboard/vite-plugins/postcss-font-scale.ts`（新） | PostCSS 插件：把 `font-size: <n>px` 改写为 `calc(<n>px * var(--font-scale, 1))`；`fs:fixed` 注释豁免；`!important` 保留；构建输出改写条数 |
| `dashboard/vite.config.ts` | 接入插件；新增 `fontScaleBootPlugin` 通过 `transformIndexHtml` 把 `FONT_SCALE_STEPS` 注入 `index.html`，避免档位数组出现第二份副本 |
| `dashboard/index.html` | `octop-boot-theme` 内联脚本读取 `theme` 的 `fontScale` 并在首帧前设置 `--font-scale`；档位来自占位符注入 |
| `dashboard/src/styles/appearanceStorage.ts` | `FONT_SCALE_STEPS` 收敛为三档 `[0.9, 1, 1.15]`（后续可扩五档），默认索引不变 |
| `dashboard/src/styles/fontScale.ts`（新） | `fontScaleValue(index)` / `applyFontScaleToDocument(index)`，运行时写 CSS 变量 |
| `dashboard/src/context/ThemeContext.tsx` | `fontScale` 变化时调用 `applyFontScaleToDocument`，替换原先注释掉的 zoom 逻辑 |
| `dashboard/src/App.tsx` + `src/styles/layout.css` | 登录 / OIDC 回调 / 首次安装向导包 `.octop-fixed-text`（`--font-scale: 1`），保证大档位下仍有安全入口 |

**验证**

- 单测 13 条全绿：`postcssFontScale.test.ts`（5 + 2 豁免判定）、`fontScale.test.ts`（4）、`bootFontScale.test.ts`（2）
- `tsc -b` / ESLint / Prettier 通过；`npm run build` 通过
- 产物实测：`var(--font-scale)` 出现 **1139** 次；`.octop-fixed-text` 规则进入 CSS；`index.html` 无占位符残留、注入值为 `[0.9,1,1.15]`

**已知遗留**

- 全仓前端单测存在既存环境问题：vitest + jsdom 25 下 `localStorage` 为 `undefined`，导致 132 条用例失败（改动前基线同样失败，已用 `git stash` 对比确认）。因此 `appearanceStorage.test.ts` 中关于档位钳制的断言当前跑不起来，只能靠代码审阅确认（`normalizeFontScale` 以数组长度钳制）。
- 视觉验证（1.15 档下截字、固定行高、antd 装饰图标）属第 4 步回归范围，本次未做。

### 12.10 测试环境垫片（2026-10-22）

**问题**：`vitest + jsdom` 环境下 `window.localStorage` 为 `undefined`（`sessionStorage` 正常，`Object.getOwnPropertyDescriptor` 显示为 accessor 但取值为空）。仓库内无任何代码置空它，纯 `new JSDOM()` 也返回正常 Storage，属环境注入层的既有缺陷。受影响用例 **132 条**，改动前基线一致失败（`git stash` 对照）。

**处置**：新增 `dashboard/src/test/storageShim.ts`（内存版 `Storage` + `Object.defineProperty`），在 `src/test/setup.ts` 顶部加一行 import 副作用调用。选择这种形状是为了把与上游共享文件的接触面压到一行，新文件上游不存在、不会产生合并冲突。

**同时修正**：首屏脚本原本用裸标识符占位符，`bootTheme.test.ts` 直接执行 `index.html` 时会 `ReferenceError`；改为 `JSON.parse("__OCTOP_FONT_SCALE_STEPS__")` + `try/catch` 回退到单档 `[1]`，保证未注入时文件仍可执行，注入后仍只有一份档位来源。

**结果**：前端全量单测 **132 失败 → 9 失败 / 1318 通过**。剩余 9 条（`DocumentPreviewCore.docxSanitize`、`skillMarkdown`、`SkillDrawer`、`sidebarNav`、`AuthGuard`、`knowledgeBases`、`publishedExperts`、`useChat.history`）已用同一批文件的基线对照确认，改动前后失败数完全一致，与字号专题无关。

### 12.11 滑块接线与内联字号首处收敛（2026-10-22）

**滑块接线**（第 1 步的验证入口）

- `pages/Settings/Account/index.tsx`：在「界面偏好」下新增「字体大小」分节，`Slider` 直接以 `FONT_SCALE_STEPS.length - 1` 为上限、显示 小/默认/大 三个刻度；`onChange` 调 `useTheme().setFontScale`，由既有 effect 写 CSS 变量并持久化到 `theme` 键。
- 未新增保存按钮：拖到哪档即哪档，刷新后保持（沿用 `appearanceStorage` 的 `fontScale`）。
- 文案：`account.fontScale / fontScaleHint / fontScaleSmall / fontScaleDefault / fontScaleLarge`（zh/en 同步）。

**实机反馈**（2026-10-22）

- 三档切换生效，设置中心侧边栏、设置页标题与说明、对话正文随档位变化；图标、间距、边框不变。
- 遗留偏差：主界面侧边栏文字**不跟随**——该处字号是内联样式（`layouts/Sidebar.tsx:176` 的 `fontSize: typeSize(14, isMobile)`），PostCSS 只处理样式表，碰不到 `style={{}}`。

**修正**：`styles/fontScale.ts` 增加内联字号出口 `fs(px)` → `calc(<px>px * var(--font-scale, 1))`，`Sidebar.tsx` 改为 `fs(typeSize(14, isMobile))`，并补单测。侧边栏红点角标（9px）**不缩放**——它落在固定内边距里，放大会溢出，属 §12.5 豁免项。

**范围决定**：antd 组件内部文字本期不跟随档位（见 §12.4 第 4 条的调整说明），因此第 3 步暂缓；后续如需统一，只加 token，不必回改样式。

**结果**：三档观感通过实机确认；`fs()` 作为第 2 步的统一出口已就位，剩余 110 处内联字号可按同一方式批量收敛。

### 12.12 五档扩展与滑块复刻（2026-10-22）

**档位**：`FONT_SCALE_STEPS` 扩为 `[0.9, 1, 1.08, 1.15, 1.22]`，默认仍为索引 1。首屏脚本与运行时应用器都按数组长度取档，无需改动；持久化索引的钳制自动跟随。

**控件改为自定义实现**（`components/FontScaleSlider.tsx` + `.module.less`），按设计稿复刻：

| 视觉元素 | 实现 |
|---|---|
| 细横线轨道 | 1px 绝对定位，颜色 `--fn-border-primary` |
| 每个档位一条竖向刻度 | 按 `index / (steps - 1)` 定位，1px × 10px |
| 实心深色圆形手柄 | 原生 `input[type=range]` 的 `::-webkit-slider-thumb`，15px，`--fn-text-primary` |
| 底部「小 / 默认 / 大」 | 绝对定位标签，首尾不居中偏移（首 `translate 0`、尾 `translateX(-100%)`），当前档位加粗 |

选原生 `range` 而非 antd `Slider` 的原因：antd 的点是圆点而非刻度线，且颜色/尺寸需多层覆盖；原生控件同时免费获得键盘与触摸行为。

**测试**：`FontScaleSlider.test.tsx` 3 条（标签渲染、`onChange` 返回数字、`max` 等于末档）；`appearanceStorage` 与 `fontScale` 的期望值同步到五档（钳制 9→4、越界 99→1.22）。

**实机验证（1.22 档）**：侧边栏菜单未截断、对话气泡内时间戳与按钮未被挤出、表格页无横向滚动、设置页分节标题与说明未错乱 —— 末档保留 1.22，不再下调。

**刻度可读性**：首版刻度用 `--fn-border-primary`（#e5e7eb）在浅色下几乎看不见；改为刻度 `--fn-text-tertiary`（#9ca3af，暗色 `rgba(255,255,255,.35)`）、轨道线 `--fn-text-quaternary`（#d1d5db），刻度高度 10px → 12px，形成「刻度深、轨道浅」的层次。

### 12.13 范围收敛：内联字号暂不处理（2026-10-22）

**决定**：字号功能到此为止——五档滑块 + 样式表缩放 + 主侧边栏，**内联 `style={{ fontSize }}` 不接入缩放**，等出现明确需求再扩大范围。

**已知不跟随档位的界面**（按内联字号数量排序，均为「正文变大、其中标签不变」的局部不一致）：

| 文件 | 处数 | 界面 |
|---|---|---|
| `pages/Agent/Memory/MemoryTree.tsx` | 21 | 记忆树标签与时间戳 |
| `pages/Experts/components/CreateFromExpertDrawer.tsx` | 15 | 从专家创建智能体 |
| `pages/Settings/Models/components/modals/ProviderConfigModal.tsx` | 11 | 模型配置弹窗 |
| `pages/Control/CronJobs/components/JobDetailDrawer.tsx` + `columns.tsx` | 18 | 定时任务详情与列表 |
| `components/AgentProfileDrawer.tsx` | 10 | 智能体资料抽屉 |
| `pages/Agent/Memory/JournalList.tsx` | 9 | 记忆日志 |
| `pages/Agent/Skills/components/SkillHubDetailDrawer.tsx` + `AgentBackendFields.tsx` | 14 | 技能详情、后端字段 |

**不必处理**：登录 / OIDC / 安装向导弹（已固定 1.0 档，共 14 处）、`pages/PwaDebug`（内部调试页，12 处）、图表与 Mermaid 配置（canvas 渲染，134 处）。

**扩大范围时的做法**：逐文件把 `fontSize: N` 改为 `fontSize: fs(N)`，跳过与固定 `lineHeight` 共用同一 style 对象的 4 处（属 §12.5 豁免），改完按 §12.7 验收。
