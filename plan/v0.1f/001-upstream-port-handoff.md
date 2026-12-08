# 001 · 上游更新核对与移植交接

> 2026-12-08（已对照 `upstream` 实码复核并记录 P0 / P1 / P2 实施进展）。最新核对引用：`upstream/main` = `1fad0751`（1.0.3b9，2026-12-03），`upstream/develop` = `39534fc8`（2026-12-07 21:36，未发版）。本地基线 `664c1fb3`（1.0.2b7，2026-10-12），P0 完成后基线 `0e356cef`，P1 完成后基线 `c4fafe67`。上游引用会继续变化，后续批次执行前重新 fetch。

## 一句话

上游从 1.0.2b7 到 1.0.3b9 共 452 个提交、12 个版本标签，`develop` 另有 21 个未发版提交。**P0（飞书与通道可用性闭环）** 与 **P1（Windows / 安全 / SQLite 并发加固与通道可观测性）** 已提交并推送；**P2（知识库修复、对话写入不阻塞与前端首屏性能）** 按可控范围手工摘取落地至工作区，大功能与 `octop-harness 1.0.14` 升级暂缓。

## 0. 当前状态

| 项 | 值 |
|---|---|
| 分支 / 已提交基线 | `main` / `c4fafe67`（P0 `0e356cef`、P1 `c4fafe67` 已提交推送；P2 改动于工作区待验收提交） |
| 本仓库版本 | `0.12.0206` |
| 相对基线的提交数 | `upstream/main` 452；`upstream/develop` 473 |
| 依赖 | `octop-harness==1.0.5`、`octop-memory==1.0.2`、`octop-gateway==1.0.6`、`octop-browser==1.0.0`、`httpx[socks]>=0.27`（`socksio==1.0.0`） |
| 数据库迁移 | 本地已到 `022` |
| 桌面壳 | Wails / Go（`desktop/src/cmd`、`Taskfile.yml`） |
| 飞书状态 | **P0 已闭环**（`gateway 1.0.6`、扫码服务端自动绑定与状态隔离、DM 会话重绑），P1 补充通道健康计数展示 |
| 最新安装包 | `desktop/src/bin/new/v0.1d/` 下的 `0.12.0206` |

## 1. 上游更新全景

| 版本 / 时间 | 主要内容 |
|---|---|
| 1.0.2（10-18） | 云端协同、专家组队、LDAP、记忆编辑/备份、技能包导入导出、一次性定时任务 |
| 1.0.3b1～b4（10-25～11-06） | 用户组/权限、MFA/Passkey、PostgreSQL 多实例、云主机页、模型预设同步 |
| b5（11-11） | 知识图谱、Rerank、跨库移动、MCP OAuth 自定义凭证、迁移 CLI、通道健康计数 |
| b6（11-15） | 托管专家、Helm、Magpie 本地模型、定时任务跟随/固定会话、本轮改动文件列表 |
| b7（11-17） | 共享记忆服务、终端接入、云地域选择器、Telegram 引用 |
| b8（11-27） | Slack/WhatsApp、CubeSandbox、CLS、`octop doctor db`、远程备份、只读分享、Git 面板、Qwen ACP、权限隔离 |
| b9（12-03） | 专家代用户调 API、工作区按轮快照/回退、Token 四视图、脚本定时任务、WPS/KDocs/CNB 连接器、TokenHub 3D |
| 未发版（12-04～12-07） | 飞书扫码服务端绑定、审批持久化、定时任务隔离、知识库修复、前端性能、可选依赖自替换修复、MCP 会话防掉落与同步 `ask_agent` 挂载（`d886e74a`）、中文 Windows（GBK）子进程与迁移 SQL 编码修复（`39534fc8`） |

版本标签：`v1.0.2b8`、`v1.0.2b9`、`v1.0.2`、`v1.0.3b1`～`v1.0.3b9`，共 12 个。`develop` 另有 21 个未发版提交。

## 2. 与本仓库问题直接相关的修复

