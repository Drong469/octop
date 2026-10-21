# 003 · 设置中心整体改版（UI 大改）

> 状态：需求讨论中（2026-10-21 建文档；Q1 待答）
> 定位：把「应用设置 /admin/advanced」及散落的设置页，重排为 WorkBuddy 式的设置中心（左侧分类导航 + 右侧内容）；本文档沉淀需求、决策与技术方案。
> 关联：`plan/v0.1b/001-ui-changes.md`（UI 总台账，本文件已在其 §0 索引登记）、`plan/v0.1a/008-sidebar-slim.md`（设置中心外壳初版，本文件在其之上重构）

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
| 入口 | 侧边栏该项已于 008 S3 注释隐藏（`sidebarNav.tsx:308-319`，key `admin-advanced` 保留在 `SIDEBAR_NAV_KEYS`）；`/admin/advanced` **不在** `SETTINGS_PATHS`（`settingsNav.ts:40-60`），即当前它连设置中心外壳都不进 |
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
| 网络代理 | 系统设置 | 无 | 后端：DB `settings` KV + 启动/保存时注入 env；**Go 壳零改动** | ✅ |
| 存储 | 第二张图「存储」 | 部分：工作空间路径已有（`infra/backend`）；目录占用统计无 | 后端聚合接口（异步 + 缓存）+ 前端 | ✅ |

本期**不做**：技能自动更新、套件自动更新、非高风险技能自动安装、锁屏远程、开机自启、体验优化计划、通知、快捷键、关于我们（是否保留条目待 Q3）。

## 5. 待确认问题（逐条记录，答一条填一条）

| # | 问题 | 建议 | 结论 |
|---|---|---|---|
| Q1 | 本期边界：纯信息架构重排，还是同时新增功能？ | 先 A（纯重排），功能按红框子集补 | ✅ 2026-10-21 采用 **A + 红框功能子集**（见 §4） |
| Q2 | 「账号设置 + 应用设置合二为一」的口径 | 合并成左侧一个分类，并置于第一位 | ✅ 2026-10-21 采用 **A（只合并这两个分类）+ 放第一位** |
| Q3 | 左侧导航其余条目/分类/顺序要不要照 WorkBuddy 重排？ | 不动 | ✅ 2026-10-21 结论：**侧边栏功能与分类先不动，改动必须有边界；本期只动「应用设置」与「账号」** |
| Q4 | 合并后的导航位置与命名 | 分组标题改「系统」、条目名「应用设置」、仍第一、路由沿用 | ✅ 2026-10-21 采用 **A** |
| Q5 | 页面分区与顺序、配色是否留在本页 | 账号信息 → 界面偏好 → 网络 → 存储；配色留本页 | ✅ 2026-10-21 排序定稿，但**去掉「显示名称」**（另有安排）；配色留本页 |
| Q6 | 字体大小的实现口径（范围 / 档位 / 存储） | 根节点 zoom + 5 档滑块 + 并入 `theme` 键 | ✅ 2026-10-21 采用 **A（根节点 zoom，先看效果，不理想再换）**；样式标准见下方
| Q7 | 网络代理口径 | 三档（直连/跟随系统/手动）、仅 http(s)、DB settings KV、保存即写 env、直连需清空、跟随系统读注册表、admin 权限、旁路不修 | ✅ 2026-10-21 结论：**按该设计执行**（详见 §7.1） |
| Q8 | 存储卡片展示什么、路径能否改 | 只统计 `OCTOP_HOME`；三段条（应用占用 / 磁盘其他 / 可用）；路径可改（仅新建生效） | ✅ 2026-10-21 按 WorkBuddy 实图定口径：**只统计应用目录，不列外部根目录**；路径可改（见 §7.2） |
| Q9 | 视觉对齐到什么程度 | 结构复刻、视觉用现有 token | ✅ 2026-10-21 结论：**不要标题上方的说明行**，其余按结构复刻 + 现有 token |
| Q10 | 「打开文件夹」是否要做 | 后端调起资源管理器，仅桌面模式显示 | ✅ 2026-10-21 结论：做（后端实现，壳零改动） |
| Q11 | 选目录用系统对话框还是手输 | 手输 + 校验（壳零改动） | ✅ 2026-10-21 否决手输（体验差），采用 **B：改壳接系统目录对话框**；浏览器环境回落手输 |

字体大小样式标准：

```
小 ——●—— 默认 ———— ———— 大        （共 5 个刻度，当前值停在第 2 个）
```

即：不是分段控件，而是 **5 档滑块**，档位间距均匀；`默认` = 第 2 档（偏低端），右端为最大。zoom 档位拟取 `0.90 / 1.00 / 1.10 / 1.20 / 1.30`，其中 1.30 需实机验证是否触发横向滚动，不理想则压到 1.25 或 1.20。

## 6. 决策记录