| 本仓库遇到的问题 | 上游修复 | 依据 |
|---|---|---|
| 飞书已绑定，客户端显示失败或一直转圈 | **已修，未发版** | `0bfc1f53`（12-07）：扫码状态按进程隔离；同一 agent 只保留一次扫码；子进程拿到凭据后服务端直接建通道 |
| `feishu_bot_creator.py` 硬编码 `STATE_DIR = "/tmp"`，Windows 下路径与单文件竞争隐患 | **已修，未发版** | `0bfc1f53`（12-07）：改为 `tempfile.gettempdir()` 并按 `OCTOP_FEISHU_CREATOR_SCOPE` / PID 隔离 |
| 删除或重建通道后，原私聊会话不回复 | **已修，b9** | `26d9e250`（11-30）：通道保存/删除时同步改写 DM 会话的 `channel_id` |
| 多个飞书通道并发时 WebSocket 退出 | **已修，gateway 1.0.6** | 网关 CHANGELOG：多飞书通道共享 lark-oapi 事件循环导致 `attached to a different loop` |
| 扫码子进程冷启动 1～2 分钟 | 本仓库已自修，上游仍有 | 本仓库 `feishu_registration.py` 本地化 device-flow，不导入 280 个 API 模块 |

移植飞书扫码改动时须注意两点：

1. 上游 `feishu_bot_creator.py` 仍然 `import lark_oapi`，不可覆盖本仓库本地化的 `feishu_registration.py`，只取状态目录与作用域隔离逻辑。
2. 上游 `0bfc1f53` 删除了 `feishu_bot_creator.py` 中的 `_send_greeting`（上游改由保存通道后的专家开场白流程发送，本仓库无该流程），移植时必须保留 `_send_greeting`。

## 3. 移植优先级

### P0（第一批 · 已完成于 `0e356cef`）：飞书与通道可用性闭环

上一版刚刚恢复飞书通道，先把这 3 项无迁移、低冲突的改造闭环，使扫码建通道、多通道并发与重建私聊连续可用。

| 顺位 | 项目 | 上游依据 | 改动面 | 依赖 | 验收 |
|---|---|---|---|---|---|
| 1 | `octop-gateway` 1.0.5 → 1.0.6 | PyPI 1.0.6，2026-12-03 | `pyproject.toml` 一行 + `uv.lock` | 无 | 多通道飞书同时在线；入站媒体空/截断不再透传；QQ 媒体重试 |
| 2 | 飞书扫码服务端自动绑定 + 状态隔离 | `0bfc1f53` 子集（未发版） | 约 300 行后端 + 约 17 行前端 | 无迁移 | 关闭前端轮询后通道仍创建；重复扫码不覆盖已扫码；Windows 临时目录按 scope 隔离 |
| 3 | 通道变更后 DM 会话重绑 | `26d9e250`（b9） | 6 文件、约 220 行 | 无 | 删除/重建飞书通道后，旧私聊会话仍能回复 |

#### P0-1 gateway 1.0.6

- 网关 CHANGELOG 原文：多飞书通道并发共享 lark-oapi 事件循环；入站媒体下载增加完整性校验；QQ 媒体使用校验后的读取流程。
- 改 `pyproject.toml` 的 `octop-gateway==1.0.5` 为 `==1.0.6`。
- `uv.lock` 用 `UV_DEFAULT_INDEX=https://pypi.org/simple uv lock` 生成，确认 diff 只有网关与相关依赖，且没有 `tuna.tsinghua` 地址。
- 验收：`tests/unit/gateway`、`tests/unit/api/test_attachments.py`；再手工同时启用两个飞书通道，确认不再出现 `attached to a different loop`。

#### P0-2 飞书扫码服务端自动绑定 + 状态隔离

只取 `0bfc1f53` 中与飞书有关的部分（本地 `subprocess_io.py` 已提供 `read_available_bytes` 与 `parse_json_lines`，`ChannelDrawer.tsx` 相对基线零分叉，`channels.py` 仅 7 行差异）：

| 文件 | 取什么 | 不取什么 |
|---|---|---|
| `src/octop/api/routers/channels.py` | `_feishu_finish_fields`、`_existing_feishu_open_id`、`_keep_feishu_open_id`、`_bind_scanned_feishu`、`_watch_feishu_creator`、`_schedule_feishu_watch`、start/poll/stop 的 `generation`/`replace` 逻辑 | 审批持久化、定时任务隔离、团队策略、迁移 `028` |
| `src/octop/infra/gateway/bot_creators/feishu_bot_creator.py` | `STATE_DIR = tempfile.gettempdir()`、`_state_file()` 按 `OCTOP_FEISHU_CREATOR_SCOPE` / PID 隔离 | **不要删除 `_send_greeting`**；不要恢复 `import lark_oapi`；不要删除 `feishu_registration.py` |
| `dashboard/src/api/modules/channel.ts` & `dashboard/src/pages/Agent/Channels/components/ChannelDrawer.tsx` | `channel.ts` 加 `replace?: boolean`（2 行）；`ChannelDrawer.tsx` 传 `startFeishuCreator(platform, replace)`、`open_id`（约 15 行） | 不要合并上游其它 UI 改动 |
| `tests/unit/gateway/test_channels_qr.py`、`test_feishu_bot_creator.py` | 扫码生命周期用例 | — |

行为要点：

1. 同一 agent 已有扫码在等待时，第二次 start 默认返回原 `pid`，不杀进程；只有显式 `replace=true` 才重启。
2. 后端 `_watch_feishu_creator` 持续 drain stdout，一旦拿到 `app_id`/`app_secret`，直接调用 `gateway.create_channel` 或 `update_channel` 建通道。
3. poll 在 `channel_id` 已存在时返回 `finished`，即使子进程尚未退出。
4. 保存通道时保留已扫码得到的 `open_id`，避免前端后续保存把它抹掉。
5. 保留本仓库 `feishu_bot_creator.py` 的 `_send_greeting` 以及 `feishu_runner.py::bot_creator_env()`，确保扫码完成后的欢迎消息与绿包子进程导入 `lark_oapi` 均正常。

验收：

- 扫码成功后立刻关闭抽屉/刷新页面，`channels` 表仍有飞书行。
- 二维码等待期间再次点“快速配置”，二维码不消失；点“重新生成”才换码。
- 同一 agent 连续扫码两次，旧凭据不覆盖新通道。

#### P0-3 DM 会话重绑

上游 `26d9e250` 的改动点（`sessions.py` 相对基线零分叉；`gateway.py` 本地仅 46 行差异）：

- `src/octop/infra/db/repos/sessions.py`：`assign_dm_channel`、`clear_dm_channel`。
- `src/octop/infra/gateway/gateway.py`：`_sync_dm_channel_binding`，在 `create_channel`、`update_channel`、`delete_channel` 调用；`_channel_id_for_session` 改为实例方法。
- `src/octop/cli/support/offline_ops.py` 与 i18n 新增的 1 条提示。

本仓库 `gateway.py` 已有飞书去重路径注入和 QQ 群命令兼容，合入时只加会话重绑的 hunk，不要回退这两处。

验收：删除飞书通道后重建，原私聊会话发消息能收到回复；群会话不受影响。

> 关于“后台异步注册通道”：完成 P0-1～P0-3 后实测扫码自动绑定与手工保存耗时；若保存通道时仍出现明显转圈等待，再单独补后台注册任务，否则不提前引入额外任务状态管理。

---

### P1（第二批 · 已提交 `c4fafe67`）：Windows / 安全 / SQLite 防雷与通道可观测性

目标文件相对基线几乎零分叉，无 DB 迁移。

| 顺位 | 项目 | 上游依据 | 改动内容与本地适配说明 |
|---|---|---|---|
| 1 | 四个低风险补丁 | `4a636828`、`5ff4063d`、`b27484a6`、`59b3ed5d` | 见下表（`httpx[socks]` 同步更新 `pyproject.toml`、`uv.lock` 与两份 Windows 便携包 `requirements` 清单） |
| 2 | 中文 Windows（GBK）编码修复 | `39534fc8` 子集（12-07） | 摘取 `src/octop/infra/utils/child_output.py`、`src/octop/infra/setup/self_update.py`（保留本地绿包适配）及 UTF-8 回归测试；**本地无 `src/octop/infra/backend/shell_output.py`，跳过该文件** |
| 3 | SQLite 连接池与知识库并发加固（P1-3A） | `cf363790` 子集（b8） | 摘取 `pool.py`（`SQLITE_BUSY_TIMEOUT_MS = 30_000`、`PRAGMA busy_timeout`、关闭前 `wal_checkpoint(TRUNCATE)`）以及 `knowledge/index.py`、`knowledge/graph_store.py`（`WAL` + `busy_timeout = 30000`）；**`sqlite_doctor.py` / `octop doctor db` CLI 暂缓，本地无 `sqlite_restore.py` 不适用** |
| 4 | 通道健康计数 | `22057cc9` 子集（11-05） | 将通道 `health_metrics()` 合并进 `Gateway.runtime_status_to_dict` 并透出到 `/api/health`（`api/routers/health.py`）；前端改 `ChannelCard.tsx`（时间使用 `useServerTimezone` + `formatServerDateTime` 遵循服务器时区规范）、`useChannels.ts` 与双语文案；**本地无 `src/octop/infra/agents/memory/sqlite_storage.py`，不取记忆存储页 checkpoint 提示部分** |