| # | 决策点 | 结论 | 日期 |
|---|---|---|---|
| D1 | 5 个 tab（环境变量 / 可观测 / 备份与恢复 / HTTPS / 登录验证码） | **入口隐藏、页面与后端逻辑全保留**（可逆，将来复用）；不做真实删除 | 2026-10-21 定稿 |
| D2 | 本期范围 | A：纯重排 + 红框 4 项功能（显示语言 / 字体大小 / 网络代理 / 存储），其余 WorkBuddy 功能不做 | 2026-10-21 定稿 |
| D3 | 账号页与应用设置页合并 | 合并为一个分类「应用设置」，左侧第一位；内容 = 头像 / 显示名称 / 显示语言 / 字体大小 / 网络代理 / 存储 | 2026-10-21 定稿 |
| D4 | 实现节奏 | **UI 先行，后端逻辑后接**；UI 只依赖单一 settings adapter（不直接 localStorage / fetch），adapter 先假实现，后端就位后只换实现 | 2026-10-21 方向已定，细节待 Q4 |
| D5 | 改动边界 | 左侧导航其余分类/条目/顺序**零改动**；本期只动「账号」与「应用设置」两处。原 §7 的 11 项重排提案作废 | 2026-10-21 定稿 |
| D6 | 合并后的导航位置 | 删除「系统 → 应用设置」项（注释保留，`/admin/advanced` 仍可 URL 直达）；「账号」分组标题改名「系统」，其下条目改名「应用设置」，仍在第一位；路由沿用 `/settings/account`（不动 `SETTINGS_PATHS` / 权限映射 / `SIDEBAR_NAV_KEYS`） | 2026-10-21 采用 A |
| D7 | 网络代理实现 | 见 §7.1：三档、仅 http(s)、KV 存储、保存即写 env、直连清空、跟随系统读注册表、admin 权限、旁路不修 | 2026-10-21 定稿 |
| D8 | 存储卡片 | 只统计 `~/.octop`；`shutil.disk_usage` 算磁盘已用/可用；三段条；默认工作空间路径**可改**（仅新建智能体生效，老智能体 config_json 已有旧路径不受影响） | 2026-10-21 定稿 |
| D9 | 视觉口径 | 结构复刻 WorkBuddy，颜色/圆角/边框走现有主题 token；**不要卡片上方的说明行** | 2026-10-21 定稿 |
| D10 | 打开文件夹 | 后端调起资源管理器（仅桌面单用户模式显示），Go 壳零改动 | 2026-10-21 定稿 |
| D11 | 目录选择 | **B 方案**：改 Go 壳接 Wails 系统目录对话框，经现有事件桥回传路径；浏览器环境回落手输；先做 spike 验证 | 2026-10-21 定稿 |

## 7. 目标页结构（已确认）

合并后的「应用设置」= 现账号页（头像 / 语言 / 配色）**+** 字体大小 **+** 网络代理 **+** 存储，单列卡片流。**不含「显示名称」**（Q5：另有安排）。

> 事实修正：账号页 `pages/Settings/Account/index.tsx` 已经有「语言（中文 / English）」和「配色」，所以「显示语言」不是新增功能，只是沿用。

| # | 分区标题 | 条目 | 数据来源 | 改动 |
|---|---|---|---|---|
| 1 | 账号信息 | 头像（上传/更换） | 现有用户接口 | 沿用 |
| 2 | 界面偏好 | 显示语言（中文 / English）、配色 | `LanguageSwitcher` / `appearanceStorage` | 沿用 |
| 3 | 界面偏好 | 字体大小（5 档滑块：小 / 默认 / … / 大） | 新增：根节点 `zoom` + `theme` 键 | 新增 |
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
| 立即生效 | 写 `os.environ` 对**新建** httpx / aiohttp / urllib 请求生效；已建立的长连接（harness 共享 client、MCP 会话、WebSocket）不会切换 → 提示「进行中的会话需重开」 |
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

| 方法 | 路径 | 权限 | 请求/响应 |
|---|---|---|---|
| GET | `/api/settings/network` | 登录用户可读 | `{mode, url, env:{http_proxy,https_proxy,no_proxy}, managed:boolean}` |
| PUT | `/api/settings/network` | `app_settings` | body `{mode,url}` → 校验 → 写 KV → **立即 apply 到 `os.environ`** → 返回同 GET |
| GET | `/api/settings/storage` | 登录用户可读 | `{app:{bytes, breakdown:[{key,bytes}]}, disk:{total,used,free}, default_root, effective_default_root, is_desktop}` |
| PUT | `/api/settings/storage` | `app_settings` | body `{default_root:string\|null}` → 绝对路径 + 存在 + 可写校验 → 写 KV |
| POST | `/api/settings/storage/open` | `app_settings` | body `{target:"app"\|"workspace_root"}` → 仅桌面模式；`os.startfile` 打开；非 Windows/非桌面返回 400 |