#### P1-1 四个低风险补丁明细

| 提交 | 文件 | 改动 |
|---|---|---|
| `4a636828` | `src/octop/infra/gateway/bot_creators/yuanbao_bot_creator.py` | 去掉扫码确认路径打印 `app_secret` 与原始 `data` 字典 |
| `5ff4063d` | `src/octop/infra/utils/runtime_packages.py`、`agents/providers/onnx_service.py`、`knowledge/ocr.py` | 可选依赖安装失败时不再回退到 `octop[extra]`，避免把运行中的 Octop 换成旧版本 |
| `b27484a6` | `src/octop/infra/backup/workspace_archive.py`、`api/routers/workspace.py`、i18n、测试 | 导入/导出跳过 `memory.sqlite-shm` 与 `checkpoints.sqlite-shm`，避免 Windows `OSError 22` |
| `59b3ed5d` | `pyproject.toml`、`uv.lock`、`desktop/portable/requirements-windows-{amd64,arm64}.txt` | 依赖改为 `httpx[socks]>=0.27`（引入 `socksio==1.0.0`），SOCKS 代理下不再 `ImportError` |

---

### P2（第三批 · 已移植至工作区）：知识库修复、对话稳定性与首屏性能

| 项目 | 上游依据 | 落地内容与本地适配说明 |
|---|---|---|
| 知识库修复 6 项 | `7d4355f9`、`f362e1de`、`53a7d7c2`、`10054515`、`a502331f`、`d3208900` | 只检索 `ready` 文档（`index.py`/`retrieve.py`）；`write_bytes_atomic()` 原子落盘（**本地无 `blobs.py`，仅改 `files.py`**）；拒绝 `.`/`..` 重命名并返回 `KNOWLEDGE_PATH_INVALID`（400）；`parse.py` 修复 xlsx 元数据异常；`get_text_document` 移出事件循环；图谱续建与段落级缓存复用（`graph_store.py`/`graph_extract.py`/`graph.py` 保留本地纯 SQLite 架构，前端 `KnowledgeGraphModal.tsx` 增加剩余段落花费确认 Popconfirm 与免重跑提示，**跳过上游 PG 图谱集成测试**） |
| 聊天写入时前端刷新不卡死 | `e8d13a0b` 子集 | WS 大帧转存、桌面/移动端流帧与轨迹/会话/用量 SQLite 写入通过 `_offloop` / `asyncio.to_thread` 移出事件循环，`LiveTrajectoryBus` 增加跨线程 `call_soon_threadsafe` 扇出，`TrajectoryService` 增加 `_write_lock`（**本地无 `file_checkpoints.py` 与 `_pending_system_prompt`/`record_model_system_prompt`，对应分支已适配**） |
| 会话级 MCP 防掉落（前端） | `d886e74a` 前端子集 | `useChatComposerResources.ts`、`useChatSend.ts`、`Chat/index.tsx` 增加 `connectorsReady` 与新会话升级保护（`sessionSourceRef`），目录未就绪时不传空 `mcp_servers` 覆盖后端默认配置，`ask`/`plan` 模式与显式取消选择仍显式传 `[]`；**本地无同步 `ask_agent` / `attach_managed_turn` 相关代码，不适用后端子集** |
| 前端首屏性能高价值子集 | `97d447a4`、`796e1ab1` 子集 | 新增 `dashboard/vite/precompress.ts` 构建 `.br`/`.gz` 边车文件并在 `src/octop/api/app.py` 增加 `Accept-Encoding` 内容协商（保留本地 `is_dashboard_asset_path`）；裁剪无用/可替代依赖（移除 `antd-style`、`ahooks`、`@mermaid-js/parser`、`react-json-view-lite`、`build` 并移除图标库 `@ant-design/icons` 导入，同步 `package-lock.json`）；`vite.config.ts` 改为 `app-entry.[hash].js`、收紧 SW 预缓存清单与 `globIgnores`、去掉 `minifyIdentifiers: false`；`main.tsx` 延后至 `load` 后注册 SW 且桌面壳跳过注册；路由页、`PdfDocumentPreview`、`MinimalRecordsHost` 懒加载；`ThemeContext` 与 `themeConfig` 记忆化；`MainLayout` 路由级 `GlobalErrorBoundary`（基于本地 `Result` 错误页扩展 `resetKey`/`compact`/`onHome`）。**跳过 `AvatarDropdown`、旧吉祥物/SVG 压缩及弹窗/暗色视觉微调** |
| 后台注册通道 | 本仓库原计划，本批裁撤 | 已从第三批移除，按需再行单独评估 |

---

### P3 / 暂缓：先记录，按需求排期

| 项目 | 依据 | 复核结论与判断 |
|---|---|---|
| 脚本定时任务 | `976803d6`（#3047）+ `97910069`（#3263） | **非无迁移小改动**：`97910069` 只是二期补完，核心实现在 `976803d6`（引入 `infra/cron/script_run.py`、前端脚本选择器与 `025` 迁移字段）；本地无 `script_run.py`，移植时涉及库表迁移（须重编为 `023+`）与前后端联动，移至本期暂缓项 |
| 工作区按轮快照/回退 | `572891bb` | 2,158 行；需要 harness 1.0.12+ 的按轮文件捕获；办公场景优先级低于 coding 场景 |
| Token 四视图 | `de1b5a35` + `25364351` + 迁移 `027` | 约 8,300 行 + 前端重做；工作台入口在本仓库被隐藏，需先明确入口位置 |
| 审批持久化/定时任务隔离/团队策略 | `0bfc1f53` 其余部分 | 5,386 行、84 文件、迁移 `028`；与无角色体系冲突，只取飞书子集 |
| `octop doctor db` 损坏修复 CLI | `cf363790` 其余部分 | `sqlite_doctor.py` + `cli/db_cmd.py` 约 460 行；第二批先只合入 P1-3A 并发加固，CLI 工具按需再纳入 |
| 远程备份 WebDAV/COS/S3 | `35c92b0e` | 4,356 行；有客户需求再做 |
| WPS/KDocs 连接器 | `01e90ece` | 6,853 行；客户使用 WPS 时再评估 |
| 权限收敛 | `5670016f`、`f74e7411` | 多用户/多租户才值得；单管理员安装优先级低 |

### 不建议移植

- **Electron 桌面端**：上游 `desktop/src` 已迁 Electron（`electron-builder.config.ts`、`pnpm`），本仓库是 Wails/Go；`a9e9452f` 已评估不迁。
- **Slack/WhatsApp、Helm/多实例、CubeSandbox、CLS、TokenHub/云主机、MFA/用户组/邀请、ACP Antigravity**：与当前产品方向不符。
- **目录卡片/UI 重构**：本仓库 dashboard 已改 375 个文件（品牌、隐藏入口、导航），冲突大、收益低。

## 4. 硬约束

### 依赖版本

| 组件 | 本仓库 | 上游 1.0.3b9 |
|---|---|---|
| `octop-harness` | `1.0.5` | `1.0.14` |
| `octop-memory` | `1.0.2` | `1.0.8` |
| `octop-gateway` | `1.0.6` | `1.0.6` |
| `octop-browser` | `1.0.0` | `1.0.1` |

工作区回退、审批、IM 多模态修复依赖 harness 1.0.12+；不要把这些功能直接套在 1.0.5 上。`harness 1.0.14` 的最低依赖同时要求 memory 1.0.8。

### 基线分叉现状