新增权限码 `app_settings`（`infra/users/permissions.py`，category=`settings`，中英 label 各一行）。

### 8.3 后端模块（保持扁平，不新建包）

| 文件 | 内容 |
|---|---|
| `src/octop/infra/network_proxy.py`（新） | `read_config(repo)` / `apply_to_env(cfg)` / `effective_env()`。三档语义见 §7.1；`direct` 清空 `HTTP(S)_PROXY/ALL_PROXY` 并置 `NO_PROXY=*`；`system` 在 Windows 读 `winreg` 的 `Internet Settings`（`ProxyEnable/ProxyServer`，支持 `host:port` 与 `http=…;https=…` 两种格式），非 Windows 直接沿用现有 env；`manual` 设置 `HTTP_PROXY/HTTPS_PROXY` 并保留 loopback 到 `NO_PROXY`（**不得覆盖** `install_httpx_cidr_no_proxy` 的既有 loopback 约定） |
| `src/octop/infra/storage_usage.py`（新） | `app_usage(home)`：`os.walk(followlinks=False)` 汇总，按顶层区域分桶（`agents/`、`backups/`、`skill-packages/`、`knowledge/`、`plugins/`、`logs/`、`octop.db*`、其它），进程内 5 分钟 TTL 缓存；`disk_usage` 直接 `shutil.disk_usage(home)` |
| `src/octop/api/routers/settings.py`（改） | 追加上述 5 个端点，沿用现有 `require_permission` / `settings_repo` 注入方式 |
| `src/octop/infra/server.py`（改） | `start()` 早期（httpx client 构造之前）调用 `network_proxy.apply_from_settings()` |
| `src/octop/infra/agents/manager.py`（改） | `:736` 调用 `seed_workspace_dir_on_create` 之前：若 `config` 无 `workspace_dir` 且 `workspace.default_root` 存在 → `config["workspace_dir"] = str(root / agent_id)` |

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

### 8.5 目录选择（B 方案，需改壳）

- Go `desktop/src/`：扩展现有 `App` 服务，导入 Wails dialog API；前端通过既有事件桥发起 `desktop:pick-dir:<token>`，Go 打开目录对话框后 `wails:event:emit:desktop:pick-dir-result:<token>:<urlencoded path>`；取消则回传空串。
- 前端：`utils/desktopPickDir.ts`，15 秒超时视为取消；非桌面环境（`_wails` 不存在）直接回落到文本输入（保留兜底，浏览器里也能用）。
- **先做 spike**：一个临时按钮验证 dialog 能否在无边框 + 双窗口下正常弹出并回传，再进正式 UI。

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
| S0 | Wails 目录选择 spike（临时代码，验完丢弃） | 能在主窗口点按钮弹出系统目录框并回传路径；取消也有回传 |
| S1 | 页面骨架：路由元素替换、导航改名/删除、5 张卡片静态结构 + i18n | 设置中心首项显示「应用设置」；页面 5 张卡片齐全；`npx tsc -b` 通过；`/admin/advanced` 直连仍可用 |
| S2 | 账号信息卡（头像）+ 界面卡（语言 / 配色）迁移 | 旧账号页功能不丢；切换语言/配色即时生效 |
| S3 | 字体大小：`fontScale` + 5 档滑块 + `zoom` | 5 档逐档切换生效、刷新后保持；1.30 档记录实测结论 |
| S4 | 后端：`network_proxy.py` + `storage_usage.py` + 5 个端点 + 权限码 | `uv run pytest tests/unit -x -q` 绿；curl 五端点返回正确；无权限用户写操作 403 |
| S5 | 存储卡：占用/三段条/路径选择（壳）+ 打开文件夹 | 数字与手工 `du` 量级一致；改路径后新建智能体落在新目录、旧智能体不变；「打开文件夹」能拉起资源管理器 |
| S6 | 代理卡：三档 + 保存 + 即时 apply | 本机起代理验证：手动档下模型调用走代理；直连档下 loopback 正常；跟随系统正确读到系统代理 |
| S7 | i18n 补齐、双轴自检、打包验收 | `make all` 绿；按打包流程出新包并实机验收 |

## 10. 待确认/遗留

| 项 | 说明 |
|---|---|
| 备份盲区 | 工作空间移到 `OCTOP_HOME` 外后不在自动备份范围；备份页已隐藏，本期不做提示以外的处理 |
| 三处代理旁路 | `probe.py:47`、`qcc.py:88`、`ssrf_guard.py:219` 不吃 env 代理，本期不动 |
| 目录名 | 页面仍放在 `pages/Settings/Account/` 目录下（内容已改为应用设置），改名留到后续重构 |
| 抠图白边 | 已登记 `001` R10，不属本期 |