对照 `664c1fb3..HEAD` 核查：P0 与 P1 目标文件中，除 `src/octop/infra/gateway/gateway.py`（+46 行）与 `src/octop/api/routers/channels.py`（7 行差异）外，其余核心文件（`sessions.py`、`ChannelDrawer.tsx`、`ChannelCard.tsx`、`pool.py`、`workspace_archive.py`、`runtime_packages.py`）相对基线均零分叉，可低冲突摘取。

### 数据库迁移

本仓库迁移到 `022`，但 `021/022` 是 `disable_proactive_care`、`cron_job_knowledge`；上游同号是 `skill_package_download`、`skill_package_shared`。上游已到 `028`。任何带库的功能（脚本定时任务、Token 用量、连接器凭证租约等）必须重新编号到 `023+`，并同步 `tests/unit/db/test_db_pool.py` 的版本断言。

### 桌面端

上游 `desktop/src` 是 Electron，本仓库是 Wails/Go。桌面相关提交全部不可直接 cherry-pick，只取后端与 dashboard。

### dashboard

本仓库自基线起改了 375 个 dashboard 文件，上游 dashboard 改动约 12.8 万行。优先移植后端；dashboard 只取独立组件或单点修复，避免整体 UI 重构。

### i18n

服务端文案在 `src/octop/i18n/{zh,en}.json`，dashboard 文案在 `dashboard/src/locales/{zh,en}.json`。每处新增都要同时补中英文，并跑 `tests/unit/i18n`。

## 5. 建议实施顺序

### 第一批：飞书与通道可用性闭环（P0 · 已完成 `0e356cef`）

1. `octop-gateway` 1.0.5 → 1.0.6。
2. 飞书扫码服务端自动绑定 + 状态隔离（保留本地 `feishu_registration.py`、`bot_creator_env()` 与 `_send_greeting`）。
3. 通道变更后 DM 会话重绑（保留本地飞书去重与 QQ 群命令注入）。

### 第二批：Windows / 安全 / SQLite 防雷与通道可观测性（P1 · 已完成 `c4fafe67`）

1. 四个低风险补丁（元宝脱敏、可选依赖不降级、备份跳过 `-shm`、`httpx[socks]` 及便携包 `socksio==1.0.0`）。
2. 中文 Windows（GBK）编码修复（`39534fc8` 子集）。
3. SQLite 连接池与知识库并发加固（P1-3A：`pool.py`、`index.py`、`graph_store.py`）。
4. 通道健康计数（`22057cc9` 子集，前端遵循服务器时区展示）。

### 第三批：知识库、对话稳定性与首屏性能（P2 · 已落地待验收提交）

1. 知识库修复 6 项（剔除 `blobs.py` 与 PG 测试）。
2. 聊天写入时前端刷新不卡死（`e8d13a0b` 子集，剔除 `file_checkpoints.py`）。
3. 会话级 MCP 防掉落（`d886e74a` 前端子集）。
4. 前端首屏性能高价值子集（`97d447a4`、`796e1ab1`：`.br`/`.gz` 预压缩与内容协商、依赖裁剪、路由与 PDF 懒加载、主题记忆化、路由级错误边界、SW 延后与桌面跳过；后台注册通道已从 P2 裁撤）。

### 第四批：大依赖与功能评估（P3）

1. 单独分支评估 `octop-harness 1.0.14` + `octop-memory 1.0.8` 升级。
2. 升级通过后再评估脚本定时任务（需同步 `976803d6` + `97910069` 及 `023+` 迁移）、工作区回退、Token 四视图。
3. 远程备份、WPS 连接器按客户需求决定。

## 6. 执行手册

### 拉取上游

GitHub 直连不通，必须走代理：

```bash
git -c http.https://github.com.proxy=http://127.0.0.1:7897 fetch upstream --prune
```

核对引用：

```bash
git log -1 --format='%h %ad %s' --date=iso upstream/main
git log -1 --format='%h %ad %s' --date=iso upstream/develop
git rev-list --count 664c1fb3..upstream/develop
```

### 查看与摘取单个提交

```bash
git show --stat --format='%s%n%b' <commit>
git show <commit> -- <path>
```

不要整提交 `git cherry-pick`。`0bfc1f53` 同时包含审批、团队策略、迁移 `028` 且删掉了 `_send_greeting`；`de1b5a35` 依赖迁移 `027`。按文件摘取，手工适配。

### 验证

后端：

```bash
UV_DEFAULT_INDEX=https://pypi.org/simple UV_NO_SYNC=1 uv run --frozen ruff check <files>
UV_DEFAULT_INDEX=https://pypi.org/simple UV_NO_SYNC=1 uv run --frozen ruff format --check <files>
UV_DEFAULT_INDEX=https://pypi.org/simple UV_NO_SYNC=1 uv run --frozen mypy src/octop
UV_DEFAULT_INDEX=https://pypi.org/simple UV_NO_SYNC=1 uv run --frozen pytest tests/unit/gateway -x -q
```

前端：

```bash
cd dashboard
PATH="/d/tools/nvm/v24.9.0:$PATH" npx vitest run <test-file>
PATH="/d/tools/nvm/v24.9.0:$PATH" npx tsc -b
```

本机 Git Bash 没有 `make`，无法执行 `make all`；按上面命令逐条执行等价检查。

### 提交与打包

- 不自行提交、不推送，先向项目负责人说明改动与验证结果。
- 不自行打安装包。用户验收期间不中途重打包；问题攒一批，一次出包。
- 打包前必须跑一遍扫码子进程冷启动计时，确认绿包子进程能导入 `lark_oapi`。

## 7. 环境注意

- **`uv sync` 必须带 extra**：本机跑裸 `uv sync` 会卸掉 `knowledge-ocr` 与 `local-embedding`。需要同步时用：

```bash
UV_DEFAULT_INDEX=https://pypi.org/simple uv sync --frozen --extra knowledge-ocr --extra local-embedding
```

- **`uv lock` 必须指定 pypi**：

```bash
UV_DEFAULT_INDEX=https://pypi.org/simple uv lock
```

否则 `uv.lock` 会被重写成清华镜像地址，产生 3000+ 行噪音。

- **前端测试用 Node 24**：PATH 前置 `/d/tools/nvm/v24.9.0`。Node 26 下 vitest 的 jsdom `localStorage` 为 `undefined`。
- **Safe-Delete 护栏**：脚本内 `rm -rf` 大目录可能被拦，先把目录改名让路，再清理。
- **`package.sh` 的 zip 步骤**：可能回退到 Microsoft Store 的 `python` 别名而失败；按 runbook 用 7z 补 zip，不要改脚本逻辑。

## 8. 已覆盖，不要重复做

| 项目 | 本仓库现状 |
|---|---|
| 飞书 device-flow 冷启动 | `src/octop/infra/gateway/bot_creators/feishu_registration.py` 已本地化，不导入 `lark_oapi` 顶层；保留 |
| 飞书扫码子进程 `PYTHONPATH` | `feishu_runner.py::bot_creator_env` 已处理 |
| 思考关闭时不发送 reasoning 参数 | `cba7e041`，与上游 `83581834` 等价 |
| 知识图谱 | `50d3a274`、`516850b8`、`00ea2816` 已移植；只需补上游后续修复 |
| shell 子进程输出解码 | harness 1.0.5（`01983529`）已修 |
| 通道运行状态 connected/error | `gateway.py::runtime_status_to_dict` 已有，只缺健康计数 |
| 定时任务选择知识库 | `c8b6770d`、`377806ff` 已做 |

## 9. 未决问题

1. **第四批（P3）范围确认**：Token 四视图（及入口位置）、脚本定时任务、`octop doctor db` CLI、工作区按轮回退及 `octop-harness 1.0.14` + `octop-memory 1.0.8` 独立验证分支是否排入后续范围。
2. P2 已在工作区落地，待集成验证与评审后统一提交；若桌面端 Wails 壳后续需要打包验收，另行按打包流程出包。

## 10. 参考

- 上游变更日志：`upstream/develop:CHANGELOG.md`
- 网关变更日志：<https://github.com/TencentCloud/octop-gateway/blob/main/CHANGELOG.md>
- harness 变更日志：<https://github.com/TencentCloud/octop-harness/blob/main/CHANGELOG.md>
- 依赖锁定：`pyproject.toml`
- 迁移目录：`src/octop/infra/db/migrations/`
- 桌面端：`desktop/src/`
- 上一期飞书记录：`plan/archive/v0.1d/008-feishu-channel-restore.md`
- 上游依赖评估：`plan/upstream/README.md`
